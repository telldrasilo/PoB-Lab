// SPDX-License-Identifier: GPL-3.0-only
// Research Linux adapter, called only inside the existing trusted isolated CI
// namespace. A trusted supervisor prepares a fresh private source snapshot.
// Neither request nor XML can select executable, argv, environment, file path,
// runtime pins or another game. No production MCP registration.
import {createHash} from 'node:crypto';
import {constants} from 'node:fs';
import {lstat,open,readlink} from 'node:fs/promises';
import {isAbsolute,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {decodeNativeDeclarations,readNativeIdentityRecord,verifyNativeDeclarations} from './native-declarations.mjs';
import {readInspectionRecord,verifyInspectionIdentity} from './inspection-result.mjs';
import {readStructureRecord} from './structure-result.mjs';
import {runInspectionChild} from './inspect-process.mjs';
import {protectedReadFlags,sameFileSnapshot} from '../../src/file-identity.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const err=code=>Error(code);
const namespacePattern=/^net:\[\d+\]$/;
async function assertPrivateWork(work,parentNamespace,outerUid){
 // The existing trusted non-root runner provides its pre-namespace UID.
 // unshare -Urn may map that user to UID 0 INSIDE the new user namespace.
 // Do not mistake namespace-root for host-root, or trust this from an RPC.
 if(process.platform!=='linux'||typeof process.getuid!=='function'||
  !Number.isSafeInteger(outerUid)||outerUid<1||outerUid>4294967294||
  typeof work!=='string'||!isAbsolute(work)||!namespacePattern.test(parentNamespace))
  throw err('INSPECT_ISOLATION_REQUIRED');
 let current,dir,src;
 try{
  current=await readlink('/proc/self/ns/net');
  dir=await lstat(work);
  src=await lstat(join(work,'inspect','src'));
 }catch{throw err('INSPECT_ISOLATION_REQUIRED');}
 if(!namespacePattern.test(current)||current===parentNamespace||!dir.isDirectory()||
  (dir.mode&0o077)!==0||dir.uid!==process.getuid()||!src.isDirectory())
  throw err('INSPECT_ISOLATION_REQUIRED');
}
const regular=s=>s.isFile()&&s.nlink===1n&&(s.mode&0o077n)===0n;
async function stageInput(path,bytes){
 let f;
 try{
  f=await open(path,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
  await f.writeFile(bytes);
  const s=await f.stat({bigint:true});
  if(!regular(s)||s.size!==BigInt(bytes.length))throw err('INSPECT_SOURCE_UNSAFE');
  return s;
 }catch{throw err('INSPECT_SOURCE_UNSAFE');}
 finally{if(f)await f.close();}
}
async function verifyInput(path,before,bytes){
 let f;
 try{
  f=await open(path,protectedReadFlags());
  const start=await f.stat({bigint:true});
  if(!regular(start)||!sameFileSnapshot(before,start)||start.size!==BigInt(bytes.length))
   throw err('INSPECT_SOURCE_CHANGED');
  // Exact bounded read: do not read to EOF from a file that may grow.
  const read=Buffer.alloc(bytes.length+1);
  let n=0;
  while(n<read.length){
   const part=await f.read(read,n,read.length-n,n);
   if(part.bytesRead===0)break;
   n+=part.bytesRead;
  }
  const end=await f.stat({bigint:true});
  const named=await lstat(path,{bigint:true});
  if(n!==bytes.length||!read.subarray(0,n).equals(bytes)||!regular(named)||
   !sameFileSnapshot(start,end)||!sameFileSnapshot(start,named))
   throw err('INSPECT_SOURCE_CHANGED');
 }catch{throw err('INSPECT_SOURCE_CHANGED');}
 finally{if(f)await f.close();}
}
// One-shot per trusted prepared snapshot. Deliberately leaves the fixed input
// to the supervisor for final byte/source invariance and scratch disposal.
// An existing input (even the same bytes) refuses; never overwrite/reuse.
export async function inspectManaged(input,format,{work,parentNamespace,outerUid}){
 const prepared=decodeNativeDeclarations(input,format);
 const bytes=Buffer.from(prepared.xml,'utf8');
 await assertPrivateWork(work,parentNamespace,outerUid);
 const stage=join(work,'inspect'),cwd=join(stage,'src');
 const source=join(cwd,'pob2-inspect.xml');
 const before=await stageInput(source,bytes);
 const env={
  PATH:'/usr/bin:/bin',HOME:join(work,'home'),TMPDIR:join(work,'tmp'),LC_ALL:'C',CI:'true',
  LUA_PATH:[join(cwd,'?.lua'),join(cwd,'?','init.lua'),join(stage,'runtime','lua','?.lua'),
   join(stage,'runtime','lua','?','init.lua')].join(';'),
  LUA_CPATH:join(work,'modules','?.so'),LUA_INIT:'@'+join(root,'scripts','lua','headless-compat.lua')
 };
 let stdout;
 try{stdout=await runInspectionChild(join(work,'jit','src','luajit'),
  [join(root,'research','poe2','inspect-once.lua')],{cwd,env});}
 catch(e){
  // A confirmed child failure cannot produce a result. Do not touch an
  // uncertain live process's input; the outer fixed namespace owns cleanup.
  if(e.message!=='INSPECT_CLOSE_UNCONFIRMED')await verifyInput(source,before,bytes);
  throw e;
 }
 await verifyInput(source,before,bytes);
 const observation=verifyInspectionIdentity(prepared.expected,readInspectionRecord(stdout));
 const structure=readStructureRecord(stdout);
 const declaredActiveStructure=verifyNativeDeclarations(prepared.declarations,observation,structure,readNativeIdentityRecord(stdout));
 return {game:'poe2',sourceSha256:createHash('sha256').update(bytes).digest('hex'),
  observation,structure,declaredActiveStructure,structuralVerification:'PARTIAL',game1_0:'UNVERIFIED'};
}
