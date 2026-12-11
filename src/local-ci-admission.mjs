// SPDX-License-Identifier: GPL-3.0-only
// Local-only lifecycle interlock, adapted from the accepted LF launcher
// pattern. No new MCP method, DB migration, process selection or execution.
import {randomUUID} from 'node:crypto';
import {lstatSync,realpathSync,openSync,fstatSync,readSync,closeSync,unlinkSync,writeFileSync} from 'node:fs';
import {join,resolve,dirname,isAbsolute} from 'node:path';

const MARKER='managed-lifecycle.enabled';
const MARKER_BYTES='pob-managed-v1\n';
const EPOCH='ci-admission.epoch';
const PRODUCT_EPOCH='mcp-admission.epoch';
const validEpoch=x=>typeof x==='string'&&x.length===36&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const fail=()=>{throw Error('CI_LIFECYCLE_STATE_REVIEW');};
function ordinary(path,dir){
 const s=lstatSync(path);
 if(s.isSymbolicLink()||(dir?!s.isDirectory():!s.isFile()))fail();
 const a=resolve(path),b=resolve(realpathSync.native(path));
 if(process.platform==='win32'?a.toLowerCase()!==b.toLowerCase():a!==b)fail();
 return s;
}
function assertRoot(root){
 if(typeof root!=='string'||!isAbsolute(root))fail();
 for(let p=resolve(root);;){ordinary(p,true);const up=dirname(p);if(up===p)break;p=up;}
}
function readFixed(root,name,length){
 const path=join(root,name);
 let before;
 try{before=ordinary(path,false);}catch(e){if(e.code==='ENOENT')return null;throw e;}
 if(before.size!==length||before.nlink!==1)fail();
 let fd;
 try{
  fd=openSync(path,'r');
  const current=fstatSync(fd);
  if(!current.isFile()||current.size!==length||current.nlink!==1||current.dev!==before.dev||current.ino!==before.ino)fail();
  const b=Buffer.alloc(length+1);let n=0;
  while(n<b.length){const got=readSync(fd,b,n,b.length-n,n);if(!got)break;n+=got;}
  if(n!==length)fail();
  return b.subarray(0,n).toString('latin1');
 }finally{if(fd!==undefined)closeSync(fd);}
}
function enrolled(root){
 assertRoot(root);
 const v=readFixed(root,MARKER,MARKER_BYTES.length);
 if(v===null)return false;
 if(v!==MARKER_BYTES)fail();
 return true;
}
function readEpoch(root,name=EPOCH){
 const v=readFixed(root,name,37);
 if(v===null)return null;
 if(!v.endsWith('\n')||!validEpoch(v.slice(0,-1)))fail();
 return v.slice(0,-1);
}
// Legacy behaviour is retained only for a worker born without enrollment,
// and only while neither marker nor epoch exists. A managed worker cannot
// switch back to legacy when a file is removed. Capture the launch epoch.
export function bindLifecycleAdmission(root,epoch){
 let legacy=false;
 try{legacy=epoch===undefined&&!enrolled(root)&&readEpoch(root)===null;}catch{}
 return ()=>{
  try{
   const managed=enrolled(root),current=readEpoch(root);
   if(legacy&&(managed||current!==null))legacy=false;
   return legacy?!managed&&current===null:managed&&validEpoch(epoch)&&current===epoch;
  }catch{legacy=false;return false;}
 };
}
// Read-only bootstrap check, not a reservation. The installer must first
// stop all legacy workers and hold the lifecycle lock during enrollment.
export function assertLifecycleQueueIdle(db){
 const columns=db.prepare('PRAGMA table_info(pob_ci_jobs)').all().map(c=>c.name);
 if(columns.join(',')!=='id,recipe,revision,state,submitted,claimed,finished,reason,evidence')fail();
 if(db.prepare("SELECT count(*) n FROM pob_ci_jobs WHERE state IN ('QUEUED','CLAIMED','UNVERIFIED')").get().n!==0)
  throw Error('CI_BUSY_OR_RECOVERY');
}
// Only the local launcher, holding its exclusive lifecycle lock, may call.
// The queue uses BEGIN IMMEDIATE for submit and claim, so the idle check
// and closing the epoch cannot race with a new accepted CI job.
export function changeLifecycleAdmission(db,root,action){
 if(!['open','close'].includes(action)||!enrolled(root))fail();
 db.exec('PRAGMA busy_timeout=2000; BEGIN IMMEDIATE');
 try{
  assertLifecycleQueueIdle(db);
  const epoch=readEpoch(root),path=join(root,EPOCH);
  if(action==='open'&&epoch!==null)throw Error('CI_ADMISSION_ALREADY_OPEN');
  if(action==='close'&&epoch!==null)unlinkSync(path);
  let next=null;
  if(action==='open'){
   next=randomUUID();
   writeFileSync(path,next+'\n',{flag:'wx',mode:0o600});
   if(readEpoch(root)!==next)fail();
  }
  // Filesystem and SQLite do not share an atomic commit. An interrupted
  // close stays closed; an unhanded fresh epoch authorizes no old worker.
  db.exec('COMMIT');
  return next??'POB_CI_ADMISSION_CLOSED';
 }catch(e){try{db.exec('ROLLBACK');}catch{}throw e;}
}

// Product lifecycle uses the existing local marker and its own generation.
// The launcher serializes lifecycle operations. CI is not consulted.
export function bindProductAdmission(root,epoch){
 return ()=>{
  try{return validEpoch(epoch)&&enrolled(root)&&readEpoch(root,PRODUCT_EPOCH)===epoch;}
  catch{return false;}
 };
}
export function changeProductAdmission(root,action){
 if(!['check','open','close'].includes(action))fail();
 const managed=enrolled(root),current=readEpoch(root,PRODUCT_EPOCH);
 if(action==='check'){
  if(!managed&&current!==null)fail();
  return 'POB_MCP_LIFECYCLE_READY';
 }
 if(!managed)fail();
 const path=join(root,PRODUCT_EPOCH);
 if(action==='close'){
  if(current!==null)unlinkSync(path);
  return 'POB_MCP_ADMISSION_CLOSED';
 }
 if(current!==null)throw Error('MCP_ADMISSION_ALREADY_OPEN');
 const next=randomUUID();
 writeFileSync(path,next+'\n',{flag:'wx',mode:0o600});
 if(readEpoch(root,PRODUCT_EPOCH)!==next)fail();
 return next;
}
