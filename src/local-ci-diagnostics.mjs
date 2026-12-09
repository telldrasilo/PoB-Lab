// SPDX-License-Identifier: GPL-3.0-only
// Optional observations from the fixed CI account. These are neither a job
// receipt nor proof that a process scope stopped, and never reconcile the queue.
import {validRevision} from './local-ci.mjs';
import {PUBLIC_CAMPAIGN_RECIPE} from './public-ci-receipt.mjs';
import {PUBLIC_ENDGAME_RECIPE} from './public-endgame-ci-receipt.mjs';

const MAX_BYTES=32768;
const LOG_MAX_BYTES=64*1024*1024;
const linuxRecipes=new Set(['linux-offline','linux-poe2-engine',PUBLIC_CAMPAIGN_RECIPE,PUBLIC_ENDGAME_RECIPE]);
const logStates=new Set(['OBSERVED','MISSING','CHANGED','TOO_LARGE','UNAVAILABLE']);
const signalCodes=new Set(['DISK_QUOTA_EXCEEDED','NO_SPACE_LEFT','CI_LOG_LIMIT']);
const processKinds=new Set(['NODE','BWRAP','TIMEOUT','SYSTEMD','SD_PAM','SSHD','SHELL','PYTHON','PS','OTHER']);
const unavailableReasons=new Set([
  'CI_DIAGNOSTICS_DISABLED','CI_DIAGNOSTICS_INVALID','CI_DIAGNOSTICS_TRANSPORT_UNAVAILABLE',
  'CI_ADDRESS_INVALID','CI_VM_NOT_RUNNING','CI_VM_TIMEOUT','CI_SSH_TIMEOUT',
  'CI_VM_ID_REQUIRED','CI_VM_IDENTITY_CHANGED','CI_VM_STATE_REVIEW',
  'CI_VM_ADDRESS_AMBIGUOUS','CI_VM_ADDRESS_UNAVAILABLE','CI_VM_MODULE_UNAVAILABLE',
  'CI_VM_ACCESS_DENIED','CI_VM_RESOLVER_FAILED','CI_SSH_HOST_KEY_FAILED',
  'CI_SSH_AUTH_FAILED','CI_SSH_CONNECTION_FAILED'
]);
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const exact=(v,keys)=>object(v)&&Object.keys(v).sort().join(',')===keys.split(',').sort().join(',');
const uint=(n,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
const bool=v=>typeof v==='boolean';
const text=(v,max)=>typeof v==='string'&&Buffer.byteLength(v,'utf8')<=max&&
  Buffer.from(v,'utf8').toString('utf8')===v&&!/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/u.test(v);
const digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const fail=()=>{throw Error('CI_DIAGNOSTICS_INVALID');};

function validIdentity(v){
  if(!exact(v,'source,revision,recipe'))return false;
  if(v.source==='NONE')return v.revision===null&&v.recipe===null;
  if(!validRevision(v.revision))return false;
  if(v.source==='RUNNER_HEADER')return linuxRecipes.has(v.recipe);
  return v.source==='PUBLIC_MARKER'&&v.recipe===null;
}
function validUnit(v){
  if(v===null)return true;
  return exact(v,'tests,pass,fail,cancelled,skipped,todo,durationMs')&&
    ['tests','pass','fail','cancelled','skipped','todo'].every(k=>uint(v[k],1000000))&&
    v.tests===v.pass+v.fail+v.cancelled+v.skipped+v.todo&&
    typeof v.durationMs==='number'&&Number.isFinite(v.durationMs)&&v.durationMs>=0&&v.durationMs<=86400000;
}
function validLog(v){
  if(!exact(v,'state,bytes,sha256,truncated,identity,unit,failures,signals,tail')||
    !logStates.has(v.state)||(v.bytes!==null&&!uint(v.bytes))||!bool(v.truncated)||
    !validIdentity(v.identity)||!validUnit(v.unit)||!Array.isArray(v.failures)||v.failures.length>8||
    !Array.isArray(v.signals)||v.signals.length>3||new Set(v.signals).size!==v.signals.length||
    !v.signals.every(x=>signalCodes.has(x))||!text(v.tail,8192))return false;
  if(!v.failures.every(f=>exact(f,'index,title,code,details')&&uint(f.index,1000000)&&f.index>0&&text(f.title,512)&&
    (f.code===null||typeof f.code==='string'&&/^[A-Z0-9_]{1,80}$/.test(f.code))&&text(f.details,1024)))return false;
  if(v.state==='OBSERVED')return uint(v.bytes,LOG_MAX_BYTES)&&digest(v.sha256);
  // Changed or unavailable log content must not carry stale derived evidence.
  return v.sha256===null&&v.identity.source==='NONE'&&v.unit===null&&
    v.failures.length===0&&v.signals.length===0&&v.tail===''&&
    (!['TOO_LARGE','CHANGED'].includes(v.state)||v.truncated);
}
function validProcesses(v){
  if(!exact(v,'complete,truncated,readFailures,rows')||!bool(v.complete)||!bool(v.truncated)||
    !uint(v.readFailures,32768)||!Array.isArray(v.rows)||v.rows.length>32||
    v.complete&&(v.truncated||v.readFailures!==0))return false;
  const seen=new Set();
  return v.rows.every(r=>{
    if(!exact(r,'pid,ppid,pgid,sid,state,startTicks,nspid,kind')||!uint(r.pid,2147483647)||r.pid===0||
      !['ppid','pgid','sid'].every(k=>uint(r[k],2147483647))||typeof r.state!=='string'||r.state.length!==1||
      !'RSDZTtXxKWPI'.includes(r.state)||typeof r.startTicks!=='string'||!/^\d{1,24}$/.test(r.startTicks)||
      !Array.isArray(r.nspid)||r.nspid.length>16||!r.nspid.every(x=>uint(x,2147483647)&&x>0)||
      !processKinds.has(r.kind)||seen.has(r.pid))return false;
    seen.add(r.pid);return true;
  });
}
function validStorage(v){
  const volume=x=>x===null||exact(x,'totalBytes,availableBytes,freeInodes')&&
    ['totalBytes','availableBytes','freeInodes'].every(k=>uint(x[k]))&&x.availableBytes<=x.totalBytes;
  return exact(v,'tmp,state,quota')&&v.quota==='NOT_MEASURED'&&volume(v.tmp)&&volume(v.state);
}

export function parseCiDiagnostics(stdout){
  if(typeof stdout!=='string'||Buffer.byteLength(stdout,'utf8')>MAX_BYTES)fail();
  let v;try{v=JSON.parse(stdout);}catch{fail();}
  if(!exact(v,'schema,status,reason,scope,jobCorrelation,attestation,observedUtcMs,log,processes,storage')||
    v.schema!=='POB_CI_DIAGNOSTICS_V1'||v.scope!=='CURRENT_GUEST_SNAPSHOT'||
    v.jobCorrelation!=='NOT_ATTESTED'||v.attestation!=='DIAGNOSTIC_ONLY'||!uint(v.observedUtcMs))fail();
  if(v.status==='UNAVAILABLE'){
    if(v.reason!=='CI_DIAGNOSTICS_UNAVAILABLE'||v.log!==null||v.processes!==null||v.storage!==null)fail();
  }else if(v.status!=='OK'||v.reason!==null||!validLog(v.log)||!validProcesses(v.processes)||!validStorage(v.storage))fail();
  return v;
}

function unavailable(reason){
  // A host refusal has no observed guest time. Do not fabricate one.
  return {status:'UNAVAILABLE',reason,scope:'CURRENT_GUEST_SNAPSHOT',jobCorrelation:'NOT_ATTESTED',attestation:'DIAGNOSTIC_ONLY'};
}
export async function withCiDiagnostics(result,{readDiagnostics,isCurrent}={}){
  if(typeof readDiagnostics!=='function'||result?.status!=='OK'||!['FAIL','UNVERIFIED'].includes(result?.job?.state)||
    !linuxRecipes.has(result?.job?.recipe))return result;
  const current=()=>{
    try{return !result.superseded_by&&typeof isCurrent==='function'&&isCurrent()===true;}
    catch{return false;}
  };
  if(!current())return {...result,diagnostics:unavailable('NOT_LATEST_ATTEMPT')};
  let diagnostics;
  try{diagnostics=parseCiDiagnostics(await readDiagnostics());}
  catch(error){diagnostics=unavailable(unavailableReasons.has(error?.message)?error.message:'CI_DIAGNOSTICS_UNAVAILABLE');}
  // A concurrent submission or retry can supersede even a successful read.
  // The optional observation never edits job state, evidence, or retry policy.
  if(!current())diagnostics=unavailable('NOT_LATEST_ATTEMPT');
  return {...result,diagnostics};
}
