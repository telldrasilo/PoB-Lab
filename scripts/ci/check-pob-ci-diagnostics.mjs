// SPDX-License-Identifier: GPL-3.0-only
// Owner-local installation check. No arguments, alternate config or command.
import {createSshExecutor} from '../../src/local-ci-ssh.mjs';
import {parseCiDiagnostics} from '../../src/local-ci-diagnostics.mjs';
try {
  if(process.platform!=='win32'||process.argv.length!==2)throw Error('LOCAL_ONLY');
  const execute=createSshExecutor();
  const observation=parseCiDiagnostics(await execute.diagnostics());
  if(observation.status!=='OK')throw Error('UNAVAILABLE');
  console.log('POB_CI_DIAGNOSTICS_FIXED_READ_OK');
}catch{
  console.error('DIAGNOSTICS_GUEST_NOT_READY');
  process.exitCode=1;
}
