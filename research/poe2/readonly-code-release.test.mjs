// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,realpath,symlink,link} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {inspectPreparedArtifact} from './readonly-snapshot-supervisor.mjs';
import {createReadonlyCodeGuard} from './readonly-code-release.mjs';

const required=[
 'package.json','research/poe2/linux-readonly-worker.mjs','research/poe2/managed-inspect.mjs',
 'research/poe2/inspect-once.lua','scripts/lua/headless-compat.lua','src/file-identity.mjs'
];
// These are ordinary test bytes, not executable PoB code or evidence of a
// qualified dependency closure. Admission is explicit and local to each test.
const transitive=['research/poe2/readonly-worker.mjs','research/poe2/observe-build.lua',
 'research/poe2/engine-profile.mjs','src/guards.mjs','docs/UPSTREAM_LOCK.json'];
async function setup(){
 const root=await realpath(await mkdtemp(join(tmpdir(),'pob2-code-release-test-')));
 const codeRoot=join(root,'project');await mkdir(codeRoot,{mode:0o700});
 for(const path of [...required,...transitive]){
  await mkdir(dirname(join(codeRoot,path)),{recursive:true,mode:0o700});
  await writeFile(join(codeRoot,path),'fixture:'+path,{mode:0o600});
 }
 const expectedCodeDigest=(await inspectPreparedArtifact(codeRoot,{profile:'project'})).digest;
 return {root,codeRoot,expectedCodeDigest};
}
function rejected(stage){return e=>{
 assert.equal(e.message,'POB2_CODE_RELEASE_INVALID');assert.equal(e.codeStage,stage);
 assert.equal(Object.hasOwn(e,'path'),false);assert.equal(Object.hasOwn(e,'cause'),false);
 return true;
};}

test('admitted code guard preserves request and reply while verifying repeated use',async()=>{
 const f=await setup();try{
  const seen=[],request=Buffer.from('bounded test request'),reply=Buffer.from('bounded test reply');
  const execute=await createReadonlyCodeGuard({...f,execute:async(snapshot,bytes)=>{
   seen.push(snapshot);assert.strictEqual(bytes,request);return reply;
  }});
  assert.strictEqual(await execute('first-private-snapshot',request),reply);
  assert.strictEqual(await execute('second-private-snapshot',request),reply);
  assert.deepEqual(seen,['first-private-snapshot','second-private-snapshot']);
  assert.equal((await inspectPreparedArtifact(f.codeRoot,{profile:'project'})).digest,f.expectedCodeDigest);
 }finally{await rm(f.root,{recursive:true,force:true});}
});

test('code admission rejects missing expected identity, mismatched identity and incomplete release',async()=>{
 const f=await setup();try{
  let calls=0;const execute=async()=>{calls++;};
  for(const expectedCodeDigest of [undefined,'','0'.repeat(64),'A'.repeat(64)])
   await assert.rejects(createReadonlyCodeGuard({...f,expectedCodeDigest,execute}),rejected('CODE_ADMISSION'));
  for(const path of required){
   const file=join(f.codeRoot,path),bytes=await readFile(file);await rm(file);
   await assert.rejects(inspectPreparedArtifact(f.codeRoot,{profile:'project'}),/POB2_SNAPSHOT_INVALID/);
   await assert.rejects(createReadonlyCodeGuard({...f,execute}),rejected('CODE_ADMISSION'));
   await writeFile(file,bytes,{mode:0o600});
  }
  assert.equal(calls,0);
 }finally{await rm(f.root,{recursive:true,force:true});}
});

test('changed worker, Lua source or transitive dependency refuses before dispatch',async()=>{
 for(const path of ['research/poe2/linux-readonly-worker.mjs','research/poe2/inspect-once.lua',
  'scripts/lua/headless-compat.lua','src/guards.mjs','docs/UPSTREAM_LOCK.json']){
  const f=await setup();try{
   let calls=0;const execute=await createReadonlyCodeGuard({...f,execute:async()=>{calls++;}});
   await writeFile(join(f.codeRoot,path),'changed');
   await assert.rejects(execute('private',Buffer.from('request')),rejected('CODE_BEFORE'));
   assert.equal(calls,0);
  }finally{await rm(f.root,{recursive:true,force:true});}
 }
});

test('added or removed project file cannot silently change an admitted release',async()=>{
 for(const kind of ['added','removed']){
  const f=await setup();try{
   let calls=0;const execute=await createReadonlyCodeGuard({...f,execute:async()=>{calls++;}});
   if(kind==='added')await writeFile(join(f.codeRoot,'src','new-module.mjs'),'unadmitted');
   else await rm(join(f.codeRoot,'research/poe2/observe-build.lua'));
   await assert.rejects(execute('private',Buffer.from('request')),rejected('CODE_BEFORE'));
   assert.equal(calls,0);
  }finally{await rm(f.root,{recursive:true,force:true});}
 }
});

test('code release cannot admit a working checkout or protected data roots',async()=>{
 const f=await setup();try{
  for(const name of ['.git','vendor','workspace','builds','.env','.env.local']){
   const path=join(f.codeRoot,name);await writeFile(path,'synthetic excluded content');
   await assert.rejects(inspectPreparedArtifact(f.codeRoot,{profile:'project'}),/POB2_SNAPSHOT_INVALID/);
   await assert.rejects(createReadonlyCodeGuard({...f,execute:async()=>{assert.fail('must not execute');}}),
    rejected('CODE_ADMISSION'));
   await rm(path);
  }
 }finally{await rm(f.root,{recursive:true,force:true});}
});

for(const kind of ['symlink','hardlink']){
 test(kind+' cannot replace admitted ordinary code sources',
  {skip:kind==='symlink'&&process.platform==='win32'},async()=>{
  const f=await setup();try{
   let calls=0;const execute=await createReadonlyCodeGuard({...f,execute:async()=>{calls++;}});
   const source=join(f.codeRoot,'research/poe2/inspect-once.lua');
   const outside=join(f.root,'outside.lua');await writeFile(outside,await readFile(source));await rm(source);
   await (kind==='symlink'?symlink(outside,source):link(outside,source));
   await assert.rejects(execute('private',Buffer.from('request')),rejected('CODE_BEFORE'));
   assert.equal(calls,0);
  }finally{await rm(f.root,{recursive:true,force:true});}
 });
}

test('post-execution source change prevents release of a successful reply',async()=>{
 const f=await setup();try{
  let calls=0;const execute=await createReadonlyCodeGuard({...f,execute:async()=>{
   calls++;await writeFile(join(f.codeRoot,'research/poe2/observe-build.lua'),'changed');
   return Buffer.from('otherwise successful reply');
  }});
  await assert.rejects(execute('private',Buffer.from('request')),rejected('CODE_AFTER'));
  assert.equal(calls,1);
 }finally{await rm(f.root,{recursive:true,force:true});}
});

test('uncertain executor failure propagates without accessing potentially live work',async()=>{
 const f=await setup();try{
  const failure=Object.assign(Error('INSPECT_CLOSE_UNCONFIRMED'),{phase:'execution'});
  const execute=await createReadonlyCodeGuard({...f,execute:async()=>{
   // An after-check would now produce CODE_AFTER instead of the original
   // uncertainty. Keep that original signal for the durable supervisor.
   await rm(join(f.codeRoot,'research/poe2/inspect-once.lua'));throw failure;
  }});
  await assert.rejects(execute('private',Buffer.from('request')),e=>e===failure);
 }finally{await rm(f.root,{recursive:true,force:true});}
});
