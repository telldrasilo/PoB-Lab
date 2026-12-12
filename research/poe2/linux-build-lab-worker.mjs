// SPDX-License-Identifier: GPL-3.0-only
// This entry runs inside the fixed namespace guardian, with read-only mounts.
import { runInspectionChild } from './inspect-process.mjs';
import { decodeBuildLabTrial } from './build-lab-service.mjs';

const parts = [];
let size = 0;
let phase = 'BUILD_LAB_SANDBOX';
try {
  if (process.platform !== 'linux' || process.ppid !== 1 || process.cwd() !== '/work')
    throw Error('BUILD_LAB_SANDBOX_REQUIRED');
  phase = 'BUILD_LAB_INPUT';
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > 65_536) throw Error('BUILD_LAB_WORKER_REQUEST');
    parts.push(chunk);
  }
  const input = Buffer.concat(parts, size);
  decodeBuildLabTrial(input);
  phase = 'BUILD_LAB_ENGINE';
  const result = await runInspectionChild('/work/jit/src/luajit', ['/project/research/poe2/build-lab-worker.lua'], {
    cwd: '/work/inspect/src',
    env: {
      PATH: '/usr/bin:/bin', HOME: '/work/home', TMPDIR: '/work/tmp', LC_ALL: 'C', CI: 'true',
      LUA_INIT: '@/project/scripts/lua/headless-compat.lua',
      LUA_PATH: '/work/inspect/src/?.lua;/work/inspect/src/?/init.lua;/work/inspect/runtime/lua/?.lua;/work/inspect/runtime/lua/?/init.lua',
      LUA_CPATH: '/work/modules/?.so',
    },
    input, buildLabDiagnostics: true,
  });
  phase = 'BUILD_LAB_OUTPUT';
  await new Promise((resolve, reject) => process.stdout.write(result, error => error ? reject(error) : resolve()));
} catch (error) {
  const token = [error.diagnostic, error.message].find(value =>
    /^(?:BUILD_LAB|INSPECT)_[A-Z0-9_]{1,42}$/.test(value ?? ''));
  process.stderr.write('POE2_BUILD_LAB_WORKER_FAILED\t' + (token ?? phase) + '\n');
  process.exitCode = 1;
}
