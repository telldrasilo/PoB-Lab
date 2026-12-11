// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {PassThrough} from 'node:stream';
import {mkdtemp,writeFile,readFile,rm,chmod,link,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {validateGuestManifest,readTrustedGuestManifest,readGuestRequest,invokeBuildLabGuest,invokeExperimentGuest,invokeReadonlyGuest} from './ssh-readonly-entry.mjs';
import {CURRENT_SOURCE_PROFILE,fixedCampaignPlan} from './build-lab-plan.mjs';
import {decodeExperimentSource,experimentProfile,experimentTrial} from './build-experiment-contract.mjs';
import {encodeWorkerRequest,MAX_WORKER_REQUEST} from './readonly-worker.mjs';
import {encodeReadonlyInspection,decodeReadonlyInspection,READONLY_INSPECTION_HEADER_BYTES,
 MAX_READONLY_INSPECTION} from './ssh-readonly-protocol.mjs';
const manifest={version:1,projectRevision:'a'.repeat(40),codeDigest:'b'.repeat(64),runtimeDigest:'c'.repeat(64)};
const source=await readFile(new URL('./fixtures/public/oracle25.pob.txt',import.meta.url),'utf8');
const body=encodeWorkerRequest(source,'code');
const input=encodeReadonlyInspection(manifest,body);
test('Build Lab forced commands bind a separate manifest and the canonical neutral plan',async()=>{
 const plan=JSON.stringify(fixedCampaignPlan(CURRENT_SOURCE_PROFILE.id));
 const request=Buffer.from(JSON.stringify({version:1,trial:'1',plan}));
 const input=encodeReadonlyInspection(manifest,request);
 const reply='POB2_BUILD_LAB_WIRE_V1\t{"version":1,"trial":"1","files":{}}\n';
 let calls=0;
 const createRuntime=async config=>{
  calls++;
  assert.equal(config.scratchRoot,'/var/lib/pob-lab-poe2/build-lab/scratch');
  assert.equal(config.stateRoot,'/var/lib/pob-lab-poe2/build-lab/state');
  assert.equal(config.expectedDigest,manifest.runtimeDigest);
  return async bytes=>{assert.deepEqual(bytes,request);return reply;};
 };
 const probe=await invokeBuildLabGuest({command:'probe-build-lab-v1',manifest,createRuntime});
 assert.match(probe.toString(),/^POB2_BUILD_LAB_CONFIG_V1 /);
 await assert.rejects(invokeBuildLabGuest({command:'inspect-v1',manifest,input,createRuntime}),/COMMAND_INVALID/);
 await assert.rejects(invokeReadonlyGuest({command:'build-lab-v1',manifest,input,createRuntime}),/COMMAND_INVALID/);
 await assert.rejects(invokeBuildLabGuest({command:'build-lab-v1',manifest:{...manifest,runtimeDigest:'d'.repeat(64)},input,createRuntime}),/IDENTITY_MISMATCH/);
 for(const bad of [Buffer.from('{}'),Buffer.from(JSON.stringify({version:1,trial:'1',plan:plan.replace('"level":52','"level":99')}))]){
  await assert.rejects(invokeBuildLabGuest({command:'build-lab-v1',manifest,
   input:encodeReadonlyInspection(manifest,bad),createRuntime}),/BUILD_LAB_WORKER_REQUEST/);
 }
 assert.equal(calls,0);
 assert.equal((await invokeBuildLabGuest({command:'build-lab-v1',manifest,input,createRuntime})).toString(),reply);
 assert.equal(calls,1);
});
test('experiment guest binds its pinned manifest and fixed roots before admitting input',async()=>{
 const code=source.trim(),action={sourceGroup:2,skillId:'BonestormPlayer',weaponSet:1};
 const plan={version:1,game:'poe2',profileId:experimentProfile.id,action};
 const request=experimentTrial(plan,code,[],[{}]);
 const frame=body=>encodeReadonlyInspection(manifest,body);
 const reply='POB2_EXPERIMENT_WIRE_V1\t{"version":1,"status":"REJECTED","reason":"EXPERIMENT_SKILL_READBACK"}\n';
 let calls=0;
 const createRuntime=async config=>{
  calls++;
  assert.deepEqual(config,{
   codeRoot:'/opt/pob-lab-poe2/releases/'+manifest.projectRevision,
   artifactRoot:'/opt/pob-lab-poe2/artifacts/'+manifest.runtimeDigest,
   scratchRoot:'/var/lib/pob-lab-poe2/experiment/scratch',stateRoot:'/var/lib/pob-lab-poe2/experiment/state',
   expectedCodeDigest:manifest.codeDigest,expectedDigest:manifest.runtimeDigest,
  });
  return async bytes=>{assert.deepEqual(bytes,request);return 'internal engine text\n'+reply;};
 };
 assert.equal((await invokeExperimentGuest({command:'probe-experiment-v1',manifest,createRuntime})).toString(),
  ['POB2_EXPERIMENT_CONFIG_V1',manifest.projectRevision,manifest.codeDigest,manifest.runtimeDigest].join(' ')+'\n');
 for(const command of ['inspect-v1','build-lab-v1','experiment-v1 extra','experiment-v1\nprobe-experiment-v1'])
  await assert.rejects(invokeExperimentGuest({command,manifest,input:frame(request),createRuntime}),/GUEST_COMMAND_INVALID/);
 for(const invoke of [invokeBuildLabGuest,invokeReadonlyGuest])
  await assert.rejects(invoke({command:'experiment-v1',manifest,input:frame(request),createRuntime}),/GUEST_COMMAND_INVALID/);
 await assert.rejects(invokeExperimentGuest({command:'experiment-v1',manifest:{...manifest,codeDigest:'d'.repeat(64)},
  input:frame(Buffer.from('{}')),createRuntime}),/GUEST_IDENTITY_MISMATCH/);
 await assert.rejects(invokeExperimentGuest({command:'experiment-v1',manifest,input:frame(Buffer.from('{}')),
  createRuntime}),/POE2_EXPERIMENT_WIRE/);
 await assert.rejects(invokeExperimentGuest({command:'experiment-v1',manifest,
  input:frame(experimentTrial(plan,'invalid-build-code',[],[{}])),createRuntime}),/INVALID_POB2_IMPORT/);
 assert.equal(calls,0);
 assert.equal((await invokeExperimentGuest({command:'experiment-v1',manifest,input:frame(request),createRuntime})).toString(),reply);
 assert.equal(calls,1);
});
test('experiment guest refuses mismatched or malformed replies and never retries failures',async()=>{
 const code=source.trim(),action={sourceGroup:2,skillId:'BonestormPlayer',weaponSet:1};
 const plan={version:1,game:'poe2',profileId:experimentProfile.id,action};
 const request=experimentTrial(plan,code,[],[{}],undefined,'verify');
 const input=encodeReadonlyInspection(manifest,request);
 const {xml,expected}=decodeExperimentSource(code,'code');
 const observation={identity:expected,selection:{...action,nativeGroup:2},context:{configDigest:'e'.repeat(64)},
  metrics:{},nonfinite:[],requirements:{},passives:{},supports:[],related:[],fidelity:'f'.repeat(64)};
 const reply=result=>'POB2_EXPERIMENT_WIRE_V1\t'+JSON.stringify({version:1,status:'OK',result})+'\n';
 for(const response of [reply({scenarios:[observation],xml}),reply({scenarios:[observation,observation]}),'bad reply']){
  await assert.rejects(invokeExperimentGuest({command:'experiment-v1',manifest,input,
   createRuntime:async()=>async()=>response}),/POE2_EXPERIMENT_REPLY/);
 }
 assert.equal((await invokeExperimentGuest({command:'experiment-v1',manifest,input,
  createRuntime:async()=>async()=>reply({scenarios:[observation]})})).toString(),reply({scenarios:[observation]}));
 let calls=0;
 await assert.rejects(invokeExperimentGuest({command:'experiment-v1',manifest,input,
  createRuntime:async()=>async()=>{calls++;throw Error('INSPECT_CLOSE_UNCONFIRMED');}}),/INSPECT_CLOSE_UNCONFIRMED/);
 assert.equal(calls,1);
});
test('guest command and protected configuration identity cannot select arbitrary paths or programs',async()=>{
 assert.deepEqual(validateGuestManifest(manifest),manifest);
 for(const changed of [{...manifest,version:2},{...manifest,path:'/tmp/other'},{...manifest,projectRevision:'main'},
  {...manifest,runtimeDigest:'X'.repeat(64)},null])assert.throws(()=>validateGuestManifest(changed),/POB2_GUEST_CONFIG_INVALID/);
 let calls=0;const createRuntime=async()=>{calls++;throw Error('not a calculation');};
 assert.equal((await invokeReadonlyGuest({command:'probe-v1',manifest,createRuntime})).toString(),
  `POB2_READONLY_CONFIG_V1 ${manifest.projectRevision} ${manifest.codeDigest} ${manifest.runtimeDigest}\n`);
 assert.equal(calls,0);
 for(const command of ['inspect-v1 extra','run','probe-v1\ninspect-v1','',undefined])
  await assert.rejects(invokeReadonlyGuest({command,manifest,input,createRuntime}),/POB2_GUEST_COMMAND_INVALID/);
 await assert.rejects(invokeReadonlyGuest({command:'inspect-v1',manifest,input:Buffer.from('{}'),createRuntime}),/POB2_WORKER_PROTOCOL_INVALID/);
 await assert.rejects(invokeReadonlyGuest({command:'inspect-v1',manifest,
  input:encodeReadonlyInspection(manifest,Buffer.from('{}')),createRuntime}),/POB2_WORKER_PROTOCOL_INVALID/);
 assert.equal(calls,0);
});
test('inspection identity is exact and checked before worker decoding or runtime creation',async()=>{
 let calls=0;const createRuntime=async()=>{calls++;throw Error('must not execute');};
 for(const field of ['projectRevision','codeDigest','runtimeDigest']){
  const changed={...manifest,[field]:'d'.repeat(manifest[field].length)};
  for(const bytes of [input,encodeReadonlyInspection(manifest,Buffer.from('{}'))])
   await assert.rejects(invokeReadonlyGuest({command:'inspect-v1',manifest:changed,input:bytes,createRuntime}),
    {message:'POB2_GUEST_IDENTITY_MISMATCH'});
 }
 const changed=Buffer.from(input);changed[READONLY_INSPECTION_HEADER_BYTES-1]=13;
 for(const bytes of [body,changed])
  await assert.rejects(invokeReadonlyGuest({command:'inspect-v1',manifest,input:bytes,createRuntime}),
   {message:'POB2_GUEST_IDENTITY_MISMATCH'});
 assert.equal(calls,0);
});
test('private SSH framing snapshots the unchanged body and has one fixed header bound',()=>{
 const supplied=Buffer.from(body),frame=encodeReadonlyInspection(manifest,supplied);supplied.fill(32);
 assert.deepEqual(decodeReadonlyInspection(frame,manifest),body);
 assert.equal(frame.length,body.length+READONLY_INSPECTION_HEADER_BYTES);
 assert.equal(frame.subarray(0,READONLY_INSPECTION_HEADER_BYTES).toString('ascii'),
  `POB2_READONLY_EXPECT_V1 ${manifest.projectRevision} ${manifest.codeDigest} ${manifest.runtimeDigest}\n`);
 const largest=encodeReadonlyInspection(manifest,Buffer.alloc(MAX_WORKER_REQUEST));
 assert.equal(largest.length,MAX_READONLY_INSPECTION);
 assert.equal(decodeReadonlyInspection(largest,manifest).length,MAX_WORKER_REQUEST);
 for(const bytes of [Buffer.alloc(0),Buffer.alloc(MAX_WORKER_REQUEST+1)])
  assert.throws(()=>encodeReadonlyInspection(manifest,bytes),/POB2_WORKER_PROTOCOL_INVALID/);
 for(const bytes of [input.subarray(0,READONLY_INSPECTION_HEADER_BYTES),Buffer.alloc(MAX_READONLY_INSPECTION+1)])
  assert.throws(()=>decodeReadonlyInspection(bytes,manifest),/POB2_WORKER_PROTOCOL_INVALID/);
});
test('guest uses only enrolled roots and returns after runtime completion; uncertainty remains quarantined',async()=>{
 const reply=Buffer.from(JSON.stringify({version:1,game:'poe2',status:'ERROR',error:'POB2_IMPORT_FAILED'}));
 const actual=await invokeReadonlyGuest({command:'inspect-v1',manifest,input,createRuntime:async config=>{
  assert.deepEqual(config,{codeRoot:'/opt/pob-lab-poe2/releases/'+manifest.projectRevision,
   artifactRoot:'/opt/pob-lab-poe2/artifacts/'+manifest.runtimeDigest,
   scratchRoot:'/var/lib/pob-lab-poe2/scratch',stateRoot:'/var/lib/pob-lab-poe2/state',
   expectedCodeDigest:manifest.codeDigest,expectedDigest:manifest.runtimeDigest});
  return async bytes=>{assert.deepEqual(bytes,body);return reply;};
 }});
 assert.deepEqual(actual,reply);
 let calls=0;
 const failure=await invokeReadonlyGuest({command:'inspect-v1',manifest,input,createRuntime:async()=>async()=>{
  calls++;throw Error('private path or input must not be returned');
 }});
 assert.equal(calls,1);
 assert.deepEqual(JSON.parse(failure),{version:1,game:'poe2',status:'ERROR',error:'POB2_ENGINE_QUARANTINED'});
});
test('guest stdin is bounded, deadline limited, and requires EOF',async()=>{
 const stream=new PassThrough(),pending=readGuestRequest(stream);
 stream.write(input.subarray(0,10));stream.end(input.subarray(10));assert.deepEqual(await pending,input);
 const largest=encodeReadonlyInspection(manifest,Buffer.alloc(MAX_WORKER_REQUEST));
 const maxStream=new PassThrough(),maxPending=readGuestRequest(maxStream);maxStream.end(largest);
 assert.deepEqual(await maxPending,largest);
 for(const data of [Buffer.alloc(0),Buffer.alloc(MAX_READONLY_INSPECTION+1)]){
  const s=new PassThrough(),p=readGuestRequest(s);s.end(data);await assert.rejects(p,/POB2_WORKER_PROTOCOL_INVALID/);
 }
 const s=new PassThrough();await assert.rejects(readGuestRequest(s,{deadlineMs:20}),/POB2_WORKER_PROTOCOL_INVALID/);s.destroy();
});
test('manifest requires ordinary bounded bytes and an owner-controlled parent',
 {skip:process.platform!=='linux'?'Linux controller permissions':false},async()=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),'pob2-manifest-test-'))),path=join(root,'runtime.json');
 try{
  await writeFile(path,JSON.stringify(manifest),{mode:0o600});
  assert.deepEqual(await readTrustedGuestManifest(path,{ownerUid:process.getuid()}),manifest);
  if(process.getuid()!==0)await assert.rejects(readTrustedGuestManifest(path),/POB2_GUEST_CONFIG_INVALID/);
  await chmod(path,0o666);await assert.rejects(readTrustedGuestManifest(path,{ownerUid:process.getuid()}),/POB2_GUEST_CONFIG_INVALID/);
  await chmod(path,0o600);await link(path,join(root,'alias'));
  await assert.rejects(readTrustedGuestManifest(path,{ownerUid:process.getuid()}),/POB2_GUEST_CONFIG_INVALID/);
  await rm(join(root,'alias'));await writeFile(path,'x'.repeat(2049));
  await assert.rejects(readTrustedGuestManifest(path,{ownerUid:process.getuid()}),/POB2_GUEST_CONFIG_INVALID/);
  await writeFile(path,JSON.stringify(manifest));await chmod(root,0o777);
  await assert.rejects(readTrustedGuestManifest(path,{ownerUid:process.getuid()}),/POB2_GUEST_CONFIG_INVALID/);
 }finally{await rm(root,{recursive:true,force:true});}
});
