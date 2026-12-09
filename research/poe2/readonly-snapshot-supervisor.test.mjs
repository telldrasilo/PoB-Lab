// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,readdir,rm,realpath,link,cp,rename,chmod,lstat} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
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
  if(process.platform!=='win32')await chmod(f.artifactRoot,0o755);
  const seen=[];
  const call=await createReadonlySnapshotSupervisor({...f,execute:async(work,bytes)=>{
   if(process.platform!=='win32')assert.equal((await lstat(work)).mode&0o777,0o700);
   seen.push(work);assert.deepEqual(bytes,request);await stage(work);return ok;
  }});
  assert.deepEqual(await call(request),ok);assert.deepEqual(await call(request),ok);
  assert.notEqual(seen[0],seen[1]);assert.deepEqual(await readdir(f.scratchRoot),[]);
  assert.equal((await inspectPreparedArtifact(f.artifactRoot)).digest,f.expectedDigest);
  if(process.platform!=='win32')assert.equal((await lstat(f.artifactRoot)).mode&0o777,0o755);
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

const durableOptions={skip:process.platform!=='linux'?'Linux durable request admission':false};
async function durableSetup(){
 const f=await setup();f.stateRoot=join(f.root,'state');await mkdir(f.stateRoot,{mode:0o700});return f;
}
test('durable admission excludes separate instances and releases only after scratch cleanup',durableOptions,async()=>{
 const f=await durableSetup();let finish;
 try{
  let entered;const started=new Promise(r=>{entered=r;});
  const first=await createReadonlySnapshotSupervisor({...f,execute:async work=>{
   await stage(work);entered();await new Promise(r=>{finish=r;});return ok;
  }});
  const pending=first(request);await started;
  const record=JSON.parse(await readFile(join(f.stateRoot,'active/pending.json'),'utf8'));
  assert.deepEqual(record,{version:1,status:'PENDING',artifactDigest:f.expectedDigest});
  let secondCalls=0;
  const second=await createReadonlySnapshotSupervisor({...f,execute:async()=>{secondCalls++;return ok;}});
  await assert.rejects(second(request),e=>e.message==='INSPECT_CLOSE_UNCONFIRMED'&&e.supervisorStage==='ADMISSION');
  assert.equal(secondCalls,0);assert.equal((await readdir(f.scratchRoot)).length,1);
  finish();await pending;
  assert.deepEqual(await readdir(f.stateRoot),[]);assert.deepEqual(await readdir(f.scratchRoot),[]);
  const next=await createReadonlySnapshotSupervisor({...f,execute:async work=>{await stage(work);return ok;}});
  assert.deepEqual(await next(request),ok);
  assert.deepEqual(await readdir(f.stateRoot),[]);assert.deepEqual(await readdir(f.scratchRoot),[]);
 }finally{finish?.();await rm(f.root,{recursive:true,force:true});}
});
test('uncertain execution survives instance restart and retains bounded stage diagnostics',durableOptions,async()=>{
 for(const kind of ['execute','sandbox-timeout','sandbox-signal','input','engine','reply']){
  const f=await durableSetup();try{
   const call=await createReadonlySnapshotSupervisor({...f,execute:async work=>{
    await stage(work);
    if(kind==='execute')throw Error('private unreported diagnostic');
    if(kind==='sandbox-timeout')throw Object.assign(Error('INSPECT_CLOSE_UNCONFIRMED'),{diagnostic:'SANDBOX_TIMEOUT'});
    if(kind==='sandbox-signal')throw Object.assign(Error('INSPECT_CLOSE_UNCONFIRMED'),{diagnostic:'SANDBOX_PROCESS_SIGNALLED'});
    if(kind==='input')await writeFile(join(work,'inspect/src/pob2-inspect.xml'),'wrong');
    if(kind==='engine')await writeFile(join(work,'inspect/src/Launch.lua'),'wrong');
    return kind==='reply'?Buffer.from('bad'):ok;
   }});
   const expected={execute:['EXECUTE','EXECUTION_FAILED'],'sandbox-timeout':['EXECUTE','SANDBOX_TIMEOUT'],
    'sandbox-signal':['EXECUTE','SANDBOX_PROCESS_SIGNALLED'],input:['INPUT','INPUT_CHANGED'],
    engine:['INVARIANCE','SOURCE_CHANGED'],reply:['REPLY','INSPECT_CLOSE_UNCONFIRMED']}[kind];
   await assert.rejects(call(request),e=>e.message==='INSPECT_CLOSE_UNCONFIRMED'&&
    e.supervisorStage===expected[0]&&e.supervisorCause===expected[1]&&!JSON.stringify(e).includes('private'));
   let calls=0;const restarted=await createReadonlySnapshotSupervisor({...f,execute:async()=>{calls++;return ok;}});
   await assert.rejects(restarted(request),/INSPECT_CLOSE_UNCONFIRMED/);
   assert.equal(calls,0);assert.deepEqual(await readdir(f.stateRoot),['active']);
   assert.equal((await readdir(f.scratchRoot)).length,1);
  }finally{await rm(f.root,{recursive:true,force:true});}
 }
});
test('pre-dispatch failure releases its own admission and malformed input never acquires one',durableOptions,async()=>{
 const f=await durableSetup();try{
  let calls=0;const call=await createReadonlySnapshotSupervisor({...f,execute:async()=>{calls++;return ok;}});
  await assert.rejects(call(Buffer.from('{}')),/POB2_WORKER_PROTOCOL_INVALID/);
  assert.deepEqual(await readdir(f.stateRoot),[]);
  await writeFile(join(f.artifactRoot,'inspect/src/Launch.lua'),'changed');
  await assert.rejects(call(request),/POB2_SNAPSHOT_INVALID/);
  assert.equal(calls,0);assert.deepEqual(await readdir(f.stateRoot),[]);assert.deepEqual(await readdir(f.scratchRoot),[]);
  await chmod(f.stateRoot,0o755);
  await assert.rejects(createReadonlySnapshotSupervisor({...f,execute:async()=>ok}),/POB2_SNAPSHOT_INVALID/);
 }finally{await rm(f.root,{recursive:true,force:true});}
});
test('killed supervisor leaves durable admission that a fresh process cannot replay',
 {...durableOptions,timeout:10000},async()=>{
 const f=await durableSetup();let child,exited;
 try{
  const source=`import {createReadonlySnapshotSupervisor} from ${JSON.stringify(new URL('./readonly-snapshot-supervisor.mjs',import.meta.url).href)};
   const config=JSON.parse(process.argv[1]),input=Buffer.from(process.argv[2],'base64');
   const run=await createReadonlySnapshotSupervisor({...config,execute:async()=>{
    process.stdout.write('DISPATCHED\\n');setInterval(()=>{},1000);await new Promise(()=>{});
   }});await run(input);`;
  child=spawn(process.execPath,['--input-type=module','-e',source,JSON.stringify(f),request.toString('base64')],
   {stdio:['ignore','pipe','pipe']});
  exited=once(child,'close');
  await new Promise((resolve,reject)=>{
   let output='';child.stdout.on('data',b=>{output+=b;if(output==='DISPATCHED\n')resolve();});
   child.once('error',reject);child.once('close',()=>reject(Error('test supervisor stopped before dispatch')));
  });
  child.kill('SIGKILL');await exited;
  let calls=0;const restarted=await createReadonlySnapshotSupervisor({...f,execute:async()=>{calls++;return ok;}});
  await assert.rejects(restarted(request),/INSPECT_CLOSE_UNCONFIRMED/);
  assert.equal(calls,0);assert.deepEqual(await readdir(f.stateRoot),['active']);
  assert.equal((await readdir(f.scratchRoot)).length,1);
 }finally{if(child&&child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');if(exited)await exited;await rm(f.root,{recursive:true,force:true});}
});
