// SPDX-License-Identifier: GPL-3.0-only
// Private synthetic research only. No raw candidate/evidence in public results.
import {createHash} from 'node:crypto';
import {open,lstat} from 'node:fs/promises';
import {deflateSync} from 'node:zlib';
import {isDeepStrictEqual,TextDecoder} from 'node:util';
import {sameFileIdentity,sameFileSnapshot,protectedReadFlags} from '../../src/file-identity.mjs';
import {decodeNativeDeclarations} from './native-declarations.mjs';
import {assertPob2Identity} from './import-build.mjs';
export const MAX_CANDIDATE_BYTES=1024*1024;
export const MAX_EVIDENCE_BYTES=512*1024;
const invalid=()=>{throw Error('POB2_CANDIDATE_INVALID');};
const mismatch=()=>{throw Error('POB2_CANDIDATE_REIMPORT_MISMATCH');};
const digest=b=>createHash('sha256').update(b).digest('hex');
const validDigest=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
// Parent exclusively creates a regular empty private file before launching the
// trusted child. Child can only write the fixed file inside the disposable
// private snapshot. Require same inode, owner, link count, mode and bounded
// stable bytes; the trusted local filesystem boundary remains necessary.
export async function readCapturedFile(path,initial,max){
 if(!Number.isSafeInteger(max)||max<1||max>MAX_CANDIDATE_BYTES||
  initial?.size!==0n)invalid();
 let f;
 try{
  f=await open(path,protectedReadFlags());
  const before=await f.stat({bigint:true});
  if(!before.isFile()||before.nlink!==1n||(before.mode&0o077n)!==0n||
   before.uid!==initial.uid||!sameFileIdentity(initial,before)||
   before.size<0n||before.size>BigInt(max))invalid();
  const bytes=Buffer.alloc(Number(before.size)+1);
  let n=0;
  while(n<bytes.length){
   const part=await f.read(bytes,n,bytes.length-n,n);
   if(part.bytesRead===0)break;
   n+=part.bytesRead;
  }
  const after=await f.stat({bigint:true}),named=await lstat(path,{bigint:true});
  if(n!==Number(before.size)||!sameFileSnapshot(before,after)||!sameFileSnapshot(after,named)||
   !named.isFile()||named.nlink!==1n||named.uid!==initial.uid||(named.mode&0o077n)!==0n)invalid();
  return bytes.subarray(0,n);
 }catch{invalid();}
 finally{if(f)await f.close();}
}
export function prepareCapturedCandidate(bytes,expectedIdentity,expectedDeclarations){
 if(!Buffer.isBuffer(bytes)||bytes.length<1||bytes.length>MAX_CANDIDATE_BYTES)invalid();
 let decoded;
 try{
  // Exercise the same bounded input decoder as a future independent import.
  const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
  const code=deflateSync(bytes).toString('base64url');
  decoded=decodeNativeDeclarations(code,'code');
  if(decoded.xml!==text||!Buffer.from(decoded.xml,'utf8').equals(bytes))invalid();
  assertPob2Identity(expectedIdentity,decoded.expected);
 }catch{invalid();}
 if(!isDeepStrictEqual(decoded.declarations,expectedDeclarations))mismatch();
 return {sha256:digest(bytes),size:bytes.length};
}
export function privateEvidenceDigest(bytes){
 if(!Buffer.isBuffer(bytes)||bytes.length<1||bytes.length>MAX_EVIDENCE_BYTES)invalid();
 return digest(bytes);
}
export function verifyCandidateReimport({result,candidateSha256,evidenceSha256},reloaded,actualEvidenceSha256){
 const original=result?.baseline,after=result?.after;
 if(result?.game!=='poe2'||result.status!=='APPLIED'||result.candidatePersistence!=='NOT_PERFORMED'||
  result.independentReimport!=='NOT_RUN'||!original||!after||
  original.sourceSha256!==after.sourceSha256||!validDigest(original.sourceSha256)||
  !validDigest(candidateSha256)||!validDigest(evidenceSha256)||
  reloaded?.sourceSha256!==candidateSha256||actualEvidenceSha256!==evidenceSha256)mismatch();
 const {sourceSha256:source,...expected}=after;
 const {sourceSha256:loaded,...observed}=reloaded;
 // No approximate deltas or equality of DPS alone: require every typed
 // observation plus the independently collected private evidence digest.
 if(source!==original.sourceSha256||loaded!==candidateSha256||
  after.declaredActiveStructure!=='VERIFIED_NATIVE_ACTIVE_SUBSET'||
  after.structuralVerification!=='PARTIAL'||!isDeepStrictEqual(expected,observed))mismatch();
 return {game:'poe2',sourceSha256:source,candidateSha256,
  independentReimport:'VERIFIED_SYNTHETIC_LINUX_SUBSET',
  candidatePersistence:'NOT_PERFORMED',game1_0:'UNVERIFIED'};
}
