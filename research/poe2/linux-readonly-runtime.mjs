// SPDX-License-Identifier: GPL-3.0-only
// Composed local Linux read-only candidate, not a listener or installed binding.
// All configuration comes from an independently admitted controller. Caller
// data is only the existing bounded one-shot request, never paths or digests.
import {relative,isAbsolute,sep,join} from 'node:path';
import {realpath,open} from 'node:fs/promises';
import {constants} from 'node:fs';
import {createReadonlySnapshotSupervisor} from './readonly-snapshot-supervisor.mjs';
import {createReadonlyCodeGuard} from './readonly-code-release.mjs';
import {createLinuxSandboxExecutor} from './linux-sandbox-executor.mjs';
import {decodeWorkerRequest} from './readonly-worker.mjs';
import {decodeNativeDeclarations} from './native-declarations.mjs';

const inside=(root,p)=>{const r=relative(root,p);return !r||(!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep));};
export async function createLinuxReadonlyRuntime({artifactRoot,scratchRoot,stateRoot,expectedDigest,
 codeRoot,expectedCodeDigest,stageSnapshot,outerUid}={}){
 if(process.platform!=='linux'||typeof stateRoot!=='string'||typeof codeRoot!=='string')
  throw Error('POB2_SANDBOX_CONFIG_INVALID');
 // No private durable state or mutable request tree may be exposed through
 // the code mount. Canonical/symlink checks remain in the underlying guards.
 const code=await realpath(codeRoot);
 for(const p of [artifactRoot,scratchRoot,stateRoot]){
  const path=await realpath(p);
  if(inside(code,path)||inside(path,code))throw Error('POB2_SANDBOX_CONFIG_INVALID');
 }
 const guarded=await createReadonlyCodeGuard({codeRoot,expectedCodeDigest,
  execute:await createLinuxSandboxExecutor({codeRoot,outerUid})});
 const execute=async(snapshot,bytes)=>{
  const request=decodeWorkerRequest(bytes),prepared=decodeNativeDeclarations(request.input,request.format);
  // One fixed new input in a verified fresh snapshot, before read-only
  // mounting. The worker and supervisor independently verify its exact bytes.
  const input=await open(join(snapshot,'inspect/src/pob2-inspect.xml'),
   constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
  try{await input.writeFile(prepared.xml,'utf8');}finally{await input.close();}
  return guarded(snapshot,bytes);
 };
 return createReadonlySnapshotSupervisor({artifactRoot,scratchRoot,stateRoot,expectedDigest,execute,stageSnapshot});
}
