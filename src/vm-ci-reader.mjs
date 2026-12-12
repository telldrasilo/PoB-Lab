// SPDX-License-Identifier: GPL-3.0-only
// A PoB-only projection of the installed shared controller. This module never
// creates/migrates a queue, submits a job, executes a command or changes a ref.
import {DatabaseSync} from 'node:sqlite';
import {lstatSync,realpathSync,readFileSync} from 'node:fs';
import {dirname,isAbsolute,resolve} from 'node:path';
import {isDeepStrictEqual as same} from 'node:util';
import {sameFileIdentity} from './file-identity.mjs';
import {validJobId,validRevision,parseCiReceipt} from './local-ci.mjs';
import {PUBLIC_CAMPAIGN_PINS,validatePublicCampaignCase} from './public-ci-receipt.mjs';
import {validatePublicEndgameCase} from './public-endgame-ci-receipt.mjs';

const REF='refs/heads/research/poe2-engine';
const HISTORY_LIMIT=50,ACTIVE_LIMIT=128,MAX_JSON=65536,MAX_DB=256*1024*1024;
const TERMINAL=['PASS','FAIL','CANCELLED','BLOCKED','NOT_RUN'];
const ACTIVE=['SENDING','RUNNING','UNKNOWN'];
const STATES=['QUEUED',...ACTIVE,...TERMINAL];
const RECIPES=['linux-offline','linux-poe2-engine','linux-poe2-public-campaign','linux-poe2-public-endgame','windows-poe2-fixed'];
const REASONS=new Set(('VERIFIED_STAGES PROCESS_FAILED GUEST_TIMEOUT STOPPED_BEFORE_GUEST GUEST_CONFIRMED '+
 'BEFORE_DISPATCH DEPENDENCY WAITING_FOR_BINDING WAITING_FOR_LAUNCHER LEGACY_BUSY WAITING_FOR_SUPERVISOR '+
 'WAITING_FOR_NETWORK_POLICY WAITING_FOR_ADDRESS WAITING_FOR_SSH WAITING_FOR_POB_WINDOWS PROFILE_NOT_ENROLLED '+
 'BINDING_MISMATCH PLAN_MISMATCH ORIGIN_MISMATCH RESEARCH_TIP_CHANGED WINDOWS_NOT_READY PREFLIGHT_REVIEW '+
 'ADAPTER_PREFLIGHT SUBMISSION_UNVERIFIED IDENTITY_OR_TRANSPORT CANCEL_UNVERIFIED RECEIPT_STATUS '+
 'DEADLINE_RECONCILE UNVERIFIED_TERMINATION ALREADY_EXISTS RECOVERY_CLOSED EXISTING_JOB '+
 'CI_ADDRESS_INVALID CI_VM_TIMEOUT CI_SSH_TIMEOUT CI_VM_ID_REQUIRED CI_VM_IDENTITY_CHANGED '+
 'CI_HOST_MEMORY_RESERVE CI_VM_STATE_REVIEW CI_VM_ADDRESS_AMBIGUOUS CI_VM_ADDRESS_UNAVAILABLE '+
 'CI_VM_MODULE_UNAVAILABLE CI_VM_ACCESS_DENIED CI_VM_RESOLVER_FAILED CI_PROBE_COMPONENT_MISSING '+
 'CI_PROBE_NODE_VERSION CI_SSH_HOST_KEY_FAILED CI_SSH_AUTH_FAILED CI_SSH_CONNECTION_FAILED '+
 'CI_PROBE_FAILED CI_PROBE_UNVERIFIED CI_PREFLIGHT_FAILED SOURCE_OFFLINE SOURCE_UNAVAILABLE '+
 'REF_MOVED WORKFLOW_FIELDS WORKFLOW_VERSION_OR_SIZE WORKFLOW_JOB NEEDS_MUST_PRECEDE_JOB '+
 'WORKFLOW_TOO_LARGE WORKFLOW_MISMATCH WORKFLOW_JSON ADD_CI_PROJECT_JSON PARTIAL_CLONE_UNSUPPORTED '+
 'SOURCE_GIT_ERROR SOURCE_QUOTA SOURCE_INDEX_LIMIT SOURCE_OBJECT_UNAVAILABLE SOURCE_OBJECT_MISMATCH '+
 'UNSUPPORTED_SUBMODULE UNSUPPORTED_LINK UNSUPPORTED_LFS UNSUPPORTED_MODE UNSUPPORTED_PATH PATH_COLLISION').split(' '));
const HEALTH_STAGES=new Set('STARTING RESERVED CHECKING_NETWORK EXECUTING GUEST_ACTIVE GUEST_STAGE RECOVERY_LOCK_PENDING DRAINING RECOVERY_REQUIRED PAUSED WAITING_FOR_LEGACY WAITING SOURCE_OFFLINE IDLE'.split(' '));
const columns={instance:['id','scope'],control:['id','paused'],repos:['id','root','ref','head','issue','enabled'],
 runs:['id','repo','parent','kind','created','plan'],tasks:['run','name','state','reason','remote','binding','started','finished','result']};
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const exact=(x,keys)=>object(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const name=x=>typeof x==='string'&&/^[a-z][a-z0-9-]{0,62}$/.test(x);
const integer=x=>Number.isSafeInteger(x)&&x>=0;
const time=x=>x===null||integer(x);
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const reason=x=>x===null?null:REASONS.has(x)?x:'REASON_UNVERIFIED';
const fail=code=>{throw Error(code);};
const check=(yes,code='VM_CI_RECORD_INVALID')=>{if(!yes)fail(code);};
const bounded=(column,max)=>`CASE WHEN length(CAST(${column} AS BLOB))<=${max} THEN ${column} END AS ${column}`;
const numeric=column=>`CASE WHEN typeof(${column})='integer' THEN ${column} END AS ${column}`;
const pathKey=p=>process.platform==='win32'?resolve(p).toLowerCase():resolve(p);
const unavailable=e=>({status:'UNAVAILABLE',backend:'vm-ci',project:'pob',reason:
 e?.errcode===5||e?.errcode===6?'VM_CI_BUSY':/^VM_CI_[A-Z_]+$/.test(e?.message??'')?e.message:'VM_CI_UNAVAILABLE',live:'NOT_RUN'});

function bindingOf({registrationId,sourceRoot,ref='research/poe2-engine'}={}){
 check(validJobId(registrationId)&&typeof sourceRoot==='string'&&isAbsolute(sourceRoot)&&
  sourceRoot.length<=4096&&!sourceRoot.includes('\0')&&[REF,REF.slice(11)].includes(ref),'VM_CI_BINDING_INVALID');
 return {registrationId,sourceRoot:resolve(sourceRoot),ref:REF};
}
function schema(db){
 const tables=db.prepare("SELECT name,type,sql FROM sqlite_schema WHERE name IN ('instance','control','repos','runs','tasks')").all();
 for(const [table,required] of Object.entries(columns)){
  const found=tables.find(t=>t.name===table);
  check(found?.type==='table'&&/^CREATE TABLE\b/i.test(found.sql??''),'VM_CI_SCHEMA_UNVERIFIED');
  const present=db.prepare(`PRAGMA table_info('${table}')`).all().map(row=>row.name);
  check(required.every(key=>present.includes(key)),'VM_CI_SCHEMA_UNVERIFIED');
 }
 check(db.prepare('SELECT '+bounded('scope',32)+' FROM instance WHERE id=1').get()?.scope==='managed','VM_CI_SCOPE_MISMATCH');
}
function registration(db,binding){
 const row=db.prepare('SELECT id,'+[bounded('root',4096),bounded('ref',256),bounded('head',40),bounded('issue',80),numeric('enabled')].join(',')+
  ' FROM repos WHERE id=?').get(binding.registrationId);
 check(row&&typeof row.root==='string'&&row.root.length<=4096&&isAbsolute(row.root)&&
  pathKey(row.root)===pathKey(binding.sourceRoot)&&row.ref===binding.ref&&
  (row.head===null||validRevision(row.head))&&[0,1].includes(row.enabled),'VM_CI_REGISTRATION_MISMATCH');
 const twins=db.prepare('SELECT '+bounded('id',36)+' FROM repos WHERE root=? AND ref=? AND enabled=1 LIMIT 2').all(row.root,row.ref);
 check(twins.length<=1&&(!row.enabled||twins[0]?.id===row.id),'VM_CI_REGISTRATION_MISMATCH');
 return row;
}

// Internal lifecycle data, not an RPC response. The caller may already hold a
// BEGIN IMMEDIATE reservation while moving a ref. This helper only SELECTs;
// it neither opens a connection nor begins, upgrades or commits a transaction.
export function readVmCiSourceState(db,options){
 const binding=bindingOf(options);schema(db);
 const row=registration(db,binding);
 const counts=db.prepare(`SELECT
  count(*) FILTER(WHERE t.state='QUEUED') AS queuedCount,
  count(*) FILTER(WHERE t.state IN ('SENDING','RUNNING','UNKNOWN')) AS activeCount,
  count(*) FILTER(WHERE t.state IS NULL OR t.state NOT IN ('QUEUED','SENDING','RUNNING','UNKNOWN','PASS','FAIL','CANCELLED','BLOCKED','NOT_RUN')) AS invalidCount,
  count(*) FILTER(WHERE t.state IS NULL OR t.state NOT IN ('PASS','FAIL','CANCELLED','BLOCKED','NOT_RUN')) AS pendingCount
  FROM tasks t JOIN runs r ON r.id=t.run WHERE r.repo=?`).get(binding.registrationId);
 check(Object.values(counts).every(integer),'VM_CI_RECORD_INVALID');
 return {status:'OK',...binding,head:row.head,enabled:row.enabled===1,active:counts.pendingCount>0,...counts};
}
function ordinaryPath(path,directory){
 const stat=lstatSync(path,{bigint:true});
 check(!stat.isSymbolicLink()&&(directory?stat.isDirectory():stat.isFile())&&
  pathKey(realpathSync.native(path))===pathKey(path),'VM_CI_PATH_UNVERIFIED');
 if(!directory)check(stat.nlink===1n&&stat.size>0n&&stat.size<=BigInt(MAX_DB),'VM_CI_PATH_UNVERIFIED');
 return stat;
}
function dbIdentity(path){
 for(let dir=dirname(path);;){ordinaryPath(dir,true);const parent=dirname(dir);if(parent===dir)break;dir=parent;}
 return ordinaryPath(path,false);
}
function planOf(raw){
 const plan=JSON.parse(raw);
 check(exact(plan,['sha','tree','format','digest','fileCount','version','workflow','jobs'])&&
  validRevision(plan.sha)&&validRevision(plan.tree)&&plan.format==='sha1'&&digest(plan.digest)&&
  integer(plan.fileCount)&&plan.fileCount>0&&plan.fileCount<=20000&&plan.version===1&&name(plan.workflow)&&
  Array.isArray(plan.jobs)&&plan.jobs.length>0&&plan.jobs.length<=32);
 const seen=new Set();
 for(const job of plan.jobs){
  check(exact(job,['id','profile','recipe','needs','cwd','timeoutSeconds'])&&name(job.id)&&!seen.has(job.id)&&
   RECIPES.includes(job.recipe)&&job.profile===(job.recipe==='windows-poe2-fixed'?'windows':'linux')&&job.cwd==='.'&&
   integer(job.timeoutSeconds)&&job.timeoutSeconds>=1&&job.timeoutSeconds<=7200&&
   (job.recipe!=='windows-poe2-fixed'||job.timeoutSeconds===900)&&Array.isArray(job.needs)&&
   new Set(job.needs).size===job.needs.length&&job.needs.every(dep=>seen.has(dep)));
  seen.add(job.id);
 }
 return plan;
}
const runSql='SELECT '+[bounded('id',36),bounded('repo',36),bounded('parent',36),bounded('kind',8),numeric('created'),bounded('plan',MAX_JSON)].join(',')+' FROM runs';
const taskSql='SELECT '+[bounded('name',63),bounded('state',16),bounded('reason',80),bounded('remote',36),bounded('binding',32),numeric('started'),numeric('finished'),bounded('result',MAX_JSON)].join(',')+`,
 CASE WHEN result IS NOT NULL AND length(CAST(result AS BLOB))>${MAX_JSON} THEN 1 ELSE 0 END AS oversized FROM tasks`;

let windowsCases;
function fixedWindowsCases(){
 if(!windowsCases){
  const read=n=>{
   const text=readFileSync(new URL('../research/poe2/fixtures/public/'+n+'.baseline.json',import.meta.url),'utf8');
   check(Buffer.byteLength(text)<=MAX_JSON);return JSON.parse(text);
  };
  windowsCases=[...read('campaign').cases,read('gemling100').case].map(row=>({...row,windows:'PASS_FIXED_READONLY'}));
 }
 return windowsCases;
}
const restrictions={windows:'NOT_RUN',gui:'NOT_RUN',independentReimport:'NOT_RUN',game1_0:'UNVERIFIED',live:'NOT_RUN'};
function evidenceOf(e,job,state,revision){
 check(object(e)&&Number.isInteger(e.exitCode)&&e.exitCode>=0&&e.exitCode<=255&&
  (state==='PASS'?e.exitCode===0:e.exitCode!==0));
 if(e.stage==='timeout'){
  check(state==='FAIL'&&same(e,{stage:'timeout',exitCode:124}));return {...e,coverage:'CONFIRMED_GUEST_TIMEOUT',live:'NOT_RUN'};
 }
 if(job.recipe==='windows-poe2-fixed'){
  if(state==='FAIL'){check(same(e,{stage:'windows-native',exitCode:e.exitCode}));return {...e,coverage:'WINDOWS_PROCESS_FAILED',live:'NOT_RUN'};}
  check(exact(e,['stage','exitCode','coverage','platform','pins','runtimeSha256','publicCases','smoke'])&&
   e.stage==='windows-native'&&e.coverage==='POB2_WIN_FIXED_PUBLIC_READONLY_PASS_PARTIAL'&&e.platform==='win32-x64'&&
   same(e.pins,PUBLIC_CAMPAIGN_PINS)&&exact(e.runtimeSha256,['lua-utf8.dll','lua51.dll','luajit.exe'])&&
   Object.values(e.runtimeSha256).every(digest)&&same(e.publicCases,fixedWindowsCases())&&
   same(e.smoke,{version:'0.23.1',tree:'0_5',characterClass:'Ranger',skill:'Chaos Bolt',life:65,dps:9.986666666666666}));
  return {...e,fullWindowsEngine:'NOT_ESTABLISHED',gui:'NOT_RUN',independentReimport:'NOT_RUN',game1_0:'UNVERIFIED',live:'NOT_RUN'};
 }
 if(state==='FAIL'&&!['public-complete','endgame-complete'].includes(e.stage)){
  const wire=`POB_CI_RESULT\t${revision}\t${e.stage}\t${e.exitCode}${e.diagnostic===undefined?'':'\t'+e.diagnostic}`;
  const parsed=parseCiReceipt(revision,wire);
  if(parsed.state==='UNVERIFIED'){
   check(['fetch','revision','unit','engine'].includes(parsed.stage)&&
    (job.recipe!=='linux-offline'||parsed.stage!=='engine')&&
    ['FAIL','UNVERIFIED'].includes(e.state)&&same(e,{...parsed,state:e.state}));
   return parsed;
  }
  check(parsed.state==='FAIL'&&same(e,parsed)&&(job.recipe!=='linux-offline'||e.stage!=='engine'));
  return {...parsed,coverage:'LINUX_PROCESS_FAILED',live:'NOT_RUN'};
 }
 if(job.recipe==='linux-offline'){
  check(state==='PASS'&&same(e,{state:'PASS',stage:'unit-complete',exitCode:0}));
  return {...e,coverage:'LINUX_UNIT_ONLY',...restrictions};
 }
 if(job.recipe==='linux-poe2-engine'){
  const o=e.observed;
  check(state==='PASS'&&exact(e,['state','stage','exitCode','observed','windows','independentReimport','game1_0'])&&
   e.state==='PASS'&&e.stage==='complete'&&e.windows==='NOT_RUN'&&e.independentReimport==='NOT_RUN'&&e.game1_0==='UNVERIFIED'&&
   exact(o,['version','tree','characterClass','skill','life','dps'])&&o.version==='0.23.1'&&/^0_[1-5]$/.test(o.tree)&&
   typeof o.characterClass==='string'&&/^[A-Za-z][A-Za-z ]{0,39}$/.test(o.characterClass)&&o.skill==='Chaos Bolt'&&
   typeof o.life==='number'&&Number.isFinite(o.life)&&o.life>0&&typeof o.dps==='number'&&Number.isFinite(o.dps)&&o.dps>0);
  return {...e,coverage:'R1_LINUX_SYNTHETIC_REPEAT_PARTIAL',...restrictions};
 }
 const campaign=job.recipe==='linux-poe2-public-campaign';
 check(exact(e,['state','stage','exitCode',campaign?'publicCampaign':'publicEndgame','coverage','windows','gui','independentReimport','game1_0'])&&
  e.state===state&&e.stage===(campaign?'public-complete':'endgame-complete')&&
  e.coverage===(campaign?'FIXED_PUBLIC_CAMPAIGN_REPEAT_PARTIAL':'FIXED_PUBLIC_ENDGAME_REPEAT_PARTIAL')&&
  ['windows','gui','independentReimport'].every(k=>e[k]==='NOT_RUN')&&e.game1_0==='UNVERIFIED'&&[0,1].includes(e.exitCode));
 const cases=campaign?e.publicCampaign:[e.publicEndgame];
 check(Array.isArray(cases)&&cases.length===(campaign?2:1));
 cases.forEach((row,i)=>campaign?validatePublicCampaignCase(row,['oracle25','mercenary41'][i]):validatePublicEndgameCase(row));
 check(cases.every(c=>c.result!=='FAIL')===(state==='PASS')&&
  !cases.some(c=>c.result==='FAIL'&&['INSPECT_CLOSE_UNCONFIRMED','INSPECT_TIMEOUT'].includes(c.reason)));
 return {...e,live:'NOT_RUN'};
}
function taskOf(row,job,revision,details){
 const summary={name:job.id,recipe:job.recipe,profile:job.profile,state:row.state,
  reason:reason(row.reason),job_id:validJobId(row.remote)?row.remote:null,
  started_utc_ms:time(row.started)?row.started:null,finished_utc_ms:time(row.finished)?row.finished:null,
  duration_ms:integer(row.started)&&integer(row.finished)&&row.finished>=row.started?row.finished-row.started:null,
  evidence_status:'NOT_AVAILABLE'};
 try{
  check(STATES.includes(row.state)&&time(row.started)&&time(row.finished)&&!row.oversized&&
   [null,'resident:pob'].includes(row.binding)&&(row.remote===null||validJobId(row.remote)));
  if(!TERMINAL.includes(row.state)){
   check(row.finished===null&&(row.state==='QUEUED'||row.binding==='resident:pob'));
   return summary;
  }
  check(integer(row.finished));
  if(['BLOCKED','NOT_RUN'].includes(row.state)||(row.state==='CANCELLED'&&row.reason==='BEFORE_DISPATCH')){
   check(row.result===null&&row.remote===null);
   return {...summary,evidence_status:'NOT_RUN'};
  }
  const receipt=JSON.parse(row.result);
  check(object(receipt)&&Object.keys(receipt).every(k=>['job_id','recipe','revision','state','reason','started','finished','terminationVerified','dispatched','evidence'].includes(k))&&
   row.binding==='resident:pob'&&validJobId(row.remote)&&receipt.job_id===row.remote&&receipt.recipe===job.recipe&&
   receipt.revision===revision&&receipt.state===row.state&&receipt.reason===row.reason&&receipt.terminationVerified===true&&
   integer(row.started)&&integer(receipt.started)&&integer(receipt.finished)&&receipt.started>=row.started&&
   receipt.finished>=receipt.started&&row.finished>=receipt.finished&&
   (receipt.dispatched===undefined||typeof receipt.dispatched==='boolean'));
  if(row.state==='CANCELLED'){
   check(['STOPPED_BEFORE_GUEST','GUEST_CONFIRMED'].includes(receipt.reason)&&
    receipt.dispatched===(receipt.reason==='GUEST_CONFIRMED')&&receipt.evidence===undefined);
   return {...summary,evidence_status:'CONFIRMED_TERMINATION'};
  }
  check(receipt.reason===(row.state==='PASS'?'VERIFIED_STAGES':receipt.evidence?.stage==='timeout'?'GUEST_TIMEOUT':'PROCESS_FAILED'));
  const evidence=evidenceOf(receipt.evidence,job,row.state,revision);
  if(evidence.state==='UNVERIFIED'){
   return {...summary,state:'UNVERIFIED',reported_state:row.state,
    reason:'VM_CI_RECEIPT_UNVERIFIED',evidence_status:'UNVERIFIED',...(details?{evidence}:{})};
  }
  return {...summary,evidence_status:'VERIFIED_CONTRACT',...(details?{evidence}:{} )};
 }catch{return {...summary,state:'UNVERIFIED',reported_state:STATES.includes(row.state)?row.state:null,
  reason:'VM_CI_RECEIPT_UNVERIFIED',evidence_status:'UNVERIFIED'};}
}
function runState(tasks){
 if(tasks.some(t=>t.state==='UNVERIFIED'))return 'UNVERIFIED';
 if(tasks.some(t=>t.state==='UNKNOWN'))return 'UNKNOWN';
 if(tasks.some(t=>['SENDING','RUNNING'].includes(t.state)))return 'RUNNING';
 if(tasks.some(t=>t.state==='QUEUED'))return 'QUEUED';
 if(tasks.every(t=>t.state==='PASS'))return 'PASS';
 if(tasks.some(t=>t.state==='FAIL'))return 'FAIL';
 if(tasks.some(t=>t.state==='CANCELLED'))return 'CANCELLED';
 return 'NOT_RUN';
}
function runOf(db,row,details){
 const base={run_id:validJobId(row.id)?row.id:null,parent_run_id:null,
  kind:['CONNECT','CHANGE','RUN','RERUN'].includes(row.kind)?row.kind:null,created_utc_ms:integer(row.created)?row.created:null};
 try{
  check(validJobId(row.id)&&(row.parent===null||validJobId(row.parent))&&base.kind&&integer(row.created));
  check((row.kind==='RERUN')===(row.parent!==null));
  if(row.parent!==null){
   check(row.kind==='RERUN'&&db.prepare('SELECT 1 FROM runs WHERE id=? AND repo=?').get(row.parent,row.repo));
   base.parent_run_id=row.parent;
  }
  const plan=planOf(row.plan),rows=db.prepare(taskSql+' WHERE run=? ORDER BY rowid LIMIT 33').all(row.id);
  check(rows.length===plan.jobs.length&&rows.every(t=>plan.jobs.some(j=>j.id===t.name))&&new Set(rows.map(t=>t.name)).size===rows.length);
  const tasks=plan.jobs.map(j=>taskOf(rows.find(t=>t.name===j.id),j,plan.sha,details));
  return {...base,revision:plan.sha,source_digest:plan.digest,workflow:plan.workflow,state:runState(tasks),tasks,live:'NOT_RUN'};
 }catch{return {...base,state:'UNVERIFIED',reason:'VM_CI_RUN_UNVERIFIED',tasks:[],live:'NOT_RUN'};}
}
function healthOf(db){
 if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='health'").get())return {state:'ABSENT'};
 try{
  const row=db.prepare('SELECT '+[numeric('started'),numeric('seen'),bounded('stage',32)].join(',')+' FROM health WHERE singleton=1').get();
  check(row&&integer(row.started)&&integer(row.seen)&&row.seen>=row.started&&HEALTH_STAGES.has(row.stage));
  // Fresh timestamps do not establish process identity or successful tests.
  return {state:'OBSERVED',started_utc_ms:row.started,seen_utc_ms:row.seen,stage:row.stage,attestation:'LOCAL_METADATA_ONLY'};
 }catch{return {state:'UNVERIFIED'};}
}

export function createVmCiReader({dbPath,...options}={}){
 const binding=bindingOf(options);
 check(typeof dbPath==='string'&&isAbsolute(dbPath)&&dbPath.length<=4096&&!dbPath.includes('\0'),'VM_CI_BINDING_INVALID');
 const path=resolve(dbPath);
 function snapshot(callback){
  let db,transaction=false;
  try{
   const before=dbIdentity(path);
   db=new DatabaseSync(path,{readOnly:true,timeout:100,allowExtension:false});
   db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; BEGIN');transaction=true;
   const state=readVmCiSourceState(db,binding);
   const value=callback(db,state);
   check(sameFileIdentity(before,dbIdentity(path)),'VM_CI_PATH_UNVERIFIED');
   db.exec('COMMIT');transaction=false;return value;
  }catch(e){return unavailable(e);}
  finally{if(transaction)try{db.exec('ROLLBACK');}catch{}try{db?.close();}catch{}}
 }
 return {
  sourceState:()=>snapshot((db,state)=>state),
  status:()=>snapshot((db,state)=>{
   const row=registration(db,binding),control=db.prepare('SELECT paused FROM control WHERE id=1').get();
   check([0,1].includes(control?.paused),'VM_CI_RECORD_INVALID');
   const history=db.prepare(runSql+' WHERE repo=? ORDER BY rowid DESC LIMIT 51').all(binding.registrationId);
   // Active tasks are deliberately independent of the recent-history window.
   const activeRows=db.prepare(`SELECT CASE WHEN length(CAST(t.run AS BLOB))<=36 THEN t.run END AS run,
    CASE WHEN length(CAST(t.name AS BLOB))<=63 THEN t.name END AS name FROM tasks t JOIN runs r ON r.id=t.run
    WHERE r.repo=? AND (t.state IS NULL OR t.state NOT IN ('PASS','FAIL','CANCELLED','BLOCKED','NOT_RUN'))
    ORDER BY t.rowid LIMIT ${ACTIVE_LIMIT+1}`).all(binding.registrationId);
   const cache=new Map(),activeTasks=[];
   for(const active of activeRows.slice(0,ACTIVE_LIMIT)){
    if(!cache.has(active.run)){
     const run=db.prepare(runSql+' WHERE id=? AND repo=?').get(active.run,binding.registrationId);
     cache.set(active.run,run&&runOf(db,run,false));
    }
    const run=cache.get(active.run),task=run?.tasks.find(t=>t.name===active.name);
    activeTasks.push(task?{run_id:run.run_id,revision:run.revision,...task}:
     {run_id:validJobId(active.run)?active.run:null,state:'UNVERIFIED',reason:'VM_CI_RUN_UNVERIFIED'});
   }
   const attempts=history.slice(0,HISTORY_LIMIT).map(r=>cache.get(r.id)??runOf(db,r,false));
   return {status:'OK',schemaVersion:1,backend:'vm-ci',project:'pob',
    registration:{registration_id:binding.registrationId,ref:binding.ref,observed_revision:row.head,enabled:state.enabled,issue:reason(row.issue)},
    paused:control.paused===1,health:healthOf(db),active:activeTasks.find(t=>t.state!=='QUEUED')??null,
    active_tasks:activeTasks,active_tasks_truncated:activeRows.length>ACTIVE_LIMIT,
    queued:state.queuedCount,pending_count:state.pendingCount,recovery_or_busy:state.active,
    attempts,history_limit:HISTORY_LIMIT,history_truncated:history.length>HISTORY_LIMIT,
    attestation:'LOCAL_CONTROLLER_RECORDS',live:'NOT_RUN'};
  }),
  result(runId){
   if(!validJobId(runId))return {status:'REFUSED',reason:'REQUEST_SCHEMA'};
   return snapshot(db=>{
    const row=db.prepare(runSql+' WHERE id=? AND repo=?').get(runId,binding.registrationId);
    return row?{status:'OK',backend:'vm-ci',project:'pob',run:runOf(db,row,true),attestation:'LOCAL_CONTROLLER_RECORDS',live:'NOT_RUN'}:
     {status:'NOT_FOUND',backend:'vm-ci',project:'pob'};
   });
  }
 };
}
