// SPDX-License-Identifier: GPL-3.0-only
// Windows argv/env contracts with trusted injected child launchers. Actual
// children below are Node fixtures on this test platform, not Windows OpenSSH,
// Hyper-V, guest enrollment, native PoB calculation or LIVE acceptance.
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,writeFile,readFile,rm,realpath} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createWindowsBuildLabTransport,createWindowsExperimentTransport,createWindowsReadonlyTransport,createWindowsReadonlyImport} from './windows-readonly-transport.mjs';
import {CURRENT_SOURCE_PROFILE,fixedCampaignPlan} from './build-lab-plan.mjs';
import {experimentTrial} from './build-experiment-contract.mjs';
import {encodeWorkerRequest} from './readonly-worker.mjs';
import {encodeReadonlyInspection} from './ssh-readonly-protocol.mjs';

const config={vmId:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',mac:'00155D000001',hostKeyAlias:'pob-ci',
 projectRevision:'a'.repeat(40),codeDigest:'b'.repeat(64),runtimeDigest:'c'.repeat(64)};
const env={SystemRoot:'C:/Windows',USERPROFILE:'C:/Users/fixture',ProgramFiles:'C:/Program Files',
 PATH:'untrusted-path',PSModulePath:'untrusted-modules',POBLAB_API_TOKEN:'private-test-token',
 NODE_OPTIONS:'untrusted-options',NODE_PATH:'untrusted-node-path',CONTROL_PLANE_API_KEY:'private-control-key'};
const probe='POB2_READONLY_CONFIG_V1 '+config.projectRevision+' '+config.codeDigest+' '+config.runtimeDigest+'\n';
const source=await readFile(new URL('./fixtures/public/oracle25.pob.txt',import.meta.url),'utf8');
const request=encodeWorkerRequest(source,'code');
const requestDigest=createHash('sha256').update(encodeReadonlyInspection(config,request)).digest('hex');
const reply=JSON.stringify({version:1,game:'poe2',status:'ERROR',error:'INVALID_POB2_IMPORT'});
const output=text=>'process.stdout.write('+JSON.stringify(text)+');';
const inspect=extra=>"let parts=[];process.stdin.on('data',c=>parts.push(c));process.stdin.on('end',()=>{"+
 "if(require('node:crypto').createHash('sha256').update(Buffer.concat(parts)).digest('hex')!=="+JSON.stringify(requestDigest)+")process.exit(23);"+
 (extra??output(reply))+"});";
const kind=args=>args.at(-1).endsWith(' refused')?'refusal':['probe-v1','probe-build-lab-v1','probe-experiment-v1'].includes(args.at(-1))?'probe':
 ['inspect-v1','build-lab-v1','experiment-v1'].includes(args.at(-1))?'inspect':'vm';
function harness(overrides={}){
 const calls=[];
 const options={config:{...config},platform:'win32',env:{...env},project:process.cwd(),exists:()=>true,
  spawnProcess:(exe,args,options)=>{
   const stage=kind(args),call={exe,args,options,stage};calls.push(call);
   const defaults={vm:output('172.19.101.65\r\n'),probe:output(probe),inspect:inspect(),refusal:'process.exit(64)'};
   const script=overrides[stage]??defaults[stage];
   call.child=spawn(process.execPath,['-e',script],options);return call.child;
  }};
 return {options,calls,overrides};
}

test('Build Lab transport uses only the fixed commands and requires its distinct enrolled identity',async()=>{
 const plan=JSON.stringify(fixedCampaignPlan(CURRENT_SOURCE_PROFILE.id));
 const request=Buffer.from(JSON.stringify({version:1,trial:'1',plan}));
 const digest=createHash('sha256').update(encodeReadonlyInspection(config,request)).digest('hex');
 const reply='POB2_BUILD_LAB_WIRE_V1\t{"version":1,"trial":"1","files":{}}\n';
 const adapter=harness({inspect:inspect(output(reply)).replace(requestDigest,digest)});
 const transport=createWindowsBuildLabTransport(adapter.options);
 await assert.rejects(transport(Buffer.from('{}')),/BUILD_LAB_WORKER_REQUEST/);
 assert.equal(adapter.calls.length,0);
 await assert.rejects(transport(request),/BUILD_LAB_EXECUTOR_UNAVAILABLE/);
 assert.equal(adapter.calls.at(-1).args.at(-1),'probe-build-lab-v1');
 adapter.overrides.probe=output(probe.replace('POB2_READONLY_CONFIG_V1','POB2_BUILD_LAB_CONFIG_V1'));
 assert.equal(await transport(request),reply);
 assert.equal(adapter.calls.at(-1).args.at(-1),'build-lab-v1');
});

test('experiment host framing and identity are fixed and distinct from the Build Lab route',async()=>{
 const plan={version:1,game:'poe2',profileId:CURRENT_SOURCE_PROFILE.id,
  action:{sourceGroup:1,skillId:'SparkPlayer',weaponSet:1}};
 const wire=experimentTrial(plan,source.trim(),[],[{}]);
 const digest=createHash('sha256').update(encodeReadonlyInspection(config,wire)).digest('hex');
 const rejection='POB2_EXPERIMENT_WIRE_V1\t{"version":1,"status":"REJECTED","reason":"EXPERIMENT_ACTION"}\n';
 const experimentProbe=probe.replace('POB2_READONLY_CONFIG_V1','POB2_EXPERIMENT_CONFIG_V1');
 const f=harness({probe:output(probe.replace('POB2_READONLY_CONFIG_V1','POB2_BUILD_LAB_CONFIG_V1')),
  inspect:inspect(output(rejection)).replace(requestDigest,digest)});
 const exchange=createWindowsExperimentTransport(f.options);
 for(const request of [Buffer.from('{}'),Buffer.alloc(65_537),Buffer.from(JSON.stringify({
  ...JSON.parse(wire),command:'probe-v1',
 }))]){
  await assert.rejects(exchange(request),/POE2_EXPERIMENT_WIRE/);
 }
 assert.equal(f.calls.length,0);
 await assert.rejects(exchange(wire),/POE2_EXPERIMENT_EXECUTOR_UNAVAILABLE/);
 assert.deepEqual(f.calls.map(call=>call.stage),['vm','probe']);
 assert.equal(exchange.status().diagnostic,'CONFIG_IDENTITY_MISMATCH');
 f.overrides.probe=output(experimentProbe);
 assert.deepEqual(await exchange.probe(),{
  projectRevision:config.projectRevision,codeDigest:config.codeDigest,runtimeDigest:config.runtimeDigest,
 });
 const supplied=Buffer.from(wire),pending=exchange(supplied);supplied.fill(32);
 assert.equal(await pending,rejection);
 assert.equal(exchange.status().state,'IDLE');
 assert.deepEqual(f.calls.slice(-3).map(call=>call.stage),['vm','probe','inspect']);
 for(const call of f.calls.filter(call=>call.stage!=='vm')){
  assert.equal(call.args.at(-2),'pobbuildlab@172.19.101.65');
  assert.match(call.args[call.args.indexOf('-i')+1],/[\\/]\.ssh[\\/]pob2-build-lab-host$/);
  assert.equal(call.args.at(-1),call.stage==='probe'?'probe-experiment-v1':call.stage==='refusal'?'probe-experiment-v1 refused':'experiment-v1');
  assert.equal(call.args.includes(source.trim()),false);
 }
 // A well-framed native refusal is a known result, so another trial is allowed.
 assert.equal(await exchange(wire),rejection);
 // Plausible output from the old endpoint proves nothing about this trial.
 f.overrides.inspect=inspect(output('POB2_BUILD_LAB_WIRE_V1\t{"version":1,"trial":"1","files":{}}\n'))
  .replace(requestDigest,digest);
 await assert.rejects(exchange(wire),/INSPECT_CLOSE_UNCONFIRMED/);
 const count=f.calls.length;
 await assert.rejects(exchange(wire),/POB2_ENGINE_QUARANTINED/);
 await assert.rejects(exchange.probe(),/POB2_ENGINE_QUARANTINED/);
 assert.equal(exchange.status().state,'QUARANTINED');
 assert.equal(f.calls.length,count);
});

test('transport is lazy and fixes Windows credentials, command and scrubbed environment',async()=>{
 const f=harness(),exchange=createWindowsReadonlyTransport(f.options);
 assert.equal(f.calls.length,0);assert.equal(exchange.status().state,'NOT_PROBED');
 const supplied=Buffer.from(request),pending=exchange(supplied);supplied.fill(32);
 assert.equal((await pending).toString(),reply);
 assert.deepEqual(f.calls.map(c=>c.stage),['vm','probe','inspect']);
 const [vm,probeCall,inspectCall]=f.calls;
 assert.ok(vm.exe.endsWith('WindowsPowerShell/v1.0/powershell.exe')||vm.exe.endsWith('WindowsPowerShell\\v1.0\\powershell.exe'));
 assert.ok(vm.args.includes('-VmId'));assert.ok(vm.args.includes(config.vmId));assert.ok(vm.args.includes(config.mac));
 for(const c of f.calls){
  assert.equal(c.options.shell,false);assert.equal(c.options.windowsHide,true);
  for(const secret of ['POBLAB_API_TOKEN','NODE_OPTIONS','NODE_PATH','CONTROL_PLANE_API_KEY'])
   assert.equal(Object.hasOwn(c.options.env,secret),false);
  assert(!c.options.env.Path.includes('untrusted'));assert(!c.options.env.PSModulePath.includes('untrusted'));
  assert(!c.args.includes(source));
 }
 for(const c of [probeCall,inspectCall]){
  assert.deepEqual(c.args.slice(0,3),['-F','none','-T']);assert(!c.args.includes('-n'));
  for(const value of ['BatchMode=yes','StrictHostKeyChecking=yes','IdentitiesOnly=yes','IdentityAgent=none',
   'ForwardAgent=no','ForwardX11=no','ClearAllForwardings=yes','PasswordAuthentication=no'])assert(c.args.includes(value));
  assert.equal(c.args.at(-2),'pobreadonly@172.19.101.65');
  assert.match(c.args[c.args.indexOf('-i')+1],/[\\/]\.ssh[\\/]pob2-readonly-host$/);
  assert(!c.args.some(arg=>arg.includes('pobrunner')||arg.includes('pob-ci-host')));
 }
 assert.deepEqual(probeCall.options.stdio,['ignore','pipe','pipe']);
 assert.deepEqual(inspectCall.options.stdio,['pipe','pipe','pipe']);
 assert.deepEqual(exchange.status(),{state:'IDLE',phase:'INSPECT',diagnostic:null,attestation:'LOCAL_TRANSPORT_OBSERVATION'});
});

test('standalone probe accepts no input and reports only the checked immutable identity',async()=>{
 const f=harness(),exchange=createWindowsReadonlyTransport(f.options);
 for(const args of [[request],[null],['inspect-v1']])
  await assert.rejects(exchange.probe(...args),/POB2_PROBE_ARGUMENTS_INVALID/);
 assert.equal(f.calls.length,0);
 const identity=await exchange.probe();
 assert.deepEqual(identity,{projectRevision:config.projectRevision,codeDigest:config.codeDigest,runtimeDigest:config.runtimeDigest});
 assert(Object.isFrozen(identity));assert.throws(()=>{identity.codeDigest='d'.repeat(64);},TypeError);
 assert.deepEqual(f.calls.map(c=>c.stage),['vm','probe','refusal']);
 for(const c of f.calls)assert.deepEqual(c.options.stdio,['ignore','pipe','pipe']);
 assert.deepEqual(exchange.status(),{state:'IDLE',phase:'PROBE',diagnostic:null,attestation:'LOCAL_TRANSPORT_OBSERVATION'});
 // Success is not a future permit: a changed guest must be observed again.
 f.overrides.probe=output(probe.replace(config.codeDigest,'d'.repeat(64)));
 assert.equal(JSON.parse(await exchange(request)).error,'POB2_IMPORT_FAILED');
 assert.deepEqual(f.calls.map(c=>c.stage),['vm','probe','refusal','vm','probe']);
 assert.equal(exchange.status().diagnostic,'CONFIG_IDENTITY_MISMATCH');
 delete f.overrides.probe;
 assert.deepEqual(await exchange.probe(),identity);
 assert.equal(f.calls.filter(c=>c.stage==='inspect').length,0);
});

test('standalone probe refuses a permitted or noisy forbidden-command response',async()=>{
 for(const refusal of [output('unexpected approval'),output('unexpected data')+'process.exit(64);']){
  const f=harness({refusal}),exchange=createWindowsReadonlyTransport(f.options);
  await assert.rejects(exchange.probe(),/POB2_TRANSPORT_FAILED/);
  assert.equal(exchange.status().state,'UNAVAILABLE');
  assert.deepEqual(f.calls.map(c=>c.stage),['vm','probe','refusal']);
 }
});

test('standalone probe shares inspection admission while VM or probe is pending',async()=>{
 for(const heldStage of ['vm','probe']){
  const f=harness(),calls=[];let release,entered,hold=true;
  const ready=new Promise(resolve=>{entered=resolve;});
  f.options.spawnProcess=(_exe,args,options)=>{
   const stage=kind(args),child=new EventEmitter();calls.push(stage);
   child.stdout=new PassThrough();child.stderr=new PassThrough();
   child.stdin=options.stdio[0]==='pipe'?new PassThrough():null;
   child.kill=()=>{queueMicrotask(()=>child.emit('close',null,'SIGKILL'));return true;};
   const complete=()=>{
    if(stage==='refusal'){child.emit('close',64,null);return;}
    child.stdout.write(stage==='vm'?'172.19.101.65\n':stage==='probe'?probe:reply);
    child.emit('close',0,null);
   };
   queueMicrotask(()=>{
    if(stage===heldStage&&hold){hold=false;release=complete;entered();}else complete();
   });
   return child;
  };
  const exchange=createWindowsReadonlyTransport(f.options),pending=exchange.probe();
  await ready;const before=exchange.status(),count=calls.length;
  await assert.rejects(exchange.probe(),/POB2_ENGINE_BUSY/);
  assert.equal(JSON.parse(await exchange(request)).error,'POB2_ENGINE_BUSY');
  assert.deepEqual(exchange.status(),before);assert.equal(calls.length,count);
  release();await pending;
  assert.equal((await exchange(request)).toString(),reply);
  assert.deepEqual(calls,['vm','probe','refusal','vm','probe','inspect']);
 }
});

test('trusted enrollment has exact immutable fields; no caller identity or path selection',()=>{
 const f=harness();
 for(const patch of [{vmId:'invalid'},{mac:'invalid'},{hostKeyAlias:'invalid alias'},{projectRevision:'current'},
  {codeDigest:'b'},{runtimeDigest:'c'},{keyPath:'unapproved'},{account:'pobrunner'}])
  assert.throws(()=>createWindowsReadonlyTransport({...f.options,config:{...config,...patch}}),/POB2_HOST_CONFIG_INVALID/);
 assert.throws(()=>createWindowsReadonlyTransport({...f.options,platform:'linux'}),/POB2_WINDOWS_HOST_REQUIRED/);
 assert.throws(()=>createWindowsReadonlyTransport({...f.options,exists:()=>false}),/POB2_HOST_COMPONENT_MISSING/);
 assert.equal(f.calls.length,0);
});

test('malformed, oversized and extra-field worker requests refuse before VM resolution',async()=>{
 const f=harness(),exchange=createWindowsReadonlyTransport(f.options);
 for(const bytes of [Buffer.from('bad'),Buffer.alloc(65537),Buffer.from([255]),
  Buffer.from(JSON.stringify({...JSON.parse(request),path:'unapproved'}))])
  await assert.rejects(exchange(bytes),/POB2_WORKER_PROTOCOL_INVALID/);
 assert.equal(f.calls.length,0);
});

test('probe requires exact independently enrolled identity before any calculation',async()=>{
 for(const value of [probe.replace(config.codeDigest,'d'.repeat(64)),probe.trim(),probe+'extra\n',
  'POB2_READONLY_CONFIG_V1 unqualified\n']){
  const f=harness({probe:output(value)}),exchange=createWindowsReadonlyTransport(f.options);
  const error=JSON.parse(await exchange(request));
  assert.equal(error.error,'POB2_IMPORT_FAILED');assert.deepEqual(f.calls.map(c=>c.stage),['vm','probe']);
  assert.deepEqual(exchange.status(),{state:'UNAVAILABLE',phase:'PROBE',diagnostic:'CONFIG_IDENTITY_MISMATCH',
   attestation:'LOCAL_TRANSPORT_OBSERVATION'});
 }
 const f=harness(),exchange=createWindowsReadonlyTransport(f.options);
 f.options.config.projectRevision='d'.repeat(40);f.options.config.codeDigest='e'.repeat(64);
 assert.equal((await exchange(request)).toString(),reply);
});

test('actual guest child refuses changed manifest between probe and inspect before runtime creation',
 {skip:process.platform!=='linux'?'Linux manifest ownership fixture':false},async()=>{
 const directory=await realpath(await mkdtemp(join(tmpdir(),'pob2-ssh-identity-test-')));
 const path=join(directory,'runtime.json');
 const enrolled={version:1,projectRevision:config.projectRevision,codeDigest:config.codeDigest,runtimeDigest:config.runtimeDigest};
 const changed={...enrolled,codeDigest:'d'.repeat(64)};
 const load="const guest=await import("+JSON.stringify(new URL('./ssh-readonly-entry.mjs',import.meta.url).href)+
  ");const manifest=await guest.readTrustedGuestManifest("+JSON.stringify(path)+",{ownerUid:process.getuid()});";
 try{
  await writeFile(path,JSON.stringify(enrolled),{mode:0o600});
  // Both children invoke the real guest module and read an ordinary manifest.
  // The first replies with A, then the next process reads the changed B.
  const probeScript="(async()=>{"+load+
   "const reply=await guest.invokeReadonlyGuest({command:'probe-v1',manifest});"+
   "await require('node:fs/promises').writeFile("+JSON.stringify(path)+","+JSON.stringify(JSON.stringify(changed))+");"+
   "process.stdout.write(reply);})().catch(()=>{process.exitCode=70;});";
  const inspectScript="(async()=>{"+load+
   "const input=await guest.readGuestRequest(process.stdin);let calls=0;"+
   "try{await guest.invokeReadonlyGuest({command:'inspect-v1',manifest,input,createRuntime:async()=>{calls++;throw Error('unexpected runtime');}});process.exitCode=67;}"+
   "catch(e){process.exitCode=e?.message==='POB2_GUEST_IDENTITY_MISMATCH'&&calls===0?64:68;}"+
   "})().catch(()=>{process.exitCode=69;});";
  const f=harness({probe:probeScript,inspect:inspectScript});
  const exchange=createWindowsReadonlyTransport(f.options);
  await assert.rejects(exchange(request),{message:'INSPECT_CLOSE_UNCONFIRMED'});
  assert.deepEqual(f.calls.map(c=>c.stage),['vm','probe','inspect']);
  assert.equal(f.calls[1].child.exitCode,0);
  assert.equal(f.calls[2].child.exitCode,64,'guest equality guard must refuse before creating a runtime');
  assert.deepEqual(JSON.parse(await readFile(path,'utf8')),changed);
  assert.equal(exchange.status().state,'QUARANTINED');
  assert.equal(JSON.parse(await exchange(request)).error,'POB2_ENGINE_QUARANTINED');
  assert.equal(f.calls.length,3);
 }finally{await rm(directory,{recursive:true,force:true});}
});

test('known pre-dispatch VM/probe failure stays reusable and exposes no raw diagnostics',async()=>{
 for(const stage of ['vm','probe']){
  const f=harness({[stage]:"process.stderr.write('private synthetic diagnostic');process.exitCode=23;"});
  const importer=createWindowsReadonlyImport(f.options);
  await assert.rejects(importer(source,'code'),e=>e.message==='POB2_IMPORT_FAILED'&&!String(e).includes('private'));
  assert.equal(f.calls.filter(c=>c.stage==='inspect').length,0);
  assert.equal(importer.status().state,'UNAVAILABLE');assert.equal(importer.status().phase,stage.toUpperCase());
  delete f.overrides[stage];
  // The existing adapter intentionally maps a native refusal to its bounded
  // POB2_IMPORT_FAILED. An actual subsequent dispatch proves no quarantine.
  await assert.rejects(importer(source,'code'),/POB2_IMPORT_FAILED/);
  assert.equal(f.calls.filter(c=>c.stage==='inspect').length,1);
  assert.equal(importer.status().state,'IDLE');
 }
});

test('unverified VM address or unexpected resolver stderr never starts SSH',async()=>{
 for(const vm of [output('127.0.0.1\n'),output('172.19.1.2\n172.19.1.3\n'),
  output('172.19.101.65\n')+"process.stderr.write('unexpected');"]){
  const f=harness({vm}),exchange=createWindowsReadonlyTransport(f.options);
  assert.equal(JSON.parse(await exchange(request)).error,'POB2_IMPORT_FAILED');
  assert.equal(f.calls.length,1);assert.equal(exchange.status().diagnostic,'VM_UNVERIFIED');
 }
});

test('actual child failure, stderr and bounded overflow after dispatch quarantine without replay',async()=>{
 for(const script of [inspect("process.stderr.write('private synthetic detail');process.exitCode=5;"),
  inspect(output(reply)+"process.stderr.write('unexpected');"),
  inspect("process.stdout.write('x'.repeat(1024*1024+1));"),inspect('')]){
  const f=harness({inspect:script}),exchange=createWindowsReadonlyTransport(f.options);
  await assert.rejects(exchange(request),e=>e.message==='INSPECT_CLOSE_UNCONFIRMED'&&!String(e).includes('private'));
  assert.equal(exchange.status().state,'QUARANTINED');
  const count=f.calls.length;assert.equal(JSON.parse(await exchange(request)).error,'POB2_ENGINE_QUARANTINED');
  const before=exchange.status();await assert.rejects(exchange.probe(),/POB2_ENGINE_QUARANTINED/);
  assert.deepEqual(exchange.status(),before);
  assert.equal(f.calls.length,count);
 }
});

test('unverified reply and explicit guest quarantine stop only the PoE2 transport',async()=>{
 for(const value of ['bad reply',JSON.stringify({version:1,game:'poe1',status:'ERROR',error:'POB2_IMPORT_FAILED'}),
  JSON.stringify({version:1,game:'poe2',status:'ERROR',error:'POB2_ENGINE_QUARANTINED'})]){
  const f=harness({inspect:inspect(output(value))}),importer=createWindowsReadonlyImport(f.options);
  await assert.rejects(importer(source,'code'),/POB2_ENGINE_QUARANTINED/);
  const count=f.calls.length;await assert.rejects(importer(source,'code'),/POB2_ENGINE_QUARANTINED/);
  assert.equal(f.calls.length,count);assert.equal(importer.status().state,'QUARANTINED');
 }
});

test('fixed absolute inspection deadline bounds a stuck child and preserves local busy isolation',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 for(const confirmClose of [true,false]){
 const calls=[];let entered;
 const inspection=new Promise(resolve=>{entered=resolve;});
 const f=harness();
 f.options.spawnProcess=(_exe,args,options)=>{
  const stage=kind(args),child=new EventEmitter();calls.push(stage);
  child.stdout=new PassThrough();child.stderr=new PassThrough();
  child.stdin=options.stdio[0]==='pipe'?new PassThrough():null;
  child.kill=()=>{if(confirmClose)queueMicrotask(()=>child.emit('close',null,'SIGKILL'));return true;};
  if(stage==='inspect')entered();
  else queueMicrotask(()=>{child.stdout.write(stage==='vm'?'172.19.101.65\n':probe);child.emit('close',0,null);});
  return child;
 };
 const exchange=createWindowsReadonlyTransport(f.options),pending=exchange(request);
 await inspection;
 assert.equal(JSON.parse(await exchange(request)).error,'POB2_ENGINE_BUSY');
 await assert.rejects(exchange.probe(),/POB2_ENGINE_BUSY/);
 assert.equal(calls.length,3);
 t.mock.timers.tick(240000);
 if(!confirmClose)t.mock.timers.tick(5000);
 await assert.rejects(pending,/INSPECT_CLOSE_UNCONFIRMED/);
 assert.equal(exchange.status().diagnostic,confirmClose?'TIMEOUT':'CLOSE_UNCONFIRMED');
 assert.equal(exchange.status().state,'QUARANTINED');
 }
});

test('standalone VM and probe deadlines preserve confirmed versus unconfirmed close',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 for(const heldStage of ['vm','probe'])for(const confirmClose of [true,false]){
  const f=harness(),calls=[];let entered;
  const ready=new Promise(resolve=>{entered=resolve;});
  f.options.spawnProcess=(_exe,args)=>{
   const stage=kind(args),child=new EventEmitter();calls.push(stage);
   child.stdout=new PassThrough();child.stderr=new PassThrough();child.stdin=null;
   child.kill=()=>{if(confirmClose)queueMicrotask(()=>child.emit('close',null,'SIGKILL'));return true;};
   if(stage===heldStage)entered();
   else queueMicrotask(()=>{child.stdout.write('172.19.101.65\n');child.emit('close',0,null);});
   return child;
  };
  const exchange=createWindowsReadonlyTransport(f.options),pending=exchange.probe();
  const rejected=assert.rejects(pending,e=>e.message==='POB2_TRANSPORT_FAILED'&&
   e.diagnostic===(confirmClose?'TIMEOUT':'CLOSE_UNCONFIRMED'));
  await ready;t.mock.timers.tick(heldStage==='vm'?120000:15000);
  if(!confirmClose)t.mock.timers.tick(5000);
  await rejected;
  assert.deepEqual(calls,heldStage==='vm'?['vm']:['vm','probe']);
  assert.deepEqual(exchange.status(),{state:'UNAVAILABLE',phase:heldStage.toUpperCase(),
   diagnostic:confirmClose?'TIMEOUT':'CLOSE_UNCONFIRMED',attestation:'LOCAL_TRANSPORT_OBSERVATION'});
 }
});
