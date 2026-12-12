// SPDX-License-Identifier: GPL-3.0-only
// Fixed child/clock fixtures only: no Windows resolver, SSH, VM, owner config,
// native calculation, installed launcher or activation is exercised here.
import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {preflightWindowsReadonlyHost} from './readonly-host-preflight.mjs';

const config={vmId:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',mac:'00155D000001',hostKeyAlias:'pob-ci',
 projectRevision:'a'.repeat(40),codeDigest:'b'.repeat(64),runtimeDigest:'c'.repeat(64)};
const identity={projectRevision:config.projectRevision,codeDigest:config.codeDigest,runtimeDigest:config.runtimeDigest};
const expected='POB2_READONLY_CONFIG_V1 '+config.projectRevision+' '+config.codeDigest+' '+config.runtimeDigest+'\n';
function kind(args){
 const command=args.at(-1);
 if(command==='probe-v1 refused')return 'refusal';
 if(command==='probe-v1')return 'probe';
 if(command==='inspect-v1')return 'inspect';
 return 'vm';
}
function fixture(overrides={}){
 const calls=[];
 const options={config:{...config},platform:'win32',env:{SystemRoot:'C:/Windows',USERPROFILE:'C:/Users/fixture'},
  project:process.cwd(),exists:()=>true,spawnProcess:(_exe,args,options)=>{
   const stage=kind(args),child=new EventEmitter();calls.push({stage,args,options});
   child.stdout=new PassThrough();child.stderr=new PassThrough();child.stdin=null;
   child.kill=()=>{queueMicrotask(()=>child.emit('close',null,'SIGKILL'));return true;};
   queueMicrotask(()=>{
    const r=overrides[stage]??(stage==='refusal'?{code:64}:{stdout:stage==='vm'?'172.19.101.65\n':expected});
    if(r.stdout)child.stdout.write(r.stdout);
    if(r.stderr)child.stderr.write(r.stderr);
    child.emit('close',r.code??0,null);
   });
   return child;
  }};
 return {calls,options};
}
function verifyResult(actual,expected){
 assert(Number.isSafeInteger(actual.elapsedMs)&&actual.elapsedMs>=0);
 assert(Object.isFrozen(actual));
 assert.deepEqual({...actual,elapsedMs:0},{version:1,game:'poe2',status:expected.status,
  phase:expected.phase,reason:expected.reason,identity:expected.identity??null,
  calculationDispatched:false,attestation:'CONFIG_IDENTITY_ONLY',elapsedMs:0});
}

test('aggregate preflight reports configuration match without an inspection or readiness claim',async()=>{
 const f=fixture();assert.equal(f.calls.length,0);
 const result=await preflightWindowsReadonlyHost(f.options);
 verifyResult(result,{status:'CONFIG_MATCH',phase:'PROBE',reason:null,identity});
 assert(Object.isFrozen(result.identity));
 assert.deepEqual(f.calls.map(c=>c.stage),['vm','probe','refusal']);
 for(const c of f.calls)assert.deepEqual(c.options.stdio,['ignore','pipe','pipe']);
 assert(!JSON.stringify(result).includes('172.19.101.65'));
 assert(!JSON.stringify(result).includes(config.vmId));
 assert(!JSON.stringify(result).includes(config.mac));
});

test('aggregate host refusals launch no child and unexpected errors remain unverified and bounded',async()=>{
 const cases=[
  [{platform:'linux'},'REFUSED','POB2_WINDOWS_HOST_REQUIRED'],
  [{config:{...config,command:'unapproved'}},'REFUSED','POB2_HOST_CONFIG_INVALID'],
  [{exists:()=>false},'REFUSED','POB2_HOST_COMPONENT_MISSING']
 ];
 for(const [patch,status,reason]of cases){
  const f=fixture();Object.assign(f.options,patch);
  verifyResult(await preflightWindowsReadonlyHost(f.options),{status,phase:'HOST',reason});
  assert.equal(f.calls.length,0);
 }
 const f=fixture();
 Object.defineProperty(f.options,'config',{get(){throw Error('private synthetic detail');}});
 const result=await preflightWindowsReadonlyHost(f.options);
 verifyResult(result,{status:'UNVERIFIED',phase:'HOST',reason:'TRANSPORT_UNVERIFIED'});
 assert.equal(f.calls.length,0);assert(!JSON.stringify(result).includes('private synthetic'));
});

test('aggregate rejects closed VM and manifest failures without echoing remote data or running inspect',async()=>{
 const cases=[
  [{vm:{stdout:'127.0.0.1\n'}},'VM','VM_UNVERIFIED'],
  [{vm:{stdout:'172.19.101.65\n',stderr:'private synthetic detail'}},'VM','VM_UNVERIFIED'],
  [{vm:{code:23,stderr:'private synthetic detail'}},'VM','NONZERO_EXIT'],
  [{probe:{stdout:expected.replace(config.codeDigest,'d'.repeat(64))}},'PROBE','CONFIG_IDENTITY_MISMATCH'],
  [{probe:{stdout:expected+'extra\n'}},'PROBE','CONFIG_IDENTITY_MISMATCH'],
  [{probe:{stdout:expected.trim()}},'PROBE','CONFIG_IDENTITY_MISMATCH'],
  [{probe:{stdout:expected,stderr:'private synthetic detail'}},'PROBE','CONFIG_IDENTITY_MISMATCH'],
  [{probe:{code:23,stderr:'private synthetic detail'}},'PROBE','NONZERO_EXIT'],
  [{probe:{stdout:'x'.repeat(16385)}},'PROBE','OUTPUT_LIMIT']
 ];
 for(const [overrides,phase,reason]of cases){
  const f=fixture(overrides),result=await preflightWindowsReadonlyHost(f.options);
  verifyResult(result,{status:'REFUSED',phase,reason});
  assert.deepEqual(f.calls.map(c=>c.stage),phase==='VM'?['vm']:['vm','probe']);
  assert(!JSON.stringify(result).includes('private synthetic'));
 }
});

test('aggregate reports unknown child closure separately from a confirmed timeout',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 for(const heldStage of ['vm','probe'])for(const confirmClose of [true,false]){
  const f=fixture();let entered;
  const ready=new Promise(resolve=>{entered=resolve;});
  f.options.spawnProcess=(_exe,args,options)=>{
   const stage=kind(args),child=new EventEmitter();f.calls.push({stage,args,options});
   child.stdout=new PassThrough();child.stderr=new PassThrough();child.stdin=null;
   child.kill=()=>{if(confirmClose)queueMicrotask(()=>child.emit('close',null,'SIGKILL'));return true;};
   if(stage===heldStage)entered();
   else queueMicrotask(()=>{child.stdout.write('172.19.101.65\n');child.emit('close',0,null);});
   return child;
  };
  const pending=preflightWindowsReadonlyHost(f.options);
  await ready;t.mock.timers.tick(heldStage==='vm'?120000:15000);
  if(!confirmClose)t.mock.timers.tick(5000);
  verifyResult(await pending,{status:confirmClose?'REFUSED':'UNVERIFIED',phase:heldStage.toUpperCase(),
   reason:confirmClose?'TIMEOUT':'CLOSE_UNCONFIRMED'});
  assert.deepEqual(f.calls.map(c=>c.stage),heldStage==='vm'?['vm']:['vm','probe']);
 }
});
