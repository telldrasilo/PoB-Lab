// SPDX-License-Identifier: GPL-3.0-only
// Local snapshot supervisor candidate. Trusted operator supplies the accepted
// artifact digest and externally contained executor. Neither is caller input.
// Direct child close is NOT proof of descendant/production OS containment.
import {createHash} from 'node:crypto';
import {constants} from 'node:fs';
import {lstat,realpath,readdir,open,cp,mkdtemp,rm} from 'node:fs/promises';
import {join,resolve,relative,isAbsolute,sep} from 'node:path';
import {protectedReadFlags,sameFileSnapshot} from '../../src/file-identity.mjs';
import {decodeRpcBody} from '../../src/guards.mjs';
import {decodeNativeDeclarations} from './native-declarations.mjs';
import {decodeWorkerRequest,MAX_WORKER_REPLY} from './readonly-worker.mjs';
const LIMIT=768*1024*1024, FILE_LIMIT=64*1024*1024, ENTRIES=8192;
const sha=x=>createHash('sha256').update(x).digest('hex');
const fail=()=>{throw Error('POB2_SNAPSHOT_INVALID');};
const uncertain=()=>Error('INSPECT_CLOSE_UNCONFIRMED');
const digestPattern=/^[a-f0-9]{64}$/;
const required=['inspect/src/Launch.lua','jit/src/luajit','modules/lua-utf8.so'];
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
export async function inspectPreparedArtifact(root){
 root=await canonicalDir(root);
 const entries=[];let total=0;
 async function walk(dir,prefix,depth){
  if(depth>32)fail();
  for(const name of (await readdir(dir)).sort()){
   if(!safeName(name)||entries.length>=ENTRIES)fail();
   const key=prefix?prefix+'/'+name:name;
   if(Buffer.byteLength(key)>512)fail();
   const p=join(dir,name),s=await lstat(p);
   if(s.isDirectory()&&!s.isSymbolicLink()){
    entries.push({path:key,kind:'dir'});await walk(p,key,depth+1);
   }else{
    const data=await fileRecord(p);
    total+=data.size;if(total>LIMIT)fail();
    entries.push({path:key,kind:'file',...data});
   }
  }
 }
 await walk(root,'',0);
 if(required.some(p=>!entries.some(e=>e.path===p&&e.kind==='file'&&e.size>0)))fail();
 return {entries,digest:sha(JSON.stringify(entries)),bytes:total};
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
const copySnapshot=(artifact,work)=>cp(artifact,work,{recursive:true,force:false,errorOnExist:true,mode:constants.COPYFILE_FICLONE});
export async function createReadonlySnapshotSupervisor({artifactRoot,scratchRoot,expectedDigest,execute,stageSnapshot=copySnapshot}={}){
 if(typeof execute!=='function'||typeof stageSnapshot!=='function'||typeof expectedDigest!=='string'||!digestPattern.test(expectedDigest))fail();
 const artifact=await canonicalDir(artifactRoot),scratch=await canonicalDir(scratchRoot);
 if(isInside(artifact,scratch))fail();
 const manifest=await inspectPreparedArtifact(artifact);
 if(manifest.digest!==expectedDigest)fail();
 // Existing approved artifact must never contain caller data or an input.
 if(manifest.entries.some(e=>e.path==='inspect/src/pob2-inspect.xml'))fail();
 let busy=false,quarantined=false;
 return async bytes=>{
  if(quarantined||busy)throw uncertain();
  const request=decodeWorkerRequest(bytes);
  const prepared=decodeNativeDeclarations(request.input,request.format);
  const inputBytes=Buffer.from(prepared.xml,'utf8');
  const requestBytes=Buffer.from(bytes);
  busy=true;let dir,started=false;
  try{
   dir=await mkdtemp(join(scratch,'pob2-call-'));
   const work=join(dir,'snapshot');
   await stageSnapshot(artifact,work);
   const staged=await inspectPreparedArtifact(work);
   if(staged.digest!==expectedDigest)fail();
   started=true;
   const reply=await execute(work,requestBytes);
   if(!Buffer.isBuffer(reply)||reply.length<1||reply.length>MAX_WORKER_REPLY)throw uncertain();
   let envelope;
   try{envelope=decodeRpcBody(reply);}catch{throw uncertain();}
   if(envelope?.version!==1||envelope.game!=='poe2'||!['OK','ERROR'].includes(envelope.status)||
      envelope.error==='POB2_ENGINE_QUARANTINED')throw uncertain();
   await verifyTracked(work,manifest);
   if(envelope.status==='OK'){
    const observed=await fileRecord(join(work,'inspect','src','pob2-inspect.xml'),inputBytes.length);
    if(observed.size!==inputBytes.length||observed.sha256!==sha(inputBytes))fail();
   }
   await rm(dir,{recursive:true,force:false});dir=undefined;
   return reply;
  }catch(e){
   // Never erase an uncertain process's workspace. Also disable further
   // requests after invariance failure; preserve a private diagnosis root.
   if(started){quarantined=true;throw uncertain();}
   if(dir)await rm(dir,{recursive:true,force:false});
   throw e;
  }finally{busy=false;}
 };
}
