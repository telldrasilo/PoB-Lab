// SPDX-License-Identifier: GPL-3.0-only
// Fixed 1.0 worker inside the existing disposable calculation sandbox.
import {runInspectionChild} from './inspect-process.mjs';
import {decodeMigrationTrial,checkMigrationReply,MIGRATION_TRIAL_REQUEST_LIMIT} from './migration-1_0-wire.mjs';
try{
 if(process.platform!=='linux'||process.ppid!==1||process.cwd()!=='/work')throw Error('SANDBOX_REQUIRED');
 const parts=[];let size=0;
 for await(const part of process.stdin){
  size+=part.length;
  if(size>MIGRATION_TRIAL_REQUEST_LIMIT)throw Error('MIGRATION_INPUT_LIMIT');
  parts.push(part);
 }
 const input=Buffer.concat(parts,size),request=decodeMigrationTrial(input);
 const stdout=await runInspectionChild('/work/jit/src/luajit',['/project/research/poe2/migration-1_0-gem-worker.lua'],{
  cwd:'/work/inspect/src',
  env:{PATH:'/usr/bin:/bin',HOME:'/work/home',TMPDIR:'/work/tmp',LC_ALL:'C',CI:'true',POE_TRADE_ENABLED:'false',
   LUA_INIT:'@/project/scripts/lua/headless-compat.lua',
   LUA_PATH:'/work/inspect/src/?.lua;/work/inspect/src/?/init.lua;/work/inspect/runtime/lua/?.lua;/work/inspect/runtime/lua/?/init.lua',
   LUA_CPATH:'/work/modules/?.so'},
  input,inputLimit:MIGRATION_TRIAL_REQUEST_LIMIT
 });
 checkMigrationReply(stdout,request);
 const reply=stdout.trimEnd().split(/\r?\n/).at(-1)+'\n';
 await new Promise((ok,bad)=>process.stdout.write(reply,error=>error?bad(error):ok()));
}catch{process.stderr.write('POB2_MIGRATION_WORKER_FAILED\n');process.exitCode=1;}
