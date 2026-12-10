// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {parseCiDiagnostics,withCiDiagnostics,withVmCiDiagnostics} from '../src/local-ci-diagnostics.mjs';
import {createSshExecutor} from '../src/local-ci-ssh.mjs';
import {createCiService} from '../src/local-ci-queue.mjs';
import {CiNotDispatched} from '../src/local-ci.mjs';
import {createHandler} from '../src/server.mjs';

const revision='a'.repeat(40);
const otherRevision='b'.repeat(40);
const config={vmId:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',mac:'00155D000001',hostKeyAlias:'pob-ci'};
const snapshot=()=>({
  schema:'POB_CI_DIAGNOSTICS_V1',status:'OK',reason:null,scope:'CURRENT_GUEST_SNAPSHOT',
  jobCorrelation:'NOT_ATTESTED',attestation:'DIAGNOSTIC_ONLY',observedUtcMs:1796832000000,
  log:{state:'OBSERVED',bytes:4000,sha256:'c'.repeat(64),truncated:true,
    identity:{source:'RUNNER_HEADER',revision,recipe:'linux-offline'},
    unit:{tests:410,pass:410,fail:0,cancelled:0,skipped:0,todo:0,durationMs:1234.5},
    failures:[{index:1,title:'synthetic fixture',code:'ERR_ASSERTION',details:'bounded detail\n'}],
    signals:['DISK_QUOTA_EXCEEDED'],tail:'tar: Disk quota exceeded\n'},
  processes:{complete:true,truncated:false,readFailures:0,rows:[
    {pid:100,ppid:1,pgid:0,sid:0,state:'S',startTicks:'12345',nspid:[],kind:'NODE'}]},
  storage:{tmp:{totalBytes:100000,availableBytes:50000,freeInodes:100},state:null,quota:'NOT_MEASURED'}
});
const clearLog=(state,bytes=null)=>({state,bytes,sha256:null,truncated:['CHANGED','TOO_LARGE'].includes(state),
  identity:{source:'NONE',revision:null,recipe:null},unit:null,failures:[],signals:[],tail:''});
const encode=value=>JSON.stringify(value);

test('diagnostic validator accepts the bounded observational contract without claiming a job receipt',()=>{
  const input=snapshot();
  assert.deepEqual(parseCiDiagnostics(encode(input)),input);
  const legacy=snapshot();legacy.log.identity={source:'PUBLIC_MARKER',revision,recipe:null};
  assert.deepEqual(parseCiDiagnostics(encode(legacy)).log.identity,legacy.log.identity);
  for(const state of ['MISSING','CHANGED','TOO_LARGE','UNAVAILABLE']){
    const v=snapshot();v.log=clearLog(state,state==='TOO_LARGE'?64*1024*1024+1:null);
    assert.deepEqual(parseCiDiagnostics(encode(v)),v);
  }
  const unavailable={...snapshot(),status:'UNAVAILABLE',reason:'CI_DIAGNOSTICS_UNAVAILABLE',log:null,processes:null,storage:null};
  assert.deepEqual(parseCiDiagnostics(encode(unavailable)),unavailable);
});

test('diagnostic validator independently rejects unknown fields, claims, controls and bounds',()=>{
  const mutations=[
    v=>{v.command='synthetic';},v=>{delete v.attestation;},v=>{v.status='PASS';},
    v=>{v.jobCorrelation='EXACT_JOB';},v=>{v.attestation='CI_PASS';},v=>{v.scope='OTHER';},
    v=>{v.observedUtcMs=Number.MAX_SAFE_INTEGER+1;},v=>{v.reason='private detail';},
    v=>{v.log.extra=true;},v=>{v.log.bytes=64*1024*1024+1;},v=>{v.log.sha256=null;},
    v=>{v.log.identity.recipe='windows-targeted';},v=>{v.log.identity.source='OTHER';},
    v=>{v.log.identity={source:'PUBLIC_MARKER',revision,recipe:'linux-offline'};},
    v=>{v.log.identity={source:'NONE',revision,recipe:null};},
    v=>{v.log.unit.tests=1000001;},v=>{v.log.unit.pass=409;},v=>{v.log.unit.durationMs=86400001;},
    v=>{v.log.unit.durationMs='1';},v=>{v.log.unit.other=1;},
    v=>{v.log.failures[0].index=0;},v=>{v.log.failures[0].title='я'.repeat(257);},v=>{v.log.failures[0].details='x'.repeat(1025);},
    v=>{v.log.failures[0].code='x';},v=>{v.log.failures[0].path='/synthetic';},
    v=>{v.log.failures=Array.from({length:9},()=>v.log.failures[0]);},
    v=>{v.log.tail='x'.repeat(8193);},v=>{v.log.tail='\u001b[31m';},
    v=>{v.log.tail='\ud800';},v=>{v.log.signals=['DISK_QUOTA_EXCEEDED','DISK_QUOTA_EXCEEDED'];},
    v=>{v.log.signals=['OTHER'];},v=>{v.processes.rows[0].argv='synthetic';},
    v=>{v.processes.rows[0].pid=0;},v=>{v.processes.rows[0].pid=2147483648;},
    v=>{v.processes.rows[0].pgid=2147483648;},v=>{v.processes.rows[0].nspid=[0];},
    v=>{v.processes.rows[0].nspid=[2147483648];},
    v=>{v.processes.rows[0].nspid=Array(17).fill(1);},v=>{v.processes.rows[0].state='SS';},
    v=>{v.processes.rows[0].startTicks='1'.repeat(25);},v=>{v.processes.rows[0].kind='ARBITRARY';},
    v=>{v.processes.rows.push({...v.processes.rows[0]});},v=>{v.processes.readFailures=32769;},
    v=>{v.processes.truncated=true;},v=>{v.processes.readFailures=1;},
    v=>{v.processes.rows=Array.from({length:33},(_,i)=>({...v.processes.rows[0],pid:i+1}));},
    v=>{v.storage.quota='VERIFIED';},v=>{v.storage.tmp.availableBytes=100001;},
    v=>{v.storage.tmp.path='/synthetic';},v=>{v.storage.state={totalBytes:-1,availableBytes:0,freeInodes:0};},
    v=>{v.status='UNAVAILABLE';v.reason='CI_DIAGNOSTICS_UNAVAILABLE';}
  ];
  for(const [index,change] of mutations.entries()){
    const v=snapshot();change(v);
    assert.throws(()=>parseCiDiagnostics(encode(v)),/CI_DIAGNOSTICS_INVALID/,'mutation '+index);
  }
  for(const raw of [null,'null','[]','{}',encode(snapshot())+'\n{}',' '.repeat(32769),'{'])
    assert.throws(()=>parseCiDiagnostics(raw),/CI_DIAGNOSTICS_INVALID/);
});

test('changed log discards every log-derived value while independent sections remain observable',()=>{
  const changed=snapshot();changed.log=clearLog('CHANGED',4096);
  assert.deepEqual(parseCiDiagnostics(encode(changed)).processes,changed.processes);
  for(const field of ['identity','unit','failures','signals','tail','sha256']){
    const v=structuredClone(changed);v.log[field]=snapshot().log[field];
    assert.throws(()=>parseCiDiagnostics(encode(v)),/CI_DIAGNOSTICS_INVALID/,field);
  }
  changed.log.truncated=false;
  assert.throws(()=>parseCiDiagnostics(encode(changed)),/CI_DIAGNOSTICS_INVALID/);
});

test('optional diagnostics preserve absent/default results and decline ineligible observations without dispatch',async()=>{
  let calls=0;
  const readDiagnostics=async()=>{calls++;return encode(snapshot());};
  const failed={status:'OK',job:{state:'FAIL',recipe:'linux-offline',evidence:{stage:'unit',exitCode:1}}};
  assert.equal(await withCiDiagnostics(failed),failed);
  for(const input of [{status:'NOT_FOUND'},{status:'REFUSED',reason:'REQUEST_SCHEMA'},
    ...['QUEUED','CLAIMED','PASS'].map(state=>({status:'OK',job:{state,recipe:'linux-offline'}})),
    {status:'OK',job:{state:'FAIL',recipe:'windows-targeted'}}])
    assert.equal(await withCiDiagnostics(input,{readDiagnostics,isCurrent:()=>true}),input);
  const before=structuredClone(failed);
  for(const input of [failed,{...failed,superseded_by:'other'}]){
    const result=await withCiDiagnostics(input,{readDiagnostics,isCurrent:()=>false});
    assert.equal(result.diagnostics.reason,'NOT_LATEST_ATTEMPT');
    assert.equal(result.job,input.job);
  }
  assert.equal(calls,0);assert.deepEqual(failed,before);
});

test('diagnostic observation checks the captured row before and after await and never alters evidence',async()=>{
  const input=Object.freeze({status:'OK',job:Object.freeze({state:'UNVERIFIED',recipe:'linux-offline',evidence:Object.freeze({stage:'transport_or_evidence'})})});
  let checks=0,reads=0;
  const result=await withCiDiagnostics(input,{isCurrent:()=>{checks++;return true;},readDiagnostics:async(...args)=>{
    assert.equal(args.length,0);reads++;return encode(snapshot());
  }});
  assert.equal(reads,1);assert.equal(checks,2);assert.equal(result.job,input.job);
  assert.equal(result.diagnostics.jobCorrelation,'NOT_ATTESTED');
  let current=true;
  const raced=await withCiDiagnostics(input,{isCurrent:()=>current,readDiagnostics:async()=>{current=false;return encode(snapshot());}});
  assert.deepEqual(raced.diagnostics,{status:'UNAVAILABLE',reason:'NOT_LATEST_ATTEMPT',scope:'CURRENT_GUEST_SNAPSHOT',jobCorrelation:'NOT_ATTESTED',attestation:'DIAGNOSTIC_ONLY'});
  for(const [message,reason] of [['private detail','CI_DIAGNOSTICS_UNAVAILABLE'],['CI_VM_NOT_RUNNING','CI_VM_NOT_RUNNING'],['CI_SSH_TIMEOUT','CI_SSH_TIMEOUT']]){
    const failed=await withCiDiagnostics(input,{isCurrent:()=>true,readDiagnostics:async()=>{throw Error(message);}});
    assert.equal(failed.diagnostics.reason,reason);assert.equal(failed.job,input.job);
    assert.equal(Object.hasOwn(failed.diagnostics,'observedUtcMs'),false);
  }
  const malformed=await withCiDiagnostics(input,{isCurrent:()=>true,readDiagnostics:async()=>'{private'});
  assert.equal(malformed.diagnostics.reason,'CI_DIAGNOSTICS_INVALID');
});

function transportOptions(extra={}){
  return {platform:'win32',env:{SystemRoot:'C:/Windows',USERPROFILE:'C:/Users/fixture',POBLAB_API_TOKEN:'private',SSH_AUTH_SOCK:'private'},
    read:()=>encode({...config,readDiagnosticsEnabled:true}),exists:()=>true,...extra};
}
test('diagnostic transport uses only the fixed no-start resolver and fixed no-argument SSH command',async()=>{
  const calls=[];
  const execute=createSshExecutor(transportOptions({run:async(file,args,options)=>{
    calls.push({file,args,options});return {stdout:calls.length===1?'172.20.1.5\n':encode(snapshot())};
  }}));
  assert.equal(execute.readDiagnosticsEnabled,true);
  assert.deepEqual(parseCiDiagnostics(await execute.diagnostics()),snapshot());
  assert.equal(calls.length,2);
  assert.deepEqual(calls[0].args.slice(-5),['-VmId',config.vmId,'-Mac',config.mac,'-NoStart']);
  assert.equal(calls[0].options.timeout,20000);
  assert.equal(calls[1].args.at(-1),'diagnostics-v1');
  assert.deepEqual(calls[1].args.slice(0,4),['-F','none','-T','-n']);
  for(const option of ['StrictHostKeyChecking=yes','ClearAllForwardings=yes','IdentityAgent=none','BatchMode=yes'])
    assert.ok(calls[1].args.includes(option));
  assert.equal(calls[1].options.timeout,15000);assert.equal(calls[1].options.maxBuffer,32768);
  assert.equal(calls[1].options.env.POBLAB_API_TOKEN,undefined);assert.equal(calls[1].options.env.SSH_AUTH_SOCK,undefined);
  assert.ok(!calls.some(c=>c.args.includes('probe')||c.args.includes('run')));
  await assert.rejects(execute.diagnostics('linux-offline'),/CI_DIAGNOSTICS_REQUEST_INVALID/);
  assert.equal(calls.length,2);
});

test('diagnostic enrollment is explicit and unavailable VM or SSH paths remain bounded',async()=>{
  for(const flag of [undefined,false,'true',1]){
    let calls=0;
    const execute=createSshExecutor(transportOptions({read:()=>encode({...config,readDiagnosticsEnabled:flag}),run:async()=>{calls++;}}));
    assert.equal(execute.readDiagnosticsEnabled,false);
    await assert.rejects(execute.diagnostics(),/CI_DIAGNOSTICS_DISABLED/);assert.equal(calls,0);
  }
  for(const [stage,error,expected] of [
    ['vm',{stderr:'VM_NOT_RUNNING private detail'},'CI_VM_NOT_RUNNING'],
    ['vm',{stderr:'VM_IDENTITY_CHANGED private detail'},'CI_VM_IDENTITY_CHANGED'],
    ['vm',{killed:true,stderr:'private detail'},'CI_VM_TIMEOUT'],
    ['ssh',{killed:true,stderr:'private detail'},'CI_SSH_TIMEOUT'],
    ['ssh',{stderr:'Permission denied (publickey). private detail'},'CI_SSH_AUTH_FAILED'],
    ['ssh',{stderr:'unknown fixed command'},'CI_DIAGNOSTICS_TRANSPORT_UNAVAILABLE']]){
    let calls=0;
    const execute=createSshExecutor(transportOptions({run:async()=>{
      calls++;if(stage==='ssh'&&calls===1)return {stdout:'172.20.1.5'};
      throw Object.assign(Error('private detail'),error);
    }}));
    await assert.rejects(execute.diagnostics(),e=>e.message===expected);
    assert.equal(calls,stage==='vm'?1:2);
  }
  const bad=createSshExecutor(transportOptions({run:async()=>({stdout:'127.0.0.1'})}));
  await assert.rejects(bad.diagnostics(),/CI_ADDRESS_INVALID/);
});

test('latest-attempt lookup is read-only and rejects older, archived or tied observations',async t=>{
  const db=new DatabaseSync(':memory:');let clock=1;
  const ci=createCiService({db,now:()=>clock++,adapters:{'linux-offline':async sha=>`POB_CI_RESULT\t${sha}\tunit\t1`}});
  t.after(async()=>{await ci.idle();db.close();});
  const first=ci.submit({recipe:'linux-offline',revision}).job;
  await ci.idle();const firstResult=ci.result(first.job_id);
  const changes=()=>db.prepare('SELECT total_changes() AS n').get().n;
  const before=changes();assert.equal(ci.isLatestAttempt(firstResult.job),true);assert.equal(changes(),before);
  assert.equal(db.prepare("SELECT count(*) AS n FROM sqlite_schema WHERE name='pob_ci_attempt_history'").get().n,0);
  const second=ci.submit({recipe:'linux-offline',revision:otherRevision}).job;
  await ci.idle();const secondResult=ci.result(second.job_id);
  assert.equal(ci.isLatestAttempt(firstResult.job),false);assert.equal(ci.isLatestAttempt(secondResult.job),true);
  const retry=ci.submit({recipe:'linux-offline',revision:otherRevision,retry_job_id:second.job_id}).job;
  assert.equal(ci.isLatestAttempt(secondResult.job),false);
  await ci.idle();assert.equal(ci.isLatestAttempt(ci.result(retry.job_id).job),true);
  assert.equal(ci.isLatestAttempt(ci.result(second.job_id).job),false);
  const latest=ci.result(retry.job_id).job;
  db.prepare('UPDATE pob_ci_jobs SET submitted=? WHERE id=?').run(latest.submitted_utc_ms,first.job_id);
  assert.equal(ci.isLatestAttempt(latest),false);
});

test('same-id automatic preflight retry invalidates the captured diagnostic row',async t=>{
  const db=new DatabaseSync(':memory:');let clock=1,calls=0,release;
  const ci=createCiService({db,now:()=>clock++,adapters:{'linux-offline':async sha=>{
    if(++calls===1)throw new CiNotDispatched('CI_VM_NOT_RUNNING');
    await new Promise(r=>{release=r;});return `POB_CI_RESULT\t${sha}\tunit-complete\t0`;
  }}});
  t.after(async()=>{release?.();await ci.idle();db.close();});
  const first=ci.submit({recipe:'linux-offline',revision}).job;await ci.idle();
  const captured=ci.result(first.job_id).job;
  assert.equal(ci.isLatestAttempt(captured),true);
  const retry=ci.submit({recipe:'linux-offline',revision}).job;
  assert.equal(retry.job_id,first.job_id);assert.equal(ci.isLatestAttempt(captured),false);
  await new Promise(setImmediate);release();await ci.idle();
  assert.equal(ci.isLatestAttempt(captured),false);
});

test('managed VM CI observes only the latest stable PoB Linux task and withholds predecessor logs while queued',async()=>{
  const task={name:'campaign',recipe:'linux-poe2-public-campaign',profile:'linux',state:'QUEUED',
    reason:'WAITING_FOR_SUPERVISOR',started_utc_ms:1,finished_utc_ms:null,job_id:null};
  const scope={status:'OK',backend:'vm-ci',project:'pob'};
  const run={run_id:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',revision,tasks:[task]};
  const result={...scope,run};
  let attempts=[structuredClone(run)],activeTasks=[],truncated=false,reads=0;
  const readStatus=()=>({...scope,attempts,active_tasks:activeTasks,active_tasks_truncated:truncated});
  const readDiagnostics=async(...args)=>{
    assert.deepEqual(args,[]);
    reads++;
    const report=snapshot();
    report.log.identity={source:'RUNNER_HEADER',revision,recipe:task.recipe};
    return encode(report);
  };
  const options={readStatus,readDiagnostics};
  assert.equal(await withVmCiDiagnostics(result,{readStatus}),result);
  const observed=await withVmCiDiagnostics(result,options);
  assert.deepEqual(observed.run,run);
  assert.equal(observed.diagnostics.status,'OK');
  assert.equal(observed.diagnostics.log,null);
  assert.equal(observed.diagnostics.jobCorrelation,'NOT_ATTESTED');
  assert.equal(reads,1);
  attempts[0].tasks[0].started_utc_ms=2;
  assert.equal((await withVmCiDiagnostics(result,options)).diagnostics.reason,'NOT_LATEST_ATTEMPT');
  assert.equal(reads,1);
  attempts=[structuredClone(run)];
  const raced=await withVmCiDiagnostics(result,{readStatus,readDiagnostics:async()=>{
    attempts[0].tasks.push({name:'r1',profile:'linux',state:'RUNNING'});
    return encode(snapshot());
  }});
  assert.equal(raced.diagnostics.reason,'NOT_LATEST_ATTEMPT');
  const failed={...task,state:'FAIL',reason:'PROCESS_FAILED',finished_utc_ms:2,evidence_status:'VERIFIED_CONTRACT'};
  const complete={name:'r1',profile:'linux',recipe:'linux-poe2-engine',state:'PASS',finished_utc_ms:3};
  const oldFailure={...result,run:{...run,tasks:[failed,complete]}};
  attempts=[oldFailure.run];
  assert.equal(await withVmCiDiagnostics(oldFailure,options),oldFailure);
  const latestFailure={...result,run:{...run,tasks:[{...complete,finished_utc_ms:1},failed]}};
  attempts=[latestFailure.run];
  assert.equal((await withVmCiDiagnostics(latestFailure,options)).diagnostics.log.state,'OBSERVED');
  assert.equal(reads,2);
  activeTasks=[{name:'other',profile:'linux',state:'UNKNOWN'}];
  assert.equal((await withVmCiDiagnostics(latestFailure,options)).diagnostics.log,null);
  activeTasks=[];
  truncated=true;
  assert.equal((await withVmCiDiagnostics(latestFailure,options)).diagnostics.log,null);
  truncated=false;
  const wrongLog=await withVmCiDiagnostics(latestFailure,{readStatus,readDiagnostics:async()=>{
    const report=snapshot();
    report.log.identity={source:'RUNNER_HEADER',revision:otherRevision,recipe:task.recipe};
    return encode(report);
  }});
  assert.equal(wrongLog.diagnostics.log,null);
  const unverified={...result,run:{...run,tasks:[{...failed,state:'UNVERIFIED',evidence_status:'UNVERIFIED'}]}};
  attempts=[unverified.run];
  const fromUncertain=await withVmCiDiagnostics(unverified,options);
  assert.equal(fromUncertain.diagnostics.status,'OK');
  assert.equal(fromUncertain.diagnostics.log,null);
});

test('existing authenticated get_ci_result adds only optional diagnostics and retains strict inputs and persisted evidence',async t=>{
  const token='x'.repeat(32),db=new DatabaseSync(':memory:');let clock=1,reads=0,readError=null;
  const ci=createCiService({db,now:()=>clock++,adapters:{'linux-offline':async sha=>`POB_CI_RESULT\t${sha}\tunit\t1`}});
  const server=http.createServer(createHandler({lab:{status:()=>({ok:true})},token,localCi:ci,localCiDiagnostics:async()=>{
    reads++;if(readError)throw Error(readError);return encode(snapshot());
  }}));
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));await ci.idle();db.close();});
  const rpc=async(method,params)=>{
    const r=await fetch('http://127.0.0.1:'+server.address().port+'/mcp',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:encode({jsonrpc:'2.0',id:1,method,params})});
    return r.json();
  };
  const call=async(name,args={})=>JSON.parse((await rpc('tools/call',{name,arguments:args})).result.content[0].text);
  const listed=await rpc('tools/list',{});
  assert.deepEqual(listed.result.tools.map(v=>v.name),['pob_status','pob_list_builds','pob_inspect_build','get_ci_status','get_ci_result','submit_ci_job']);
  assert.deepEqual(listed.result.tools.find(v=>v.name==='get_ci_result').inputSchema.required,['job_id']);
  await call('get_ci_status');await call('pob_status');assert.equal(reads,0);
  const first=(await call('submit_ci_job',{recipe:'linux-offline',revision})).job;await ci.idle();
  const stored=ci.result(first.job_id);
  const observed=await call('get_ci_result',{job_id:first.job_id});
  assert.equal(observed.diagnostics.status,'OK');assert.deepEqual(observed.job,stored.job);
  assert.deepEqual(ci.result(first.job_id),stored);assert.equal(reads,1);
  assert.equal((await rpc('tools/call',{name:'get_ci_result',arguments:{job_id:first.job_id,path:'synthetic'}})).error.code,-32602);
  assert.equal(reads,1);
  assert.equal((await call('get_ci_result',{job_id:'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'})).status,'NOT_FOUND');
  assert.equal(reads,1);
  readError='private error path';
  const unavailable=await call('get_ci_result',{job_id:first.job_id});
  assert.equal(unavailable.diagnostics.reason,'CI_DIAGNOSTICS_UNAVAILABLE');assert.deepEqual(unavailable.job,stored.job);
  const second=(await call('submit_ci_job',{recipe:'linux-offline',revision:otherRevision})).job;await ci.idle();
  const before=reads;
  assert.equal((await call('get_ci_result',{job_id:first.job_id})).diagnostics.reason,'NOT_LATEST_ATTEMPT');
  assert.equal(reads,before);
  const retry=(await call('submit_ci_job',{recipe:'linux-offline',revision:otherRevision,retry_job_id:second.job_id})).job;await ci.idle();
  const archived=await call('get_ci_result',{job_id:second.job_id});
  assert.equal(archived.superseded_by,retry.job_id);assert.equal(archived.diagnostics.reason,'NOT_LATEST_ATTEMPT');
  assert.equal(reads,before);
});
