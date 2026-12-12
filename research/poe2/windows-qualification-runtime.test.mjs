// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {openWindowsQualificationRuntime,openWindowsMigrationRuntime,openWindowsHostedMigrationRuntime} from './windows-qualification-runtime.mjs';
test('Windows qualification runtime refuses invalid revision before filesystem/native execution',async()=>{
 await assert.rejects(openWindowsQualificationRuntime('invalid'),/POB2_WIN_ENV_INVALID/);
 if(process.platform!=='win32')await assert.rejects(openWindowsQualificationRuntime('a'.repeat(40)),/POB2_WIN_ENV_INVALID/);
});
test('Windows migration qualification requires an exact supervisor revision before reading any staged source',async()=>{
 await assert.rejects(openWindowsMigrationRuntime('invalid'),/POB2_WIN_ENV_INVALID/);
 const wrong=(process.env.POB2_WIN_QUALIFICATION==='a'.repeat(40)?'b':'a').repeat(40);
 await assert.rejects(openWindowsMigrationRuntime(wrong),/POB2_WIN_ENV_INVALID/);
});
test('hosted qualification refuses ordinary environments before staged or native execution',async()=>{
 await assert.rejects(openWindowsHostedMigrationRuntime('invalid'),/POB2_WIN_ENV_INVALID/);
 const previous=process.env.POB2_WIN_QUALIFICATION,actions=process.env.GITHUB_ACTIONS;
 try{
  process.env.POB2_WIN_QUALIFICATION='a'.repeat(40);
  delete process.env.GITHUB_ACTIONS;
  await assert.rejects(openWindowsHostedMigrationRuntime('a'.repeat(40)),
   process.platform==='win32'&&process.arch==='x64'?/POB2_WIN_HOSTED_PUBLIC_REQUIRED/:/POB2_WIN_ENV_INVALID/);
 }finally{
  if(previous===undefined)delete process.env.POB2_WIN_QUALIFICATION;else process.env.POB2_WIN_QUALIFICATION=previous;
  if(actions===undefined)delete process.env.GITHUB_ACTIONS;else process.env.GITHUB_ACTIONS=actions;
 }
});
