// SPDX-License-Identifier: GPL-3.0-only
// Local snapshot supervisor candidate. Trusted operator supplies the accepted
// artifact digest and externally contained executor. Neither is caller input.
// Direct child close is NOT proof of descendant/production OS containment.
import {createHash} from 'node:crypto';
import {constants} from 'node:fs';
import {lstat,realpath,readdir,open,cp,mkdtemp,rm,mkdir,unlink,rmdir,chmod} from 'node:fs/promises';
import {join,resolve,relative,isAbsolute,sep} from 'node:path';
import {protectedReadFlags,sameFileSnapshot,sameFileIdentity} from '../../src/file-identity.mjs';
import {decodeRpcBody} from '../../src/guards.mjs';
import {decodeNativeDeclarations} from './native-declarations.mjs';
import {decodeWorkerRequest,MAX_WORKER_REPLY} from './readonly-worker.mjs';
import {decodeBuildLabTrial,parseBuildLabWorkerReply} from './build-lab-service.mjs';
import {decodeExperimentTrial} from './build-experiment-contract.mjs';
import {parseExperimentReply} from './build-experiment-result.mjs';
import {decodeMigrationTrial,checkMigrationReply} from './migration-1_0-wire.mjs';
const LIMIT=768*1024*1024, FILE_LIMIT=64*1024*1024, ENTRIES=8192;
const sha=x=>createHash('sha256').update(x).digest('hex');
const fail=()=>{throw Error('POB2_SNAPSHOT_INVALID');};
const uncertain=(supervisorStage='ADMISSION',supervisorCause='COMPLETION_UNKNOWN')=>
 Object.assign(Error('INSPECT_CLOSE_UNCONFIRMED'),{supervisorStage,supervisorCause});
const digestPattern=/^[a-f0-9]{64}$/;
const required=['inspect/src/Launch.lua','jit/src/luajit','modules/lua-utf8.so'];
const projectRequired=['package.json','research/poe2/linux-readonly-worker.mjs',
 'research/poe2/managed-inspect.mjs','research/poe2/inspect-once.lua',
 'scripts/lua/headless-compat.lua','src/file-identity.mjs'];
const projectExcluded=new Set(['.git','vendor','workspace','builds','.env']);
const sandboxCauses=new Set(['SANDBOX_SPAWN_FAILED','SANDBOX_TIMEOUT','SANDBOX_OUTPUT_LIMIT',
 'SANDBOX_STATUS_LIMIT','SANDBOX_STREAM_FAILED','SANDBOX_CLOSE_UNCONFIRMED',
 'SANDBOX_PROCESS_FAILED','SANDBOX_PROCESS_SIGNALLED','SANDBOX_SCOPE_UNCONFIRMED']);
const safeName=n=>typeof n==='string'&&n.length>0&&n.length<=255&&n!=='.'&&n!=='..'&&!/[\\/\x00-\x1f\x7f]/.test(n);
const isInside=(root,p)=>{const rel=relative(root,p);return !rel||(!isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+sep));};
async function directory(p){
 const s=await lstat(p);
 if(!s.isDirectory()||s.isSymbolicLink())fail();
}
async function canonicalDir(p){
 if(typeof p!=='string'||!isAbsolute(p))fail();
 await directory(p);
 if(await realpath(p)!==resolve(p))fail();
 return resolve(p);
}
async function fileRecord(p,max=FILE_LIMIT){
 const before=await lstat(p,{bigint:true});
 if(!before.isFile()||before.isSymbolicLink()||before.nlink!==1n||before.size>BigInt(max))fail();
 const f=await open(p,protectedReadFlags());
 try{
  const first=await f.stat({bigint:true});
  if(!first.isFile()||first.nlink!==1n||!sameFileSnapshot(before,first))fail();
  const hash=createHash('sha256'),buf=Buffer.allocUnsafe(128*1024);let size=0;
  while(size<=max){
   const {bytesRead}=await f.read(buf,0,Math.min(buf.length,max-size+1),null);
   if(!bytesRead)break;
   size+=bytesRead;
   if(size>max)fail();
   hash.update(buf.subarray(0,bytesRead));
  }
  const end=await f.stat({bigint:true}),named=await lstat(p,{bigint:true});
  if(BigInt(size)!==first.size||!sameFileSnapshot(first,end)||!sameFileSnapshot(end,named)||named.nlink!==1n)fail();
  return {size,sha256:hash.digest('hex'),executable:Number(first.mode&0o111n)};
 }finally{await f.close();}
}
// Inventory only an already accepted, ordinary immutable artifact. The
// digest must be enrolled by an independent trusted controller, not supplied
// by a candidate manifest or by the worker response.
export async function inspectPreparedArtifact(root,{profile='runtime'}={}){
 if(!['runtime','project'].includes(profile))fail();
 const project=profile==='project',limit=project?64*1024*1024:LIMIT,entryLimit=project?4096:ENTRIES;
 root=await canonicalDir(root);
 const entries=[];let total=0;
 async function walk(dir,prefix,depth){
  if(depth>32)fail();
  for(const name of (await readdir(dir)).sort()){
   if(!safeName(name)||entries.length>=entryLimit||
    (project&&!prefix&&(projectExcluded.has(name)||name.startsWith('.env.'))))fail();
   const key=prefix?prefix+'/'+name:name;
   if(Buffer.byteLength(key)>512)fail();
   const p=join(dir,name),s=await lstat(p);
   if(s.isDirectory()&&!s.isSymbolicLink()){
    entries.push({path:key,kind:'dir'});await walk(p,key,depth+1);
   }else{
    const data=await fileRecord(p);
    total+=data.size;if(total>limit)fail();
    entries.push({path:key,kind:'file',...data});
   }
  }
 }
 await walk(root,'',0);
 if((project?projectRequired:required).some(p=>!entries.some(e=>e.path===p&&e.kind==='file'&&e.size>0)))fail();
 return {entries,digest:sha(JSON.stringify(entries)),bytes:total};
}
// Linux production request admission is outside every sandbox mount. A
// persisted active directory is never replayed or cleared by a new process.
// It needs an independent stopped-scope/recovery decision, not an age or PID
// guess. The optional state is for the composed Linux runtime; old fixed
// qualification callers without it remain explicitly non-production.
async function privateState(root){
 if(process.platform!=='linux'||typeof process.getuid!=='function')fail();
 root=await canonicalDir(root);
 const stat=await lstat(root);
 if(stat.uid!==process.getuid()||(stat.mode&0o077)!==0)fail();
 return root;
}
async function syncDirectory(path){
 const f=await open(path,constants.O_RDONLY|constants.O_DIRECTORY|constants.O_NOFOLLOW);
 try{await f.sync();}finally{await f.close();}
}
async function acquireRequest(state,digest){
 const active=join(state,'active');
 try{await mkdir(active,{mode:0o700});}
 catch{throw uncertain('ADMISSION','PENDING_OR_UNAVAILABLE');}
 const marker=join(active,'pending.json');
 const bytes=Buffer.from(JSON.stringify({version:1,status:'PENDING',artifactDigest:digest})+'\n');
 // On write/fsync failure retain the directory: the next process must not
 // silently proceed after an incomplete durable admission transaction.
 try{
  const f=await open(marker,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
  try{await f.writeFile(bytes);await f.sync();}finally{await f.close();}
  await syncDirectory(active);await syncDirectory(state);
 }catch{throw uncertain('ADMISSION','STATE_WRITE_FAILED');}
 const identity=await lstat(active,{bigint:true});
 return async()=>{
  if(!sameFileIdentity(identity,await lstat(active,{bigint:true})))throw uncertain('CLEANUP','STATE_CHANGED');
  const observed=await fileRecord(marker,bytes.length);
  if(observed.size!==bytes.length||observed.sha256!==sha(bytes))throw uncertain('CLEANUP','STATE_CHANGED');
  await unlink(marker);
  // rmdir refuses untracked contents rather than deleting somebody else's
  // state. Scratch and confirmed process scope have already been removed.
  await rmdir(active);await syncDirectory(state);
 };
}
async function verifyTracked(root,manifest){
 await canonicalDir(root);
 for(const entry of manifest.entries){
  const p=join(root,...entry.path.split('/'));
  if(entry.kind==='dir'){await directory(p);continue;}
  const observed=await fileRecord(p);
  if(observed.size!==entry.size||observed.sha256!==entry.sha256||observed.executable!==entry.executable)fail();
 }
}
// execute(snapshot, request) is an internal trusted transport. It may return
// only after the enclosing process scope is confirmed stopped. If it throws,
// completion is treated as uncertain, not inferred from error text.
// Staging is an internal preparation operation, separate from the restricted
// calculation process. The default copies a local artifact. A trusted outer
// supervisor may supply an already prepared fresh copy via a local rename;
// the exact same staged digest and post-run checks are always mandatory.
const copySnapshot=async(artifact,work)=>{
 await cp(artifact,work,{recursive:true,force:false,errorOnExist:true,mode:constants.COPYFILE_FICLONE});
 // An independently installed, root-owned artifact can be readable as 0755.
 // Its new request copy is owned by this process and must have a private root;
 // the original and all inventoried content/executable bits stay unchanged.
 await chmod(work,0o700);
};
export const createReadonlySnapshotSupervisor=configuration=>createSnapshotSupervisor(configuration,'readonly');
export const createBuildLabSnapshotSupervisor=configuration=>createSnapshotSupervisor(configuration,'build-lab');
export const createExperimentSnapshotSupervisor=configuration=>createSnapshotSupervisor(configuration,'experiment');
export const createMigrationSnapshotSupervisor=configuration=>createSnapshotSupervisor(configuration,'migration');

async function createSnapshotSupervisor({artifactRoot,scratchRoot,stateRoot,expectedDigest,execute,stageSnapshot=copySnapshot}={},mode){
 const decode={readonly:decodeWorkerRequest,'build-lab':decodeBuildLabTrial,experiment:decodeExperimentTrial,migration:decodeMigrationTrial}[mode];
 if(typeof execute!=='function'||typeof stageSnapshot!=='function'||typeof expectedDigest!=='string'||!digestPattern.test(expectedDigest))fail();
 const artifact=await canonicalDir(artifactRoot),scratch=await canonicalDir(scratchRoot);
 if(isInside(artifact,scratch))fail();
 const state=stateRoot===undefined?null:await privateState(stateRoot);
 if(state&&[artifact,scratch].some(p=>isInside(p,state)||isInside(state,p)))fail();
 const manifest=await inspectPreparedArtifact(artifact);
 if(manifest.digest!==expectedDigest)fail();
 // Existing approved artifact must never contain caller data or an input.
 if(manifest.entries.some(e=>e.path==='inspect/src/pob2-inspect.xml'))fail();
 let busy=false,quarantined=false;
 return async bytes=>{
  if(quarantined||busy)throw uncertain();
  const request=decode(bytes);
  const inputBytes=mode==='readonly'?Buffer.from(decodeNativeDeclarations(request.input,request.format).xml,'utf8'):null;
  const requestBytes=Buffer.from(bytes);
  busy=true;let dir,release,started=false,phase='ADMISSION';
  try{
   if(state)release=await acquireRequest(state,expectedDigest);
   phase='PREPARE';
   dir=await mkdtemp(join(scratch,'pob2-call-'));
   const work=join(dir,'snapshot');
   await stageSnapshot(artifact,work);
   const staged=await inspectPreparedArtifact(work);
   if(staged.digest!==expectedDigest)fail();
   started=true;phase='EXECUTE';
   const reply=await execute(work,requestBytes);
   phase='REPLY';
   if(!Buffer.isBuffer(reply)||reply.length<1||reply.length>MAX_WORKER_REPLY)throw uncertain();
   let inspectSucceeded=false;
   if(mode!=='readonly'){
    try{
     const stdout=new TextDecoder('utf-8',{fatal:true}).decode(reply);
     if(mode==='migration')checkMigrationReply(stdout,request);
     else if(mode==='experiment')parseExperimentReply(stdout);
     else parseBuildLabWorkerReply(stdout,request.trial);
    }
    catch{throw uncertain();}
   }else{
    let envelope;
    try{envelope=decodeRpcBody(reply);}catch{throw uncertain();}
    if(envelope?.version!==1||envelope.game!=='poe2'||!['OK','ERROR'].includes(envelope.status)||
       envelope.error==='POB2_ENGINE_QUARANTINED')throw uncertain();
    inspectSucceeded=envelope.status==='OK';
   }
   phase='INVARIANCE';await verifyTracked(work,manifest);
   if(inspectSucceeded){
    phase='INPUT';
    const observed=await fileRecord(join(work,'inspect','src','pob2-inspect.xml'),inputBytes.length);
    if(observed.size!==inputBytes.length||observed.sha256!==sha(inputBytes))fail();
   }
   phase='CLEANUP';await rm(dir,{recursive:true,force:false});dir=undefined;
   if(release){await release();release=undefined;}
   return reply;
  }catch(e){
   // Never erase an uncertain process's workspace. Also disable further
   // requests after invariance failure; preserve a private diagnosis root.
   if(started){
    quarantined=true;
    const cause=['CODE_ADMISSION','CODE_BEFORE','CODE_AFTER'].includes(e?.codeStage)?e.codeStage:
     sandboxCauses.has(e?.diagnostic)?e.diagnostic:
     ['INSPECT_TIMEOUT','INSPECT_OUTPUT_LIMIT','INSPECT_CLOSE_UNCONFIRMED'].includes(e?.message)?e.message:
     {REPLY:'INVALID_REPLY',INVARIANCE:'SOURCE_CHANGED',INPUT:'INPUT_CHANGED',CLEANUP:'CLEANUP_FAILED'}[phase]??'EXECUTION_FAILED';
    const failure=uncertain(phase,cause);
    if(mode!=='readonly'&&/^(?:BUILD_LAB|INSPECT)_[A-Z0-9_]{1,42}$/.test(e?.workerDiagnostic??''))
     failure.workerDiagnostic=e.workerDiagnostic;
    throw failure;
   }
   try{
    if(dir)await rm(dir,{recursive:true,force:false});
    if(release)await release();
   }catch{quarantined=true;throw uncertain('CLEANUP','CLEANUP_FAILED');}
   throw e;
  }finally{busy=false;}
 };
}
