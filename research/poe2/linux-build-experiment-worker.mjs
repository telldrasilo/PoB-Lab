// SPDX-License-Identifier: GPL-3.0-only
import {readExperimentInput,runExperimentWorker} from './build-experiment-worker.mjs';

try {
 if (process.platform!=='linux'||process.ppid!==1||process.cwd()!=='/work') throw Error('SANDBOX_REQUIRED');
 const reply = await runExperimentWorker(await readExperimentInput(process.stdin),{
  executable:'/work/jit/src/luajit',project:'/project',cwd:'/work/inspect/src',
  env:{
   PATH:'/usr/bin:/bin',HOME:'/work/home',TMPDIR:'/work/tmp',LC_ALL:'C',CI:'true',
   LUA_INIT:'@/project/scripts/lua/headless-compat.lua',
   LUA_PATH:'/work/inspect/src/?.lua;/work/inspect/src/?/init.lua;/work/inspect/runtime/lua/?.lua;/work/inspect/runtime/lua/?/init.lua',
   LUA_CPATH:'/work/modules/?.so',
  },
 });
 await new Promise((resolve,reject)=>process.stdout.write(reply,error=>error?reject(error):resolve()));
} catch (error) {
 const diagnostic = [error.diagnostic,error.message].find(value=>
  /^(?:BUILD_LAB|INSPECT)_[A-Z0-9_]{1,42}$/.test(value??''));
 process.stderr.write('POE2_BUILD_LAB_WORKER_FAILED\t'+(diagnostic??'BUILD_LAB_EXPERIMENT_ENGINE')+'\n');
 process.exitCode = 1;
}
