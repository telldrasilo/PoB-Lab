// SPDX-License-Identifier: GPL-3.0-only
// Real local filesystem fixtures; their explicitly trusted owner is not
// production OS admission or proof about another host's installed packages.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm,chmod,symlink,link,lstat,realpath} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {verifyLinuxSystemTool,verifySystemToolFixture} from './linux-system-tools.mjs';

const linux={skip:process.platform!=='linux'?'Linux ownership and executable alias contract':false};
const refuses={message:'POB2_SYSTEM_TOOL_UNVERIFIED'};
async function fixture(){
 const root=await realpath(await mkdtemp(join(tmpdir(),'pob2-system-tool-test-')));
 const bin=join(root,'usr','bin'),lib=join(root,'usr','lib','uutils'),alternatives=join(root,'etc','alternatives');
 for(const directory of [bin,lib,alternatives])await mkdir(directory,{recursive:true,mode:0o755});
 const alias=join(bin,'timeout'),target=join(lib,'coreutils'),ownerUid=process.getuid();
 await writeFile(target,'#!/bin/sh\nprintf "%s" "$0"\n',{mode:0o755});
 const verify=()=>verifySystemToolFixture({alias,root,ownerUid});
 return {root,bin,lib,alternatives,alias,target,ownerUid,verify,close:()=>rm(root,{recursive:true,force:true})};
}

test('ordinary OS utility aliases allow protected hardlinks and preserve the invoked path',linux,async()=>{
 const f=await fixture();
 try{
  await link(f.target,f.alias);
  assert.equal((await lstat(f.alias)).nlink,2);
  assert.equal(await f.verify(),f.alias);
  const result=await promisify(execFile)(await f.verify(),[],{env:{PATH:'/usr/bin:/bin',LC_ALL:'C'}});
  assert.equal(result.stdout,f.alias);
 }finally{await f.close();}
});

test('protected parent and multicall symlink chain accepts absolute, relative and dot-dot targets',linux,async()=>{
 const f=await fixture();
 try{
  await rm(f.bin,{recursive:true});await mkdir(join(f.root,'usr','libexec'),{mode:0o755});
  await symlink('libexec',f.bin);
  await symlink(join(f.alternatives,'timeout'),f.alias);
  await symlink('../../usr/lib/uutils/coreutils',join(f.alternatives,'timeout'));
  assert.equal((await lstat(f.alias)).mode&0o777,0o777);
  assert.equal(await f.verify(),f.alias);
  assert.notEqual(await realpath(f.alias),f.alias);
  const result=await promisify(execFile)(await f.verify(),[],{env:{PATH:'/usr/bin:/bin',LC_ALL:'C'}});
  assert.equal(result.stdout,f.alias);
 }finally{await f.close();}
});

test('writable root, alias parent, resolved parent and executable are refused',linux,async()=>{
 for(const location of ['root','bin','lib','target']){
  const f=await fixture();
  try{
   await symlink('../lib/uutils/coreutils',f.alias);
   await chmod(f[location],0o775);
   await assert.rejects(f.verify(),refuses);
  }finally{await f.close();}
 }
});

test('parent symlink cannot route through a writable directory or hide traversal with dot-dot',linux,async()=>{
 const f=await fixture();
 try{
  const unsafe=join(f.root,'writable');await mkdir(unsafe,{mode:0o777});await chmod(unsafe,0o777);
  await rm(f.bin,{recursive:true});await symlink(unsafe,f.bin);
  await symlink(f.target,f.alias);
  await assert.rejects(f.verify(),refuses);
  await rm(f.bin);await mkdir(f.bin,{mode:0o755});
  await symlink('../../writable/../usr/lib/uutils/coreutils',f.alias);
  assert.equal(await realpath(f.alias),f.target);
  await assert.rejects(f.verify(),refuses);
 }finally{await f.close();}
});

test('untrusted owner, non-executable, non-file and missing target refuse with bounded diagnostics',linux,async()=>{
 const f=await fixture();
 try{
  await symlink('../lib/uutils/coreutils',f.alias);
  await assert.rejects(verifySystemToolFixture({alias:f.alias,root:f.root,ownerUid:f.ownerUid+1}),refuses);
  await chmod(f.target,0o644);await assert.rejects(f.verify(),refuses);
  await rm(f.target);await mkdir(f.target);await assert.rejects(f.verify(),refuses);
  await rm(f.target,{recursive:true});await assert.rejects(f.verify(),refuses);
 }finally{await f.close();}
});

test('symlink loops, overlong chain and escapes from a trusted fixture root refuse',linux,async()=>{
 const f=await fixture();
 try{
  await symlink('timeout',f.alias);await assert.rejects(f.verify(),refuses);await rm(f.alias);
  for(let i=0;i<41;i++)await symlink(i===40?f.target:'alias'+(i+1),join(f.bin,'alias'+i));
  await symlink('alias0',f.alias);await assert.rejects(f.verify(),refuses);await rm(f.alias);
  await symlink('../../../outside',f.alias);await assert.rejects(f.verify(),refuses);await rm(f.alias);
  await symlink('/usr/bin/timeout',f.alias);await assert.rejects(f.verify(),refuses);
 }finally{await f.close();}
});

test('production admits only fixed tool aliases and exposes no caller-owned path or owner option',async()=>{
 for(const alias of ['/usr/bin/node','/usr/bin/timeout extra','/bin/timeout','/usr/bin/../bin/timeout',undefined,{}])
  await assert.rejects(verifyLinuxSystemTool(alias,{root:'/tmp',ownerUid:process.getuid?.()}),refuses);
 await assert.rejects(verifySystemToolFixture({alias:'/usr/bin/timeout',root:'/',ownerUid:process.getuid?.()}),refuses);
});
