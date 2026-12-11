// SPDX-License-Identifier: GPL-3.0-only
// Actual temporary SQLite transactions; no owner DB, Windows activation,
// guest access, process stop, installation, or remote attestation is performed.
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {once} from 'node:events';
import {Worker} from 'node:worker_threads';
import {createCiService} from '../src/local-ci-queue.mjs';
import {INCIDENT,OWNER_ACKNOWLEDGEMENT,validateScopeReceipt,
 previewIncidentRecovery,applyIncidentRecovery} from '../scripts/ci/recover-unit-timeout-51ba3db8.mjs';

const NOW=INCIDENT.finished+90*60_000,JOURNAL='pob_ci_recovery_51ba3db8';
const proof=()=>({schema:'POB_CI_SCOPE_STOPPED_V1',jobId:INCIDENT.id,revision:INCIDENT.revision,
 uid:1001,bootId:'12345678-1234-5678-9abc-123456789abc',recordedUtcMs:NOW-1000,
 targets:[{pid:131299,startTicks:'1234567',pidNamespace:'pid:[4026533000]',nspid:1,exited:true},
  {pid:132876,startTicks:'1234568',pidNamespace:'pid:[4026533001]',nspid:1,exited:true}],
 remainingCalculationProcesses:0,runLock:'HELD_EXCLUSIVE',logSha256:'a'.repeat(64),method:'PIDFD_SIGKILL'});
const receipt=()=>JSON.stringify(proof())+'\n';
const approved=(guestReceipt=receipt())=>({ownerApproved:true,acknowledgement:OWNER_ACKNOWLEDGEMENT,guestReceipt,now:NOW});
const row=db=>({...db.prepare('SELECT * FROM pob_ci_jobs WHERE id=?').get(INCIDENT.id)});
const journal=db=>({...db.prepare(`SELECT * FROM ${JOURNAL}`).get()});
const absentJournal=db=>assert.equal(db.prepare('SELECT count(*) n FROM sqlite_schema WHERE name=?').get(JOURNAL).n,0);

function fixture(t){
 const directory=mkdtempSync(join(tmpdir(),'pob-ci-incident-')),path=join(directory,'ci.sqlite');
 let db=new DatabaseSync(path);
 createCiService({db,adapters:{}});
 db.prepare(`INSERT INTO pob_ci_jobs(${Object.keys(INCIDENT).join(',')}) VALUES(?,?,?,?,?,?,?,?,?)`).run(...Object.values(INCIDENT));
 const other={...INCIDENT,id:'00000000-0000-0000-0000-000000000001',revision:'b'.repeat(40),
  state:'PASS',reason:'VERIFIED_STAGES',evidence:'{"state":"PASS","stage":"complete","exitCode":0}'};
 db.prepare(`INSERT INTO pob_ci_jobs(${Object.keys(other).join(',')}) VALUES(?,?,?,?,?,?,?,?,?)`).run(...Object.values(other));
 db.exec("CREATE TABLE unrelated_state (value TEXT NOT NULL); INSERT INTO unrelated_state VALUES ('existing-lifecycle-epoch-and-controller');");
 t.after(()=>{db?.close();rmSync(directory,{recursive:true,force:true});});
 return {path,other,get db(){return db;},reopen(readOnly=false){db.close();db=new DatabaseSync(path,{readOnly});return db;}};
}

test('incident preview opens existing SQLite read-only and leaves all database bytes unchanged',t=>{
 const f=fixture(t);f.reopen(true);
 const before=readFileSync(f.path);
 assert.deepEqual(previewIncidentRecovery(f.db,{now:NOW}),{
  result:'POB_CI_INCIDENT_PREVIEW',jobId:INCIDENT.id,revision:INCIDENT.revision,
  state:'UNVERIFIED',reason:'EVIDENCE_UNVERIFIED',proposedState:'FAIL',
  guestReceipt:'NOT_PROVIDED',changed:false,autoRetry:false});
 const withProof=previewIncidentRecovery(f.db,{guestReceipt:receipt(),now:NOW});
 assert.equal(withProof.guestReceipt,'OWNER_ATTESTATION');assert.equal(withProof.changed,false);
 assert.ok(!JSON.stringify(withProof).includes(proof().logSha256));
 absentJournal(f.db);assert.deepEqual(row(f.db),INCIDENT);
 f.reopen(true);assert.deepEqual(readFileSync(f.path),before);
});

test('incident apply atomically preserves original row and guest proof, changes only target result',t=>{
 const f=fixture(t),raw=receipt();
 const result=applyIncidentRecovery(f.db,approved(raw));
 assert.equal(result.changed,true);assert.equal(result.state,'FAIL');assert.equal(result.autoRetry,false);
 const after=row(f.db),history=journal(f.db),evidence=JSON.parse(after.evidence);
 assert.deepEqual(after,{...INCIDENT,state:'FAIL',reason:'OWNER_RECOVERY_CONFIRMED',evidence:after.evidence});
 assert.deepEqual(JSON.parse(history.original_row),INCIDENT);
 assert.equal(history.guest_receipt,raw);assert.equal(history.recovered_utc_ms,NOW);
 assert.equal(history.acknowledgement,OWNER_ACKNOWLEDGEMENT);assert.equal(history.resulting_evidence,after.evidence);
 assert.deepEqual(evidence.original,JSON.parse(INCIDENT.evidence));assert.equal(evidence.original.state,'UNVERIFIED');
 assert.equal(evidence.exitCode,124);assert.equal(evidence.recovery.scopeStopped,true);
 assert.equal(evidence.recovery.proof,'OWNER_ATTESTATION');assert.equal(evidence.retryPermitted,false);
 assert.deepEqual({...f.db.prepare('SELECT * FROM pob_ci_jobs WHERE id=?').get(f.other.id)},f.other);
 assert.equal(f.db.prepare('SELECT value FROM unrelated_state').get().value,'existing-lifecycle-epoch-and-controller');
 assert.equal(f.db.prepare("SELECT count(*) n FROM pob_ci_jobs WHERE state IN ('QUEUED','CLAIMED','UNVERIFIED')").get().n,0);
 f.reopen();assert.equal(journal(f.db).guest_receipt,raw);assert.equal(row(f.db).state,'FAIL');
});

test('incident repeat is a verified no-op after restart and does not expire already recorded history',t=>{
 const f=fixture(t),raw=receipt();applyIncidentRecovery(f.db,approved(raw));f.reopen();
 const before=readFileSync(f.path),saved=journal(f.db);
 assert.equal(applyIncidentRecovery(f.db,{...approved(raw),now:NOW+24*60*60_000}).changed,false);
 assert.equal(previewIncidentRecovery(f.db,{now:NOW+24*60*60_000}).state,'FAIL');
 assert.deepEqual(journal(f.db),saved);assert.equal(f.db.prepare(`SELECT count(*) n FROM ${JOURNAL}`).get().n,1);
 f.reopen();assert.deepEqual(readFileSync(f.path),before);
 const changedProof=proof();changedProof.logSha256='b'.repeat(64);
 assert.throws(()=>applyIncidentRecovery(f.db,approved(JSON.stringify(changedProof))),/CI_RECOVERY_RECEIPT_INVALID/);
 assert.deepEqual(row(f.db).evidence,saved.resulting_evidence);
});

test('incident preflight refuses missing explicit approval or acknowledgement with no schema or byte changes',t=>{
 const f=fixture(t);f.reopen();const before=readFileSync(f.path);
 for(const change of [{ownerApproved:false},{ownerApproved:undefined},{acknowledgement:''},
  {acknowledgement:OWNER_ACKNOWLEDGEMENT.toLowerCase()}]){
  assert.throws(()=>applyIncidentRecovery(f.db,{...approved(),...change}),/CI_RECOVERY_APPROVAL_REQUIRED/);
 }
 for(const guestReceipt of ['',undefined,'private diagnostic input', ' '.repeat(8193)]){
  assert.throws(()=>applyIncidentRecovery(f.db,{...approved(),guestReceipt}),/CI_RECOVERY_RECEIPT_INVALID/);
 }
 absentJournal(f.db);assert.deepEqual(row(f.db),INCIDENT);f.reopen();assert.deepEqual(readFileSync(f.path),before);
});

test('incident compare-and-swap refuses changes to every original field, including raw evidence whitespace',t=>{
 const replacements={id:'11111111-1111-1111-1111-111111111111',recipe:'linux-offline',revision:'c'.repeat(40),
  state:'FAIL',submitted:INCIDENT.submitted+1,claimed:INCIDENT.claimed+1,finished:INCIDENT.finished+1,
  reason:'OTHER_REASON',evidence:JSON.stringify(JSON.parse(INCIDENT.evidence),null,1)};
 for(const [column,value] of Object.entries(replacements)){
  const f=fixture(t);f.db.prepare(`UPDATE pob_ci_jobs SET ${column}=? WHERE id=?`).run(value,INCIDENT.id);
  const before=readFileSync(f.path);
  assert.throws(()=>applyIncidentRecovery(f.db,approved()),/CI_RECOVERY_STATE_REVIEW/,column);
  assert.deepEqual(readFileSync(f.path),before);absentJournal(f.db);
 }
});

test('incident recovery requires exactly the original single busy row and an ordinary unchanged table',t=>{
 const extra=fixture(t);extra.db.exec('DROP INDEX pob_ci_single_slot');
 extra.db.prepare("UPDATE pob_ci_jobs SET state='CLAIMED' WHERE id=?").run(extra.other.id);
 const extraBefore=readFileSync(extra.path);assert.throws(()=>applyIncidentRecovery(extra.db,approved()),/CI_RECOVERY_STATE_REVIEW/);
 assert.deepEqual(readFileSync(extra.path),extraBefore);absentJournal(extra.db);
 const schema=fixture(t);schema.db.exec('ALTER TABLE pob_ci_jobs ADD COLUMN unexpected TEXT');
 assert.throws(()=>previewIncidentRecovery(schema.db),/CI_RECOVERY_STATE_REVIEW/);absentJournal(schema.db);
 const trigger=fixture(t);trigger.db.exec("CREATE TRIGGER unexpected_queue_update AFTER UPDATE ON pob_ci_jobs BEGIN DELETE FROM unrelated_state; END");
 assert.throws(()=>applyIncidentRecovery(trigger.db,approved()),/CI_RECOVERY_STATE_REVIEW/);
 assert.equal(trigger.db.prepare('SELECT count(*) n FROM unrelated_state').get().n,1);absentJournal(trigger.db);
});

test('incident transaction rolls back the already inserted backup if SQLite rejects the result update',t=>{
 const f=fixture(t);
 // An actual SQLite UNIQUE constraint fails after CREATE+INSERT of history.
 // No mocked database or production failure hook is used.
 f.db.prepare('UPDATE pob_ci_jobs SET reason=? WHERE id=?').run('OWNER_RECOVERY_CONFIRMED',f.other.id);
 f.db.exec('CREATE UNIQUE INDEX synthetic_reason_conflict ON pob_ci_jobs(reason)');
 const before=readFileSync(f.path);
 assert.throws(()=>applyIncidentRecovery(f.db,approved()),/CI_RECOVERY_STATE_REVIEW/);
 absentJournal(f.db);assert.deepEqual(row(f.db),INCIDENT);assert.deepEqual(readFileSync(f.path),before);
 f.reopen();absentJournal(f.db);assert.deepEqual(row(f.db),INCIDENT);
});

test('incident transaction waits for another SQLite writer then rechecks its changed row',{timeout:8000},async t=>{
 const f=fixture(t);
 f.db.exec('BEGIN IMMEDIATE');
 const worker=new Worker(`
  const {parentPort,workerData}=require('node:worker_threads');
  const {DatabaseSync}=require('node:sqlite');
  (async()=>{
   const {applyIncidentRecovery}=await import(workerData.module);
   const db=new DatabaseSync(workerData.path);parentPort.postMessage('ready');
   try{parentPort.postMessage({result:applyIncidentRecovery(db,workerData.options)});}
   catch(error){parentPort.postMessage({error:error.message});}
   finally{db.close();}
  })().catch(()=>parentPort.postMessage({error:'worker-failed'}));`,
  {eval:true,execArgv:['--no-warnings'],workerData:{path:f.path,
   module:new URL('../scripts/ci/recover-unit-timeout-51ba3db8.mjs',import.meta.url).href,options:approved()}});
 try{
  assert.equal((await once(worker,'message'))[0],'ready');
  const completion=once(worker,'message');
  f.db.prepare('UPDATE pob_ci_jobs SET reason=? WHERE id=?').run('OWNER_REVIEW',INCIDENT.id);
  f.db.exec('COMMIT');
  assert.deepEqual((await completion)[0],{error:'CI_RECOVERY_STATE_REVIEW'});
  assert.deepEqual(row(f.db),{...INCIDENT,reason:'OWNER_REVIEW'});absentJournal(f.db);
 }finally{
  try{f.db.exec('ROLLBACK');}catch{}
  await worker.terminate();
 }
});

test('incident recorded history or result inconsistency is refused instead of being overwritten',t=>{
 for(const [column,value] of [['original_row','{}'],['guest_receipt','{}'],['recovered_utc_ms',0],
  ['resulting_evidence','{}'],['acknowledgement','other']]){
  const f=fixture(t);applyIncidentRecovery(f.db,approved());
  f.db.prepare(`UPDATE ${JOURNAL} SET ${column}=?`).run(value);
  const before=readFileSync(f.path);
  assert.throws(()=>previewIncidentRecovery(f.db),/CI_RECOVERY_(STATE_REVIEW|RECEIPT_INVALID)/);
  assert.throws(()=>applyIncidentRecovery(f.db,approved()),/CI_RECOVERY_(STATE_REVIEW|RECEIPT_INVALID)/);
  assert.deepEqual(readFileSync(f.path),before);
 }
 const f=fixture(t);applyIncidentRecovery(f.db,approved());
 f.db.prepare("UPDATE pob_ci_jobs SET state='PASS' WHERE id=?").run(INCIDENT.id);
 assert.throws(()=>previewIncidentRecovery(f.db),/CI_RECOVERY_STATE_REVIEW/);
});

test('scope receipt exact identity and termination requirements reject negative and ambiguous inputs',()=>{
 const mutations=[x=>x.schema='OTHER',x=>x.jobId='00000000-0000-0000-0000-000000000000',
  x=>x.revision='c'.repeat(40),x=>x.uid=0,x=>x.bootId='not-a-boot-id',x=>x.recordedUtcMs=1,
  x=>x.remainingCalculationProcesses=1,x=>x.runLock='NOT_HELD',x=>x.method='PROCESS_NAME_KILL',
  x=>x.logSha256='A'.repeat(64),x=>x.extra=true,x=>x.targets.push(x.targets[0]),
  x=>x.targets[1].pid=x.targets[0].pid,x=>x.targets[1].pidNamespace=x.targets[0].pidNamespace,
  x=>x.targets[0].pid=2,x=>x.targets[0].nspid=2,x=>x.targets[0].exited=false,
  x=>x.targets[0].startTicks='-1',x=>x.targets[0].pidNamespace='/private/path',
  x=>x.targets[0].extra=true];
 for(const mutate of mutations){const value=proof();mutate(value);assert.throws(()=>validateScopeReceipt(JSON.stringify(value),NOW),/CI_RECOVERY_RECEIPT_INVALID/);}
 const duplicate=receipt().replace('"uid":1001','"uid":0,"uid":1001');
 for(const raw of [duplicate,JSON.stringify(proof(),null,2),'\ufeff'+receipt(),receipt()+'x', ' '.repeat(8193)])
  assert.throws(()=>validateScopeReceipt(raw,NOW),/CI_RECOVERY_RECEIPT_INVALID/);
 assert.deepEqual(validateScopeReceipt(receipt(),NOW),proof());
});

test('scope receipt age and future limits apply to new recovery and preserve database on refusal',t=>{
 for(const [offset,accepted] of [[-30*60_000,true],[-30*60_000-1,false],[60_000,true],[60_001,false]]){
  const value={...proof(),recordedUtcMs:NOW+offset},raw=JSON.stringify(value),f=fixture(t);
  if(accepted){assert.equal(validateScopeReceipt(raw,NOW).recordedUtcMs,NOW+offset);}
  else{
   const before=readFileSync(f.path);assert.throws(()=>applyIncidentRecovery(f.db,approved(raw)),/CI_RECOVERY_RECEIPT_STALE/);
   absentJournal(f.db);assert.deepEqual(readFileSync(f.path),before);
  }
 }
});

test('existing queue will not retry the recovered old revision, implicitly or explicitly',async t=>{
 const f=fixture(t);let calls=0;
 const service=createCiService({db:f.db,adapters:{[INCIDENT.recipe]:async()=>{calls++;throw Error('must not dispatch');}}});
 assert.equal(service.status().recovery_or_busy,true);
 applyIncidentRecovery(f.db,approved());
 const request={recipe:INCIDENT.recipe,revision:INCIDENT.revision};
 assert.deepEqual(service.submit({...request,retry_job_id:INCIDENT.id}),{status:'REFUSED',reason:'RETRY_NOT_TERMINAL_FAILURE'});
 const implicit=service.submit(request);assert.equal(implicit.status,'EXISTS');assert.equal(implicit.job.state,'FAIL');
 await service.idle();assert.equal(calls,0);assert.equal(service.status().recovery_or_busy,false);
 assert.equal(service.result(INCIDENT.id).job.reason,'OWNER_RECOVERY_CONFIRMED');
 assert.equal(f.db.prepare("SELECT count(*) n FROM sqlite_schema WHERE name='pob_ci_attempt_history'").get().n,0);
});

test('production recovery CLI refuses arbitrary action or DB selection before filesystem access',()=>{
 const cli=fileURLToPath(new URL('../scripts/ci/recover-unit-timeout-51ba3db8.mjs',import.meta.url));
 for(const args of [['--db','private-state.sqlite'],['retry'],['apply','extra']]){
  const result=spawnSync(process.execPath,['--no-warnings',cli,...args],{encoding:'utf8',timeout:5000,
   env:{SystemRoot:process.env.SystemRoot,LOCALAPPDATA:'not-an-absolute-directory'}});
  assert.equal(result.status,1);assert.equal(result.stdout,'');assert.equal(result.stderr.trim(),'CI_RECOVERY_LOCAL_ONLY');
 }
});
