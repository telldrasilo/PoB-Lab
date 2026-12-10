// SPDX-License-Identifier: GPL-3.0-only
// Owner-local installation check. No arguments, alternate config or command.
import {join,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createVmCiStartup} from '../../src/vm-ci-startup.mjs';
import {createSshExecutor} from '../../src/local-ci-ssh.mjs';
import {parseCiDiagnostics} from '../../src/local-ci-diagnostics.mjs';
try {
  const args=process.argv.slice(2);
  if(process.platform!=='win32'||args.length>1||args.length===1&&args[0]!=='--managed-idle')throw Error('LOCAL_ONLY');
  if(args.length){
    const appData=process.env.LOCALAPPDATA;
    if(typeof appData!=='string'||!isAbsolute(appData))throw Error('STATE_ROOT');
    const startup=await createVmCiStartup({
      stateRoot:join(appData,'PoB-CI-Host'),
      runtimeRoot:fileURLToPath(new URL('../../',import.meta.url)),admissionOpen:()=>false
    });
    const status=startup.service?.status();
    if(startup.mode!=='VM_CI'||status?.status!=='OK'||status.backend!=='vm-ci'||status.project!=='pob'||
      status.active_tasks_truncated!==false||status.active_tasks.length!==0||status.queued!==0||
      status.pending_count!==0||status.recovery_or_busy!==false)throw Error('VM_CI_BUSY_OR_UNVERIFIED');
    console.log('POB_MANAGED_VM_CI_IDLE');
  }else{
    const execute=createSshExecutor();
    const observation=parseCiDiagnostics(await execute.diagnostics());
    if(observation.status!=='OK')throw Error('UNAVAILABLE');
    console.log('POB_CI_DIAGNOSTICS_FIXED_READ_OK');
  }
}catch{
  console.error('DIAGNOSTICS_GUEST_NOT_READY');
  process.exitCode=1;
}
