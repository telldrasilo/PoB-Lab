// SPDX-License-Identifier: GPL-3.0-only
// One incident only. Source preparation is not permission to run apply.
// The trusted Windows wrapper holds the existing lifecycle mutex. No MCP,
// dispatcher, gateway lifecycle, epoch change, or retry is added here.
import {createHash} from 'node:crypto';
import {lstatSync,realpathSync} from 'node:fs';
import {dirname,isAbsolute,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';

export const INCIDENT=Object.freeze({
 id:'51ba3db8-dd42-4fb9-9040-b58ed72c507a',
 recipe:'linux-poe2-public-campaign',
 revision:'73d69db4a7cfc6b252a8388175469c2150f15e2b',
 state:'UNVERIFIED',submitted:1796838239134,claimed:1796838239141,
 finished:1796838551241,reason:'EVIDENCE_UNVERIFIED',
 evidence:'{"state":"UNVERIFIED","stage":"unit","exitCode":124,"diagnostic":"UNKNOWN"}'
});
export const OWNER_ACKNOWLEDGEMENT=`CONFIRM ${INCIDENT.id} FAIL`;
const JOURNAL='pob_ci_recovery_51ba3db8',RECEIPT_LIMIT=8192;
const ROW_KEYS='id,recipe,revision,state,submitted,claimed,finished,reason,evidence';
const JOURNAL_KEYS='job_id,original_row,guest_receipt,recovered_utc_ms,resulting_evidence,acknowledgement';
const ORIGINAL=JSON.stringify(INCIDENT);
const SAFE_ERRORS=new Set(['CI_RECOVERY_APPROVAL_REQUIRED','CI_RECOVERY_LOCAL_ONLY',
 'CI_RECOVERY_STATE_REVIEW','CI_RECOVERY_RECEIPT_INVALID','CI_RECOVERY_RECEIPT_STALE']);
const fail=(code='CI_RECOVERY_STATE_REVIEW')=>{throw Error(code);};
const exact=(value,keys)=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&
 Object.keys(value).sort().join(',')===keys.split(',').sort().join(',');
const sameRow=(actual,expected)=>!!actual&&Object.keys(expected).every(key=>actual[key]===expected[key]);
const digest=text=>createHash('sha256').update(text,'utf8').digest('hex');

export function validateScopeReceipt(raw,now=Date.now()){
 if(typeof raw!=='string'||Buffer.byteLength(raw,'utf8')>RECEIPT_LIMIT||
    !Number.isSafeInteger(now)||now<INCIDENT.finished)fail('CI_RECOVERY_RECEIPT_INVALID');
 let receipt;
 try{receipt=JSON.parse(raw);}catch{fail('CI_RECOVERY_RECEIPT_INVALID');}
 // Preserve the guest's compact ASCII JSON, permitting surrounding whitespace.
 // This also rejects duplicate keys and alternate/ambiguous JSON encodings.
 if(JSON.stringify(receipt)!==raw.trim()||!exact(receipt,
  'schema,jobId,revision,uid,bootId,recordedUtcMs,targets,remainingCalculationProcesses,runLock,logSha256,method')||
  receipt.schema!=='POB_CI_SCOPE_STOPPED_V1'||receipt.jobId!==INCIDENT.id||
  receipt.revision!==INCIDENT.revision||receipt.uid!==1001||
  typeof receipt.bootId!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(receipt.bootId)||
  !Number.isSafeInteger(receipt.recordedUtcMs)||receipt.recordedUtcMs<INCIDENT.finished||
  receipt.remainingCalculationProcesses!==0||receipt.runLock!=='HELD_EXCLUSIVE'||
  receipt.method!=='PIDFD_SIGKILL'||typeof receipt.logSha256!=='string'||!/^[a-f0-9]{64}$/.test(receipt.logSha256)||
  !Array.isArray(receipt.targets)||receipt.targets.length!==2)fail('CI_RECOVERY_RECEIPT_INVALID');
 for(const target of receipt.targets){
  if(!exact(target,'pid,startTicks,pidNamespace,nspid,exited')||
   ![131299,132876].includes(target.pid)||target.nspid!==1||target.exited!==true||
   typeof target.startTicks!=='string'||!/^[1-9][0-9]{0,19}$/.test(target.startTicks)||
   typeof target.pidNamespace!=='string'||!/^pid:\[[1-9][0-9]{0,19}\]$/.test(target.pidNamespace))
   fail('CI_RECOVERY_RECEIPT_INVALID');
 }
 if(new Set(receipt.targets.map(target=>target.pid)).size!==2||
    new Set(receipt.targets.map(target=>target.pidNamespace)).size!==2)fail('CI_RECOVERY_RECEIPT_INVALID');
 if(now-receipt.recordedUtcMs>30*60_000||receipt.recordedUtcMs-now>60_000)
  fail('CI_RECOVERY_RECEIPT_STALE');
 // An owner-transferred attestation, not independently authenticated guest
 // evidence. Freshness is only an acceptance limit; no current boot is checked.
 return receipt;
}

function resultingEvidence(raw,recoveredUtcMs){
 return JSON.stringify({state:'FAIL',stage:'unit',exitCode:124,
  diagnostic:'OWNER_RECOVERY_CONFIRMED',original:JSON.parse(INCIDENT.evidence),
  recovery:{schema:'POB_CI_INCIDENT_RECOVERY_V1',recordedUtcMs:recoveredUtcMs,
   scopeStopped:true,proof:'OWNER_ATTESTATION',guestReceiptSha256:digest(raw)},
  retryPermitted:false});
}

function assertTable(db,name,columns){
 if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(name)||
  db.prepare(`PRAGMA table_info(${name})`).all().map(row=>row.name).join(',')!==columns||
  db.prepare(`PRAGMA foreign_key_list(${name})`).all().length||
  db.prepare("SELECT 1 FROM sqlite_schema WHERE type='trigger' AND tbl_name=?").get(name))fail();
}

function readJournal(db){
 if(!db.prepare('SELECT 1 FROM sqlite_schema WHERE name=?').get(JOURNAL))return null;
 assertTable(db,JOURNAL,JOURNAL_KEYS);
 const lengths=db.prepare(`SELECT job_id,length(CAST(original_row AS BLOB)) original,
  length(CAST(guest_receipt AS BLOB)) receipt,length(CAST(resulting_evidence AS BLOB)) evidence,
  length(CAST(acknowledgement AS BLOB)) acknowledgement FROM ${JOURNAL} LIMIT 2`).all();
 if(lengths.length!==1||lengths[0].job_id!==INCIDENT.id||
    !Number.isInteger(lengths[0].original)||lengths[0].original>1024||
    !Number.isInteger(lengths[0].receipt)||lengths[0].receipt>RECEIPT_LIMIT||
    !Number.isInteger(lengths[0].evidence)||lengths[0].evidence>2048||
    !Number.isInteger(lengths[0].acknowledgement)||lengths[0].acknowledgement>128)fail();
 const journal=db.prepare(`SELECT ${JOURNAL_KEYS} FROM ${JOURNAL} WHERE job_id=?`).get(INCIDENT.id);
 if(journal.original_row!==ORIGINAL||journal.acknowledgement!==OWNER_ACKNOWLEDGEMENT||
    !Number.isSafeInteger(journal.recovered_utc_ms)||journal.recovered_utc_ms<INCIDENT.finished)fail();
 validateScopeReceipt(journal.guest_receipt,journal.recovered_utc_ms);
 if(journal.resulting_evidence!==resultingEvidence(journal.guest_receipt,journal.recovered_utc_ms))fail();
 return journal;
}

function inspectIncident(db){
 assertTable(db,'pob_ci_jobs',ROW_KEYS);
 // Bound reads even when a local database is malformed. Never emit its values.
 const size=db.prepare('SELECT length(CAST(evidence AS BLOB)) size FROM pob_ci_jobs WHERE id=?').get(INCIDENT.id);
 if(!size||!Number.isInteger(size.size)||size.size>2048)fail();
 const row=db.prepare(`SELECT ${ROW_KEYS} FROM pob_ci_jobs WHERE id=?`).get(INCIDENT.id);
 const journal=readJournal(db);
 if(journal){
  if(!sameRow(row,{...INCIDENT,state:'FAIL',reason:'OWNER_RECOVERY_CONFIRMED',evidence:journal.resulting_evidence}))fail();
  return {row,journal,recovered:true};
 }
 if(!sameRow(row,INCIDENT))fail();
 const busy=db.prepare("SELECT id FROM pob_ci_jobs WHERE state IN ('QUEUED','CLAIMED','UNVERIFIED') LIMIT 2").all();
 if(busy.length!==1||busy[0].id!==INCIDENT.id)fail();
 return {row,journal:null,recovered:false};
}

function report(recovered,changed,receiptProvided){
 return {result:recovered?'POB_CI_INCIDENT_RECOVERED':'POB_CI_INCIDENT_PREVIEW',
  jobId:INCIDENT.id,revision:INCIDENT.revision,state:recovered?'FAIL':'UNVERIFIED',
  reason:recovered?'OWNER_RECOVERY_CONFIRMED':INCIDENT.reason,
  proposedState:'FAIL',guestReceipt:receiptProvided?'OWNER_ATTESTATION':'NOT_PROVIDED',
  changed,autoRetry:false};
}

export function previewIncidentRecovery(db,{guestReceipt,now=Date.now()}={}){
 const state=inspectIncident(db);
 if(guestReceipt!==undefined){
  if(state.recovered){if(guestReceipt!==state.journal.guest_receipt)fail('CI_RECOVERY_RECEIPT_INVALID');}
  else validateScopeReceipt(guestReceipt,now);
 }
 return report(state.recovered,false,guestReceipt!==undefined||state.recovered);
}

export function applyIncidentRecovery(db,{ownerApproved,acknowledgement,guestReceipt,now=Date.now()}={}){
 if(ownerApproved!==true||acknowledgement!==OWNER_ACKNOWLEDGEMENT)fail('CI_RECOVERY_APPROVAL_REQUIRED');
 if(typeof guestReceipt!=='string'||Buffer.byteLength(guestReceipt,'utf8')>RECEIPT_LIMIT)
  fail('CI_RECOVERY_RECEIPT_INVALID');
 // BEGIN IMMEDIATE serializes this compare-and-swap with the live queue.
 // synchronous=FULL is per connection; no queue service is started or migrated.
 db.exec('PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL; BEGIN IMMEDIATE');
 try{
  const state=inspectIncident(db);
  if(state.recovered){
   if(guestReceipt!==state.journal.guest_receipt)fail('CI_RECOVERY_RECEIPT_INVALID');
   db.exec('COMMIT');return report(true,false,true);
  }
  validateScopeReceipt(guestReceipt,now);
  const evidence=resultingEvidence(guestReceipt,now);
  // Append-only through this tool. This is atomic durable local history, not
  // a tamper-proof log against the Windows owner/administrator.
  db.exec(`CREATE TABLE ${JOURNAL} (
   job_id TEXT PRIMARY KEY CHECK(job_id='${INCIDENT.id}'),original_row TEXT NOT NULL,
   guest_receipt TEXT NOT NULL,recovered_utc_ms INTEGER NOT NULL,
   resulting_evidence TEXT NOT NULL,acknowledgement TEXT NOT NULL)`);
  db.prepare(`INSERT INTO ${JOURNAL}(${JOURNAL_KEYS}) VALUES(?,?,?,?,?,?)`)
   .run(INCIDENT.id,ORIGINAL,guestReceipt,now,evidence,acknowledgement);
  const changed=db.prepare(`UPDATE pob_ci_jobs SET state='FAIL',reason='OWNER_RECOVERY_CONFIRMED',evidence=?
   WHERE id=? AND recipe=? AND revision=? AND state=? AND submitted=? AND claimed=? AND finished=? AND reason=? AND evidence=?`)
   .run(evidence,...Object.values(INCIDENT));
  if(changed.changes!==1||!inspectIncident(db).recovered)fail();
  db.exec('COMMIT');
  return report(true,true,true);
 }catch(error){
  try{db.exec('ROLLBACK');}catch{}
  if(SAFE_ERRORS.has(error?.message))throw error;
  fail();
 }
}

function assertOrdinaryPath(path,directory=false){
 const item=lstatSync(path);
 if(item.isSymbolicLink()||(directory?!item.isDirectory():!item.isFile()||item.nlink!==1)||
    realpathSync.native(path).toLowerCase()!==path.toLowerCase())fail();
 for(let parent=dirname(path);;){
  const value=lstatSync(parent);
  if(value.isSymbolicLink()||!value.isDirectory())fail();
  const next=dirname(parent);if(next===parent)break;parent=next;
 }
}

async function readEnvelope(){
 const parts=[];let size=0;
 const timer=setTimeout(()=>process.stdin.destroy(Error('CI_RECOVERY_RECEIPT_INVALID')),5000);
 try{
  for await(const bytes of process.stdin){
   size+=bytes.length;if(size>16_384)fail('CI_RECOVERY_RECEIPT_INVALID');parts.push(bytes);
  }
  return JSON.parse(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(Buffer.concat(parts)));
 }catch{fail('CI_RECOVERY_RECEIPT_INVALID');}finally{clearTimeout(timer);}
}

async function main(){
 const action=process.argv[2]??'preview';
 if(process.platform!=='win32'||process.argv.length>3||!['preview','preview-receipt','apply'].includes(action)||
    !process.env.LOCALAPPDATA||!isAbsolute(process.env.LOCALAPPDATA))fail('CI_RECOVERY_LOCAL_ONLY');
 let input={};
 if(action!=='preview')input=await readEnvelope();
 if(action==='preview-receipt'&&!exact(input,'guestReceipt'))fail('CI_RECOVERY_RECEIPT_INVALID');
 if(action==='apply'&&(!exact(input,'ownerApproved,acknowledgement,guestReceipt')||
    process.env.POB_CI_RECOVERY_LIFECYCLE_HELD!==INCIDENT.id))fail('CI_RECOVERY_APPROVAL_REQUIRED');
 // The marker is a cooperative caller contract; the PowerShell wrapper owns
 // the actual named mutex and private Windows ACL checks, not this marker.
 const root=join(process.env.LOCALAPPDATA,'PoB-CI-Host'),path=join(root,'ci.sqlite');
 assertOrdinaryPath(root,true);
 for(const suffix of ['','-journal','-wal','-shm']){
  try{assertOrdinaryPath(path+suffix);}catch(error){if(!suffix||error.code!=='ENOENT')throw error;}
 }
 const db=new DatabaseSync(path,{readOnly:action!=='apply',allowExtension:false});
 try{
  const result=action==='apply'?applyIncidentRecovery(db,input):previewIncidentRecovery(db,input);
  process.stdout.write(JSON.stringify(result)+'\n');
 }finally{db.close();}
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 main().catch(error=>{process.stderr.write((SAFE_ERRORS.has(error?.message)?error.message:'CI_RECOVERY_STATE_REVIEW')+'\n');process.exitCode=1;});
}
