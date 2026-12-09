// SPDX-License-Identifier: GPL-3.0-only
// Candidate entry for a *trusted prepared* Linux snapshot. The supervisor
// must supply independently isolated process identity, paths and source/runtime
// invariance checks; this module never opens a network listener or enrolls CI.
import {inspectManaged} from './managed-inspect.mjs';
import {createReadonlyWorker,MAX_WORKER_REQUEST} from './readonly-worker.mjs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
export function createPreparedLinuxReadonlyWorker(environment){
 const trusted=Object.freeze({work:environment.work,parentNamespace:environment.parentNamespace,outerUid:environment.outerUid,
  preparedInput:environment.preparedInput===true});
 return createReadonlyWorker({inspect:(input,format)=>inspectManaged(input,format,trusted)});
}

// The internal supervisor controls cwd and launch arguments. Request data
// arrives only through stdin, never argv or a path. This entry does not
// establish OS isolation: inspectManaged checks its existing prerequisites,
// and the supervising isolation/termination/invariance gates still apply.
async function readOne(stream){
 const parts=[];let size=0;
 for await(const chunk of stream){
  const bytes=Buffer.from(chunk);
  size+=bytes.length;
  if(size>MAX_WORKER_REQUEST)throw Error('POB2_WORKER_PROTOCOL_INVALID');
  parts.push(bytes);
 }
 if(!size)throw Error('POB2_WORKER_PROTOCOL_INVALID');
 return Buffer.concat(parts,size);
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1])){
 try{
  const [parentNamespace,uid,mode,...extra]=process.argv.slice(2);
  if(process.platform!=='linux'||!/^net:\[\d+\]$/.test(parentNamespace??'')||
     !/^[1-9][0-9]{0,9}$/.test(uid??'')||extra.length||
     (mode!==undefined&&mode!=='--readonly-input'))throw Error('POB2_WORKER_PROTOCOL_INVALID');
  const worker=createPreparedLinuxReadonlyWorker({work:process.cwd(),parentNamespace,outerUid:Number(uid),preparedInput:mode==='--readonly-input'});
  const reply=await worker(await readOne(process.stdin));
  await new Promise((ok,bad)=>process.stdout.write(reply,e=>e?bad(e):ok()));
 }catch{
  // No request text, raw native diagnostics or filesystem paths on stderr.
  process.stderr.write('POB2_WORKER_FAILED\n');process.exitCode=1;
 }
}
