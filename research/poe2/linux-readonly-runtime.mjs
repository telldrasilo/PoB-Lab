// SPDX-License-Identifier: GPL-3.0-only
// Composed local Linux read-only candidate, not a listener or installed binding.
// All configuration comes from an independently admitted controller. Caller
// data is only the existing bounded one-shot request, never paths or digests.
import {relative,isAbsolute,sep,join} from 'node:path';
import {realpath,open,lstat} from 'node:fs/promises';
import {constants} from 'node:fs';
import {createBuildLabSnapshotSupervisor,createExperimentSnapshotSupervisor,createMigrationSnapshotSupervisor,createReadonlySnapshotSupervisor} from './readonly-snapshot-supervisor.mjs';
import {createReadonlyCodeGuard} from './readonly-code-release.mjs';
import {createLinuxBuildLabSandboxExecutor,createLinuxExperimentSandboxExecutor,createLinuxMigrationSandboxExecutor,createLinuxSandboxExecutor} from './linux-sandbox-executor.mjs';
import {verifyLinuxSystemTool} from './linux-system-tools.mjs';
import {decodeWorkerRequest} from './readonly-worker.mjs';
import {decodeNativeDeclarations} from './native-declarations.mjs';
import {KNIGHT} from './knight-profile.mjs';
import {verifyKnightSource,verifyMigrationSource} from './migration-1_0-evidence.mjs';
import {MIGRATION_1_0_PROFILE} from './migration-1_0-profile.mjs';

const inside=(root,p)=>{const r=relative(root,p);return !r||(!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep));};
export const createLinuxReadonlyRuntime=configuration=>composeLinuxRuntime(configuration,'readonly');
export const createLinuxBuildLabRuntime=configuration=>composeLinuxRuntime(configuration,'build-lab');
export const createLinuxExperimentRuntime=configuration=>composeLinuxRuntime(configuration,'experiment');
export const createLinuxMigrationRuntime=configuration=>composeLinuxRuntime(configuration,'migration');

export const createLinuxKnightRuntime=configuration=>composeLinuxRuntime(configuration,'migration',true);

async function composeLinuxRuntime({artifactRoot,scratchRoot,stateRoot,expectedDigest,
 codeRoot,expectedCodeDigest,stageSnapshot,outerUid}={},mode,knight=false){
 if(process.platform!=='linux'||typeof stateRoot!=='string'||typeof codeRoot!=='string')
  throw Error('POB2_SANDBOX_CONFIG_INVALID');
 // No private durable state or mutable request tree may be exposed through
 // the code mount. Canonical/symlink checks remain in the underlying guards.
 const code=await realpath(codeRoot);
 for(const p of [artifactRoot,scratchRoot,stateRoot]){
  const path=await realpath(p);
  if(inside(code,path)||inside(path,code))throw Error('POB2_SANDBOX_CONFIG_INVALID');
 }
 // Mandatory production admission of the immutable OS tool chains. Kernel
 // executor tests alone do not establish trusted OS ownership. This guard
 // has no request/config callback or switch that could disable it.
 for(const tool of ['/usr/bin/timeout','/usr/bin/prlimit','/usr/bin/bwrap'])await verifyLinuxSystemTool(tool);
 let hasUnshare=false;
 try{await lstat('/usr/bin/unshare');hasUnshare=true;}catch(e){if(e.code!=='ENOENT')throw e;}
 if(hasUnshare)await verifyLinuxSystemTool('/usr/bin/unshare');
 const createExecutor={readonly:createLinuxSandboxExecutor,'build-lab':createLinuxBuildLabSandboxExecutor,
  experiment:createLinuxExperimentSandboxExecutor,migration:createLinuxMigrationSandboxExecutor}[mode];
 const guarded=await createReadonlyCodeGuard({codeRoot,expectedCodeDigest,execute:await createExecutor({codeRoot,outerUid})});
 if(mode!=='readonly'){
  if(knight)verifyKnightSource(join(artifactRoot,'inspect'),KNIGHT.pins.pob);
  else if(mode==='migration')verifyMigrationSource(join(artifactRoot,'inspect'),MIGRATION_1_0_PROFILE.pins.pob);
  const supervisor=mode==='migration'?createMigrationSnapshotSupervisor:
   mode==='experiment'?createExperimentSnapshotSupervisor:createBuildLabSnapshotSupervisor;
  const run=await supervisor({artifactRoot,scratchRoot,stateRoot,expectedDigest,execute:guarded,stageSnapshot});
  return async bytes=>new TextDecoder('utf-8',{fatal:true}).decode(await run(bytes));
 }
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
