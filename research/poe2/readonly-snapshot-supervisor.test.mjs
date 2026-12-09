// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,readdir,rm,realpath,link,cp,rename} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {inspectPreparedArtifact,createReadonlySnapshotSupervisor} from './readonly-snapshot-supervisor.mjs';
import {encodeWorkerRequest} from './readonly-worker.mjs';
import {decodeNativeDeclarations} from './native-declarations.mjs';
const code=await readFile(new URL('./fixtures/public/oracle25.pob.txt',import.meta.url),'utf8');
const request=encodeWorkerRequest(code,'code');
const xml=decodeNativeDeclarations(code,'code').xml;
const ok=Buffer.from(JSON.stringify({version:1,game:'poe2',status:'OK',result:{}}));
async function setup(){
 const root=await realpath(await mkdtemp(join(tmpdir(),'pob2-snapshot-test-')));
 const artifact=join(root,'artifact'),scratch=join(root,'scratch');
 for(const p of ['inspect/src','jit/src','modules','home','tmp'])await mkdir(join(artifact,p),{recursive:true});
 await mkdir(scratch);
 for(const p of ['inspect/src/Launch.lua','jit/src/luajit','modules/lua-utf8.so'])await writeFile(join(artifact,p),'fixture');
 const expectedDigest=(await inspectPreparedArtifact(artifact)).digest;
 return {root,artifactRoot:artifact,scratchRoot:scratch,expectedDigest};
}
const stage=work=>writeFile(join(work,'inspect/src/pob2-inspect.xml'),xml,{flag:'wx'});
test('fresh snapshot verifies source and removes it only after confirmed result',async()=>{
 const f=await setup();try{
  const seen=[];
  const call=await createReadonlySnapshotSupervisor({...f,execute:async(work,bytes)=>{
   seen.push(work);assert.deepEqual(bytes,request);await stage(work);return ok;
  }});
  assert.deepEqual(await call(request),ok);assert.deepEqual(await call(request),ok);
  assert.notEqual(seen[0],seen[1]);assert.deepEqual(await readdir(f.scratchRoot),[]);
  assert.equal((await inspectPreparedArtifact(f.artifactRoot)).digest,f.expectedDigest);
 }finally{await rm(f.root,{recursive:true,force:true});}
});
test('wrong admitted digest, changed artifact and linked files refuse before dispatch',async()=>{
 const f=await setup();try{
  let calls=0;const execute=async()=>{calls++;return ok;};
  await assert.rejects(createReadonlySnapshotSupervisor({...f,expectedDigest:'0'.repeat(64),execute}),/POB2_SNAPSHOT_INVALID/);
  const call=await createReadonlySnapshotSupervisor({...f,execute});
  await writeFile(join(f.artifactRoot,'inspect/src/Launch.lua'),'changed');
  await assert.rejects(call(request),/POB2_SNAPSHOT_INVALID/);
  assert.equal(calls,0);assert.deepEqual(await readdir(f.scratchRoot),[]);
  await link(join(f.artifactRoot,'inspect/src/Launch.lua'),join(f.artifactRoot,'alias'));
  await assert.rejects(inspectPreparedArtifact(f.artifactRoot),/POB2_SNAPSHOT_INVALID/);
 }finally{await rm(f.root,{recursive:true,force:true});}
});
test('uncertain close, wrong source or modified engine quarantine and retain private scratch',async()=>{
 for(const kind of ['throw','bad-input','bad-engine','bad-reply']){
  const f=await setup();try{
   let calls=0;const call=await createReadonlySnapshotSupervisor({...f,execute:async work=>{
    calls++;await stage(work);
    if(kind==='throw')throw Error('unknown');
    if(kind==='bad-input')await writeFile(join(work,'inspect/src/pob2-inspect.xml'),'wrong');
    if(kind==='bad-engine')await writeFile(join(work,'inspect/src/Launch.lua'),'wrong');
    return kind==='bad-reply'?Buffer.from('bad'):ok;
   }});
   await assert.rejects(call(request),/INSPECT_CLOSE_UNCONFIRMED/);
   await assert.rejects(call(request),/INSPECT_CLOSE_UNCONFIRMED/);
   assert.equal(calls,1);assert.equal((await readdir(f.scratchRoot)).length,1);
   assert.equal((await inspectPreparedArtifact(f.artifactRoot)).digest,f.expectedDigest);
  }finally{await rm(f.root,{recursive:true,force:true});}
 }
});

test('trusted outer preparation can supply a fresh copy without copying inside the worker file limit',async()=>{
 const f=await setup();try{
  const staged=join(f.root,'prepared');
  await cp(f.artifactRoot,staged,{recursive:true});
  const call=await createReadonlySnapshotSupervisor({...f,
   stageSnapshot:async(artifact,dest)=>{assert.equal(artifact,f.artifactRoot);await rename(staged,dest);},
   execute:async work=>{await stage(work);return ok;}
  });
  assert.deepEqual(await call(request),ok);
  assert.deepEqual(await readdir(f.scratchRoot),[]);
  assert.equal((await inspectPreparedArtifact(f.artifactRoot)).digest,f.expectedDigest);
 }finally{await rm(f.root,{recursive:true,force:true});}
});
test('outer prepared copy must still match the independently accepted digest',async()=>{
 const f=await setup();try{
  const staged=join(f.root,'prepared');await cp(f.artifactRoot,staged,{recursive:true});
  await writeFile(join(staged,'inspect/src/Launch.lua'),'different');
  let calls=0;
  const call=await createReadonlySnapshotSupervisor({...f,stageSnapshot:async(_,dest)=>rename(staged,dest),
   execute:async()=>{calls++;return ok;}});
  await assert.rejects(call(request),/POB2_SNAPSHOT_INVALID/);
  assert.equal(calls,0);assert.deepEqual(await readdir(f.scratchRoot),[]);
 }finally{await rm(f.root,{recursive:true,force:true});}
});
