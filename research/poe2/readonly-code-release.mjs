// SPDX-License-Identifier: GPL-3.0-only
// Internal identity guard for an independently admitted project release.
// Pair with runtime snapshot verification to cover project Node/Lua sources;
// a candidate cannot choose its own expected digest. The trusted executor must mount this exact
// codeRoot read-only, with no writable or ambient source fallback. Inventory
// does not replace that OS boundary or independent review of dependencies.
import {inspectPreparedArtifact} from './readonly-snapshot-supervisor.mjs';

const digestPattern=/^[a-f0-9]{64}$/;
const failure=codeStage=>Object.assign(Error('POB2_CODE_RELEASE_INVALID'),{codeStage});

export async function createReadonlyCodeGuard({codeRoot,expectedCodeDigest,execute}={}){
 if(typeof execute!=='function'||typeof expectedCodeDigest!=='string'||!digestPattern.test(expectedCodeDigest))
  throw failure('CODE_ADMISSION');
 const verify=async codeStage=>{
  try{
   const observed=await inspectPreparedArtifact(codeRoot,{profile:'project'});
   if(observed.digest!==expectedCodeDigest)throw failure(codeStage);
  }catch{throw failure(codeStage);}
 };
 await verify('CODE_ADMISSION');
 return async(snapshot,request)=>{
  await verify('CODE_BEFORE');
  // An executor may resolve only after the complete OS scope has stopped.
  // If it rejects, do not inspect or clean a potentially live scope here;
  // the outer supervisor retains its durable quarantine and private work.
  const reply=await execute(snapshot,request);
  await verify('CODE_AFTER');
  return reply;
 };
}
