// SPDX-License-Identifier: GPL-3.0-only
// Read-only fixed managed-launcher metadata. Not a deployment attestation,
// eligibility decision, arbitrary file reader or new execution capability.
import {lstatSync,realpathSync,openSync,fstatSync,readSync,closeSync} from 'node:fs';
import {join,resolve,dirname,isAbsolute} from 'node:path';
import {TextDecoder} from 'node:util';
import {protectedReadFlags,sameFileSnapshot} from './file-identity.mjs';
import {validRevision} from './local-ci.mjs';
const unknown=()=>({state:'UNVERIFIED'});
const exact=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const one=(v,values)=>values.includes(v);
const epochPattern=/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const fail=()=>{throw Error('MANAGED_STATUS_UNVERIFIED');};
function ordinary(p,dir){
 const s=lstatSync(p,{bigint:true});
 if(s.isSymbolicLink()||(dir?!s.isDirectory():!s.isFile()))fail();
 const a=resolve(p),b=resolve(realpathSync.native(p));
 if(process.platform==='win32'?a.toLowerCase()!==b.toLowerCase():a!==b)fail();
 return s;
}
function readSmall(root,name,max){
 if(typeof root!=='string'||!isAbsolute(root))fail();
 for(let p=resolve(root);;){ordinary(p,true);const up=dirname(p);if(up===p)break;p=up;}
 const p=join(root,name);
 let before;
 try{before=ordinary(p,false);}catch(e){if(e.code==='ENOENT')return null;throw e;}
 if(before.nlink!==1n||before.size<1n||before.size>BigInt(max))fail();
 let fd;
 try{
  fd=openSync(p,protectedReadFlags());
  const start=fstatSync(fd,{bigint:true});
  if(!start.isFile()||start.nlink!==1n||!sameFileSnapshot(before,start))fail();
  const bytes=Buffer.alloc(Number(start.size)+1);let n=0;
  while(n<bytes.length){const got=readSync(fd,bytes,n,bytes.length-n,n);if(!got)break;n+=got;}
  if(n!==Number(start.size)||!sameFileSnapshot(start,fstatSync(fd,{bigint:true}))||
     !sameFileSnapshot(start,ordinary(p,false)))fail();
  return new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,n));
 }finally{if(fd!==undefined)closeSync(fd);}
}
function observe(fn){try{return fn();}catch{return unknown();}}
function checkout(repo){
 const head=readSmall(join(repo,'.git'),'HEAD',128);
 const revision=head?.trim();
 return validRevision(revision)?{state:'OBSERVED_DETACHED_HEAD',revision}:unknown();
}
function worker(root,epoch,pid){
 const raw=readSmall(root,'managed-worker.json',8192);
 if(raw===null)return {state:'ABSENT'};
 const w=JSON.parse(raw);
 const keys=['version','pid','ticks','epoch','revision','phase','listenerPid','listenerTicks'];
 // New controllers retain a private requested profile for bounded drain and
 // rollback. Legacy absent means PoE1; do not add this field to public output.
 if(w&&typeof w==='object'&&Object.hasOwn(w,'poe2Imports')){
  if(typeof w.poe2Imports!=='boolean')fail();
  keys.push('poe2Imports');
 }
 if(!exact(w,keys)||
    w.version!==1||w.epoch!==epoch||!validRevision(w.revision)||
    !Number.isSafeInteger(w.pid)||w.pid<1||
    !/^[0-9]{1,20}$/.test(w.ticks)||!one(w.phase,['STARTING','LOCAL_READY','LOCAL_ONLY','TRANSPORT_STARTED'])||
    !Number.isSafeInteger(w.listenerPid)||w.listenerPid<0||!/^[0-9]{1,20}$/.test(w.listenerTicks))fail();
 if(w.phase==='STARTING')return {state:'STARTING'};
 if(w.listenerPid!==pid)fail();
 return {state:'OBSERVED_MATCHING_RECORD',revision:w.revision,phase:w.phase};
}
function update(root){
 const raw=readSmall(root,'last-update.json',8192);
 if(raw===null)return {state:'ABSENT'};
 const u=JSON.parse(raw);
 if(!exact(u,['version','attempt_id','previous_sha','target_sha','actual_sha','started_at','finished_at','stage','status','rollback','readiness','reason','tests','protected_unchanged'])||
    u.version!==1||!(/^[a-f0-9]{32}$/).test(u.attempt_id)||
    !validRevision(u.previous_sha)||!validRevision(u.target_sha)||(u.actual_sha!==null&&!validRevision(u.actual_sha))||
    !one(u.stage,['PREFLIGHT','STOP','CHECKOUT','TESTS','START','COMPLETE'])||
    !one(u.status,['IN_PROGRESS','OFFLINE_PASS','FAILED','DEFERRED','RECOVERY_REQUIRED'])||
    !one(u.rollback,['NOT_RUN','NOT_NEEDED','RESTORED','FAILED'])||
    !one(u.readiness,['NOT_RUN','STOPPED','LOCAL_READY','TRANSPORT_STARTED'])||
    !one(u.protected_unchanged,['NOT_RUN','PASS','FAIL'])||
    (u.status==='IN_PROGRESS')!==(u.finished_at===null))fail();
 if(u.status==='OFFLINE_PASS'&&(u.actual_sha!==u.target_sha||u.stage!=='COMPLETE'||u.rollback!=='NOT_NEEDED'||u.protected_unchanged!=='PASS'))fail();
 let tests=null;
 if(u.tests!==null){
  const names=['tests','pass','fail','cancelled','skipped','todo'];
  if(!exact(u.tests,names)||!names.every(k=>Number.isSafeInteger(u.tests[k])&&u.tests[k]>=0&&u.tests[k]<=1000000))fail();
  tests=Object.fromEntries(names.map(k=>[k,u.tests[k]]));
 }
 if(u.status==='OFFLINE_PASS'&&(!tests||tests.tests<=0||tests.pass<=0||tests.fail||tests.cancelled||tests.todo||tests.tests!==tests.pass+tests.skipped))fail();
 // Do not forward arbitrary reason text, dates, PIDs, epoch or extra fields.
 return {state:'OBSERVED_RECEIPT',status:u.status,stage:u.stage,previous_revision:u.previous_sha,
  target_revision:u.target_sha,actual_revision:u.actual_sha,rollback:u.rollback,
  readiness:u.readiness,protected_unchanged:u.protected_unchanged,tests};
}
export function createManagedStatus({repo,stateRoot,epoch,pid=process.pid}){
 if(typeof epoch!=='string'||!epochPattern.test(epoch)||!Number.isSafeInteger(pid)||pid<1)fail();
 const startup=observe(()=>checkout(repo));
 return ()=>{
  const current=observe(()=>checkout(repo));
  const w=observe(()=>worker(stateRoot,epoch,pid));
  const last=observe(()=>update(stateRoot));
  const revisions=[startup.revision,current.revision,w.revision];
  return {schemaVersion:1, startup_checkout:startup,current_checkout:current,worker_record:w,last_update:last,
   revision_consistency:revisions.every(validRevision)?(new Set(revisions).size===1?'MATCH':'MISMATCH'):'UNVERIFIED',
   attestation:'LOCAL_METADATA_ONLY',live:'NOT_VERIFIED'};
 };
}
