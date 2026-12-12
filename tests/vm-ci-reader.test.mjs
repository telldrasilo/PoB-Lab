// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,mkdirSync,readFileSync,rmSync,existsSync,linkSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createVmCiReader,readVmCiSourceState} from '../src/vm-ci-reader.mjs';
import {PUBLIC_CAMPAIGN_PINS} from '../src/public-ci-receipt.mjs';

const sha='a'.repeat(40),other='b'.repeat(40),ref='refs/heads/research/poe2-engine';
const baseline=n=>JSON.parse(readFileSync(new URL('../research/poe2/fixtures/public/'+n+'.baseline.json',import.meta.url),'utf8'));
const jobOf=(recipe='linux-offline',id='unit')=>({id,recipe,profile:recipe==='windows-poe2-fixed'?'windows':'linux',needs:[],cwd:'.',timeoutSeconds:recipe==='windows-poe2-fixed'?900:2600});
const planOf=(jobs=[jobOf()])=>({sha,tree:other,format:'sha1',digest:'c'.repeat(64),fileCount:200,version:1,workflow:'pob-native',jobs});
const passEvidence={state:'PASS',stage:'unit-complete',exitCode:0};
function fixture(){
 const root=mkdtempSync(join(tmpdir(),'pob-vm-reader-')),sourceRoot=join(root,'source'),dbPath=join(root,'queue.sqlite');
 mkdirSync(sourceRoot);
 const db=new DatabaseSync(dbPath),registrationId=randomUUID(),foreignId=randomUUID();
 db.exec(`CREATE TABLE instance(id INTEGER PRIMARY KEY,scope TEXT NOT NULL);
  INSERT INTO instance VALUES(1,'managed');
  CREATE TABLE control(id INTEGER PRIMARY KEY,paused INTEGER NOT NULL);
  INSERT INTO control VALUES(1,0);
  CREATE TABLE repos(id TEXT PRIMARY KEY,root TEXT,ref TEXT,head TEXT,issue TEXT,enabled INTEGER DEFAULT 1);
  CREATE UNIQUE INDEX live ON repos(root,ref) WHERE enabled=1;
  CREATE TABLE runs(id TEXT PRIMARY KEY,repo TEXT REFERENCES repos,parent TEXT REFERENCES runs,kind TEXT,created INTEGER,plan TEXT);
  CREATE TABLE tasks(run TEXT REFERENCES runs,name TEXT,state TEXT,reason TEXT,remote TEXT,binding TEXT,
   borrowed INTEGER DEFAULT 0,started INTEGER,finished INTEGER,checks INTEGER DEFAULT 0,result TEXT,lane TEXT NOT NULL DEFAULT 'serial',PRIMARY KEY(run,name));
  CREATE TABLE events(run TEXT,name TEXT,at INTEGER,state TEXT,reason TEXT);
  CREATE TABLE health(singleton INTEGER PRIMARY KEY,boot TEXT,started INTEGER,seen INTEGER,stage TEXT);
  INSERT INTO health VALUES(1,'PRIVATE_BOOT_ID',100,200,'IDLE');`);
 db.prepare('INSERT INTO repos(id,root,ref,head) VALUES(?,?,?,?)').run(registrationId,sourceRoot,ref,sha);
 db.prepare('INSERT INTO repos(id,root,ref,head) VALUES(?,?,?,?)').run(foreignId,join(root,'PRIVATE_OTHER_PROJECT'),ref,other);
 const options={dbPath,sourceRoot,registrationId};
 function addRun({project=registrationId,id=randomUUID(),state='PASS',receipt=true,evidence=passEvidence,recipe='linux-offline',reason,plan=planOf([jobOf(recipe)]),remote=randomUUID(),kind='CHANGE',parent=null}={}){
  db.prepare('INSERT INTO runs VALUES(?,?,?,?,?,?)').run(id,project,parent,kind,999,JSON.stringify(plan));
  const terminal=['PASS','FAIL','CANCELLED','BLOCKED','NOT_RUN'].includes(state);
  reason??=state==='PASS'?'VERIFIED_STAGES':state==='FAIL'?'PROCESS_FAILED':state==='UNKNOWN'?'SUBMISSION_UNVERIFIED':null;
  const record=receipt?{job_id:remote,recipe,revision:sha,state,reason,started:1005,finished:1015,terminationVerified:true,evidence}:null;
  const storedRemote=receipt?remote:null,binding=state==='QUEUED'||['BLOCKED','NOT_RUN'].includes(state)?null:'resident:pob';
  db.prepare('INSERT INTO tasks(run,name,state,reason,remote,binding,started,finished,result) VALUES(?,?,?,?,?,?,?,?,?)')
   .run(id,plan.jobs[0].id,state,reason,storedRemote,binding,state==='QUEUED'?null:1000,terminal?1020:null,record&&JSON.stringify(record));
  return {id,remote,record,plan};
 }
 const updateReceipt=(run,change)=>{
  const row=db.prepare('SELECT result FROM tasks WHERE run=?').get(run.id);
  const value=JSON.parse(row.result);change(value);
  db.prepare('UPDATE tasks SET result=? WHERE run=?').run(JSON.stringify(value),run.id);
 };
 return {root,sourceRoot,dbPath,db,registrationId,foreignId,options,reader:createVmCiReader(options),addRun,updateReceipt,
  close(){db.close();rmSync(root,{recursive:true,force:true});}};
}

test('reader projects only its registered PoB queue and never writes the shared database',()=>{
 const f=fixture();try{
  const good=f.addRun();
  const foreign=f.addRun({project:f.foreignId});
  f.db.prepare('UPDATE runs SET plan=? WHERE id=?').run('PRIVATE_OTHER_PROJECT_INVALID_JSON',foreign.id);
  f.db.prepare('UPDATE tasks SET result=?,state=?,reason=? WHERE run=?')
   .run('PRIVATE_FOREIGN_RESULT'.repeat(100000),'UNKNOWN','PRIVATE_FOREIGN_REASON',foreign.id);
  f.db.prepare('INSERT INTO events VALUES(?,?,?,?,?)').run(foreign.id,'private',100,'PRIVATE_STATE','PRIVATE_EVENT_CONTENT');
  const before=readFileSync(f.dbPath),schemaBefore=f.db.prepare('SELECT name,sql FROM sqlite_schema ORDER BY name').all();
  const status=f.reader.status();
  assert.equal(status.status,'OK');assert.equal(status.attempts.length,1);
  assert.equal(status.attempts[0].run_id,good.id);assert.equal(status.attempts[0].state,'PASS');
  assert.equal(status.recovery_or_busy,false);assert.equal(status.active,null);
  assert.equal(status.health.attestation,'LOCAL_METADATA_ONLY');
  const result=f.reader.result(good.id);
  assert.equal(result.run.tasks[0].evidence.coverage,'LINUX_UNIT_ONLY');
  assert.equal(result.run.tasks[0].evidence.live,'NOT_RUN');
  assert.equal(result.run.tasks[0].evidence_status,'VERIFIED_CONTRACT');
  assert.deepEqual(f.reader.result(foreign.id),f.reader.result(randomUUID()));
  const output=JSON.stringify({status,result});
  for(const secret of [f.sourceRoot,foreign.id,f.foreignId,'PRIVATE_','SELECT','CREATE TABLE'])assert.ok(!output.includes(secret),secret);
  assert.deepEqual(readFileSync(f.dbPath),before);
  assert.deepEqual(f.db.prepare('SELECT name,sql FROM sqlite_schema ORDER BY name').all(),schemaBefore);
 }finally{f.close();}
});

test('missing, oversized, malformed and mismatched PASS receipts are UNVERIFIED',()=>{
 const mutations=[
  ['missing',f=>f.db.prepare('UPDATE tasks SET result=NULL').run()],
  ['malformed',f=>f.db.prepare('UPDATE tasks SET result=?').run('{PRIVATE_BAD_JSON')],
  ['oversized',f=>f.db.prepare('UPDATE tasks SET result=?').run('PRIVATE_OVERSIZED'.repeat(5000))],
  ['wrong job',(f,r)=>f.updateReceipt(r,v=>{v.job_id=randomUUID();})],
  ['wrong revision',(f,r)=>f.updateReceipt(r,v=>{v.revision=other;})],
  ['wrong recipe',(f,r)=>f.updateReceipt(r,v=>{v.recipe='linux-poe2-engine';})],
  ['missing termination',(f,r)=>f.updateReceipt(r,v=>{delete v.terminationVerified;})],
  ['string termination',(f,r)=>f.updateReceipt(r,v=>{v.terminationVerified='true';})],
  ['nonzero success',(f,r)=>f.updateReceipt(r,v=>{v.evidence.exitCode=1;})],
  ['missing unit stage',(f,r)=>f.updateReceipt(r,v=>{v.evidence={exitCode:0};})],
  ['extra private output',(f,r)=>f.updateReceipt(r,v=>{v.stdout='PRIVATE_OUTPUT';})],
  ['wrong binding',f=>f.db.prepare("UPDATE tasks SET binding='resident:lf'").run()],
  ['unverified finish',(f,r)=>f.updateReceipt(r,v=>{v.finished=999999;})]
 ];
 for(const [label,mutate] of mutations){
  const f=fixture();try{
   const run=f.addRun();mutate(f,run);
   const result=f.reader.result(run.id);
   assert.equal(result.status,'OK',label);assert.equal(result.run.state,'UNVERIFIED',label);
   assert.equal(result.run.tasks[0].state,'UNVERIFIED',label);
   assert.equal(result.run.tasks[0].evidence,undefined,label);
   assert.equal(f.reader.status().attempts[0].state,'UNVERIFIED',label);
   assert.ok(!JSON.stringify(result).includes('PRIVATE_'),label);
  }finally{f.close();}
 }
});

test('R1 and public Linux receipts retain their limited coverage and reject synthetic substitutes',()=>{
 const evidence=[
  ['linux-poe2-engine',{state:'PASS',stage:'complete',exitCode:0,observed:{version:'0.23.1',tree:'0_5',characterClass:'Ranger',skill:'Chaos Bolt',life:65,dps:9.986666666666666},windows:'NOT_RUN',independentReimport:'NOT_RUN',game1_0:'UNVERIFIED'}],
  ['linux-poe2-public-campaign',{state:'PASS',stage:'public-complete',exitCode:0,publicCampaign:baseline('campaign').cases,coverage:'FIXED_PUBLIC_CAMPAIGN_REPEAT_PARTIAL',windows:'NOT_RUN',gui:'NOT_RUN',independentReimport:'NOT_RUN',game1_0:'UNVERIFIED'}],
  ['linux-poe2-public-endgame',{state:'PASS',stage:'endgame-complete',exitCode:0,publicEndgame:baseline('gemling100').case,coverage:'FIXED_PUBLIC_ENDGAME_REPEAT_PARTIAL',windows:'NOT_RUN',gui:'NOT_RUN',independentReimport:'NOT_RUN',game1_0:'UNVERIFIED'}]
 ];
 for(const [recipe,e] of evidence){
  const f=fixture();try{
   const run=f.addRun({recipe,evidence:e}),result=f.reader.result(run.id);
   assert.equal(result.run.state,'PASS',recipe);
   assert.equal(result.run.tasks[0].evidence.independentReimport,'NOT_RUN');
   assert.equal(result.run.tasks[0].evidence.game1_0,'UNVERIFIED');
   f.updateReceipt(run,r=>{r.evidence.independentReimport='PASS';});
   assert.equal(f.reader.result(run.id).run.state,'UNVERIFIED',recipe);
   f.updateReceipt(run,r=>{r.evidence={state:'PASS',stage:'unit-complete',exitCode:0};});
   assert.equal(f.reader.result(run.id).run.state,'UNVERIFIED',recipe);
  }finally{f.close();}
 }
});

test('a whole workflow requires every declared task and matching task receipt',()=>{
 const f=fixture();try{
  const jobs=[jobOf('linux-offline','first'),{...jobOf('linux-offline','second'),needs:['first']}];
  const run=f.addRun({plan:planOf(jobs)}),remote=randomUUID();
  const second={...run.record,job_id:remote};
  f.db.prepare('INSERT INTO tasks(run,name,state,reason,remote,binding,started,finished,result) VALUES(?,?,?,?,?,?,?,?,?)')
   .run(run.id,'second','PASS','VERIFIED_STAGES',remote,'resident:pob',1000,1020,JSON.stringify(second));
  const complete=f.reader.result(run.id);
  assert.equal(complete.run.state,'PASS');assert.equal(complete.run.tasks.length,2);
  f.db.prepare("UPDATE tasks SET result=? WHERE run=? AND name='second'").run(JSON.stringify(run.record),run.id);
  assert.equal(f.reader.result(run.id).run.state,'UNVERIFIED');
  f.db.prepare("DELETE FROM tasks WHERE run=? AND name='second'").run(run.id);
  assert.equal(f.reader.result(run.id).run.state,'UNVERIFIED');
 }finally{f.close();}
});

test('Windows PASS requires exact fixed cases, pins, runtime digests and smoke',()=>{
 const e={stage:'windows-native',exitCode:0,coverage:'POB2_WIN_FIXED_PUBLIC_READONLY_PASS_PARTIAL',platform:'win32-x64',
  pins:{...PUBLIC_CAMPAIGN_PINS},runtimeSha256:{'lua-utf8.dll':'d'.repeat(64),'lua51.dll':'e'.repeat(64),'luajit.exe':'f'.repeat(64)},
  publicCases:[...baseline('campaign').cases,baseline('gemling100').case].map(row=>({...row,windows:'PASS_FIXED_READONLY'})),
  smoke:{version:'0.23.1',tree:'0_5',characterClass:'Ranger',skill:'Chaos Bolt',life:65,dps:9.986666666666666}};
 const f=fixture();try{
  const run=f.addRun({recipe:'windows-poe2-fixed',evidence:e});
  const result=f.reader.result(run.id);
  assert.equal(result.run.state,'PASS');assert.equal(result.run.tasks[0].profile,'windows');
  assert.equal(result.run.tasks[0].evidence.fullWindowsEngine,'NOT_ESTABLISHED');
  assert.equal(result.run.tasks[0].evidence.gui,'NOT_RUN');
  for(const mutate of [
   r=>{r.pins.pob=other;},r=>{r.platform='linux';},r=>{r.runtimeSha256['lua51.dll']='bad';},
   r=>{r.publicCases[0].stats.Life.value+=1;},r=>{r.smoke.dps=1;},r=>{r.coverage='FULL_WINDOWS_PASS';}
  ]){
   f.db.prepare('UPDATE tasks SET result=? WHERE run=?').run(JSON.stringify(run.record),run.id);
   f.updateReceipt(run,r=>mutate(r.evidence));
   assert.equal(f.reader.result(run.id).run.state,'UNVERIFIED');
  }
 }finally{f.close();}
});

test('confirmed failures and cancellations are distinct from unverified execution',()=>{
 const f=fixture();try{
  const failed=f.addRun({state:'FAIL',evidence:{state:'FAIL',stage:'unit',exitCode:1}});
  assert.equal(f.reader.result(failed.id).run.state,'FAIL');
  for(const exitCode of [124,125,128,137,255]){
   const unresolved=f.addRun({state:'FAIL',evidence:{state:'FAIL',stage:'unit',exitCode}});
   assert.equal(f.reader.result(unresolved.id).run.state,'UNVERIFIED');
  }
  const fetchFailure={state:'FAIL',stage:'fetch',exitCode:128,diagnostic:'NETWORK_UNAVAILABLE'};
  const fetch=f.addRun({state:'FAIL',evidence:fetchFailure});
  const read=()=>f.reader.result(fetch.id).run.tasks[0];
  assert.equal(read().state,'UNVERIFIED');
  assert.deepEqual(read().evidence,{...fetchFailure,state:'UNVERIFIED'});
  f.updateReceipt(fetch,r=>{r.evidence.diagnostic='unbounded detail';});
  assert.equal(read().evidence,undefined);
  f.updateReceipt(fetch,r=>{r.evidence=fetchFailure;r.terminationVerified=false;});
  assert.equal(read().evidence,undefined);
  const timeout=f.addRun({state:'FAIL',reason:'GUEST_TIMEOUT',evidence:{stage:'timeout',exitCode:124}});
  assert.equal(f.reader.result(timeout.id).run.tasks[0].evidence.coverage,'CONFIRMED_GUEST_TIMEOUT');
  const before=f.addRun({state:'CANCELLED',reason:'BEFORE_DISPATCH',receipt:false});
  assert.equal(f.reader.result(before.id).run.state,'CANCELLED');
  const cancelled=f.addRun({state:'CANCELLED',reason:'GUEST_CONFIRMED'});
  f.updateReceipt(cancelled,r=>{r.dispatched=true;delete r.evidence;});
  assert.equal(f.reader.result(cancelled.id).run.tasks[0].evidence_status,'CONFIRMED_TERMINATION');
  f.updateReceipt(cancelled,r=>{r.terminationVerified=false;});
  assert.equal(f.reader.result(cancelled.id).run.state,'UNVERIFIED');
  const uncertain=f.addRun({state:'UNKNOWN',receipt:false});
  assert.equal(f.reader.result(uncertain.id).run.state,'UNKNOWN');
  assert.equal(f.reader.sourceState().pendingCount,1);
 }finally{f.close();}
});

test('active or unknown tasks outside the history window continue to block source movement',()=>{
 const f=fixture();try{
  const oldest=f.addRun({state:'UNKNOWN',receipt:false});
  for(let i=0;i<55;i++)f.addRun();
  const status=f.reader.status(),source=f.reader.sourceState();
  assert.equal(status.attempts.length,50);assert.equal(status.history_truncated,true);
  assert.ok(!status.attempts.some(r=>r.run_id===oldest.id));
  assert.equal(status.active.run_id,oldest.id);assert.equal(status.active.state,'UNKNOWN');
  assert.equal(status.recovery_or_busy,true);assert.equal(source.active,true);
  assert.equal(source.pendingCount,1);assert.equal(source.activeCount,1);
  assert.equal(source.head,sha);assert.equal(source.sourceRoot,f.sourceRoot);
  assert.equal(source.ref,ref);assert.equal(source.registrationId,f.registrationId);
 }finally{f.close();}
});

test('bounded active summaries do not truncate the source gate and unknown states fail closed',()=>{
 const f=fixture();try{
  for(let i=0;i<130;i++)f.addRun({state:'QUEUED',receipt:false});
  const corrupt=f.addRun({state:'CORRUPTED_PRIVATE_STATE',receipt:false});
  const status=f.reader.status(),source=f.reader.sourceState();
  assert.equal(status.status,'OK');assert.equal(status.active_tasks.length,128);
  assert.equal(status.active_tasks_truncated,true);assert.equal(source.pendingCount,131);
  assert.equal(source.queuedCount,130);assert.equal(source.invalidCount,1);assert.equal(source.active,true);
  const result=f.reader.result(corrupt.id);
  assert.equal(result.run.state,'UNVERIFIED');
  assert.ok(!JSON.stringify({status,result}).includes('CORRUPTED_PRIVATE_STATE'));
 }finally{f.close();}
});

test('the SELECT-only source helper reuses an existing reservation without nested transactions',()=>{
 const f=fixture();try{
  f.addRun();const before=readFileSync(f.dbPath);
  f.db.exec('BEGIN IMMEDIATE');
  const state=readVmCiSourceState(f.db,f.options);
  assert.equal(state.active,false);assert.equal(state.head,sha);
  // A readOnly connection can observe the committed snapshot while another
  // connection reserves the writer slot, without upgrading its own lock.
  assert.equal(f.reader.sourceState().status,'OK');
  f.db.exec('COMMIT');
  assert.deepEqual(readFileSync(f.dbPath),before);
  f.db.exec('BEGIN EXCLUSIVE');
  const unavailable=f.reader.status();
  assert.equal(unavailable.status,'UNAVAILABLE');assert.equal(unavailable.reason,'VM_CI_BUSY');
  f.db.exec('ROLLBACK');
  assert.equal(f.reader.status().status,'OK');
 }finally{if(f.db.isTransaction)f.db.exec('ROLLBACK');f.close();}
});

test('missing databases are not created and registration/schema mismatches expose no raw details',()=>{
 const f=fixture();try{
  const missing=join(f.root,'absent.sqlite');
  assert.equal(createVmCiReader({...f.options,dbPath:missing}).status().status,'UNAVAILABLE');
  assert.equal(existsSync(missing),false);
  assert.equal(createVmCiReader({...f.options,registrationId:f.foreignId}).status().reason,'VM_CI_REGISTRATION_MISMATCH');
  assert.throws(()=>createVmCiReader({...f.options,ref:'main'}),/VM_CI_BINDING_INVALID/);
  assert.throws(()=>createVmCiReader({...f.options,dbPath:':memory:'}),/VM_CI_BINDING_INVALID/);
  assert.equal(f.reader.result('not-a-uuid').status,'REFUSED');
  f.db.prepare('UPDATE repos SET root=? WHERE id=?').run('PRIVATE_ROOT',f.registrationId);
  const rootMismatch=f.reader.status();assert.equal(rootMismatch.reason,'VM_CI_REGISTRATION_MISMATCH');
  assert.ok(!JSON.stringify(rootMismatch).includes('PRIVATE_ROOT'));
  f.db.prepare('UPDATE repos SET root=? WHERE id=?').run(f.sourceRoot,f.registrationId);
  f.db.exec("UPDATE instance SET scope='host-qualification'");
  assert.equal(f.reader.status().reason,'VM_CI_SCOPE_MISMATCH');
  f.db.exec("UPDATE instance SET scope='managed'; DROP TABLE tasks");
  assert.equal(f.reader.status().reason,'VM_CI_SCHEMA_UNVERIFIED');
 }finally{f.close();}
});

test('disabled registration remains visible but cannot be treated as enrolled for sync',()=>{
 const f=fixture();try{
  f.addRun();f.db.prepare('UPDATE repos SET enabled=0,issue=? WHERE id=?').run('PRIVATE_SENTINEL',f.registrationId);
  assert.equal(f.reader.sourceState().enabled,false);
  const status=f.reader.status();assert.equal(status.registration.enabled,false);
  assert.equal(status.registration.issue,'REASON_UNVERIFIED');
  assert.ok(!JSON.stringify(status).includes('PRIVATE_SENTINEL'));
 }finally{f.close();}
});

test('linked databases, invalid plans and foreign parent relations fail closed',()=>{
 const f=fixture();try{
  const run=f.addRun(),foreign=f.addRun({project:f.foreignId});
  f.db.prepare("UPDATE runs SET parent=?,kind='RERUN' WHERE id=?").run(foreign.id,run.id);
  const related=f.reader.result(run.id);
  assert.equal(related.run.state,'UNVERIFIED');assert.equal(related.run.parent_run_id,null);
  assert.ok(!JSON.stringify(related).includes(foreign.id));
  f.db.prepare('UPDATE runs SET parent=NULL,plan=? WHERE id=?').run('PRIVATE_PLAN'.repeat(7000),run.id);
  assert.equal(f.reader.result(run.id).run.state,'UNVERIFIED');
  const alias=join(f.root,'linked.sqlite');linkSync(f.dbPath,alias);
  assert.equal(createVmCiReader({...f.options,dbPath:alias}).status().reason,'VM_CI_PATH_UNVERIFIED');
 }finally{f.close();}
});
