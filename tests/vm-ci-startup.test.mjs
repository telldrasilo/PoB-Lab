// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {writeFileSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID,createHash} from 'node:crypto';
import {createPrivateScratch} from '../src/private-directory.mjs';
import {readVmCiBinding,validateVmCiBinding,pinVmCiGit} from '../src/vm-ci-files.mjs';
import {prepareVmCiStartup} from '../src/vm-ci-startup.mjs';
import {createVmCiService,createLegacyCiHistory} from '../src/vm-ci-service.mjs';
import {DatabaseSync} from 'node:sqlite';
import http from 'node:http';
import {createHandler} from '../src/server.mjs';

async function scratch(t){
  const root=await createPrivateScratch(tmpdir(),'pob-vm-startup-');
  t.after(()=>rmSync(root,{recursive:true,force:true}));return root;
}
const binding=root=>({version:1,registrationId:randomUUID(),sourceRoot:join(root,'source'),
 gitExecutable:join(root,'git'),gitSha256:'a'.repeat(64),autoSync:true});

test('private binding is exact and optional; broken enrollment never enables legacy dispatch',async t=>{
  const root=await scratch(t);
  assert.equal(await readVmCiBinding(root),null);
  const b=binding(root),file=join(root,'vm-ci.json');
  writeFileSync(file,JSON.stringify(b),{mode:0o600});
  assert.deepEqual(await readVmCiBinding(root),{...b,ref:'refs/heads/research/poe2-engine'});
  writeFileSync(file,JSON.stringify({...b,command:'not accepted'}));
  await assert.rejects(readVmCiBinding(root),/VM_CI_BINDING_UNVERIFIED/);
  let constructed=0;
  const startup=await prepareVmCiStartup({readBinding:()=>readVmCiBinding(root),compose:()=>{constructed++;}});
  assert.equal(startup.mode,'VM_CI');assert.equal(constructed,0);
  assert.equal(startup.service.status().status,'UNAVAILABLE');
  assert.equal(startup.service.submit({}).status,'REFUSED');
});
test('absent VM enrollment preserves legacy selection without starting new work',async()=>{
  let constructed=0;
  const result=await prepareVmCiStartup({readBinding:async()=>null,compose:()=>{constructed++;}});
  assert.equal(result.mode,'LEGACY');assert.equal(result.service,null);
  result.start();result.stop();assert.equal(constructed,0);
});
test('binding rejects arbitrary branch, relative roots, non-UUID id and invalid digests',async t=>{
  const root=await scratch(t),b=binding(root);
  for(const invalid of [{...b,ref:'main'},{...b,sourceRoot:'relative'},{...b,registrationId:'pob'},
    {...b,gitSha256:'A'.repeat(64)},{...b,autoSync:'true'},{...b,sourceRoot:root+'\n'}]){
    assert.throws(()=>validateVmCiBinding(invalid),/VM_CI_BINDING_UNVERIFIED/);
  }
});
test('pinned Git is checked before use and replacement is detected',async t=>{
  const root=await scratch(t),path=join(root,'git-fixture');
  writeFileSync(path,'pinned fixture executable',{mode:0o600});
  const sha=createHash('sha256').update(readFileSync(path)).digest('hex');
  const verify=pinVmCiGit(path,sha);verify();
  assert.throws(()=>pinVmCiGit(path,'0'.repeat(64)),/VM_CI_BINDING_UNVERIFIED/);
  writeFileSync(path,'replaced executable');
  assert.throws(verify,/VM_CI_BINDING_UNVERIFIED/);
});
test('legacy history is read-only, retains UUID/revision/state, and never exposes raw evidence',async t=>{
  const root=await scratch(t),path=join(root,'ci.sqlite'),db=new DatabaseSync(path),id=randomUUID(),old=randomUUID();
  db.exec('CREATE TABLE pob_ci_jobs(id TEXT,recipe TEXT,revision TEXT,state TEXT,submitted INTEGER,claimed INTEGER,finished INTEGER,reason TEXT,evidence TEXT); CREATE TABLE pob_ci_attempt_history(sequence INTEGER,job_id TEXT,next_job_id TEXT,receipt TEXT)');
  db.prepare('INSERT INTO pob_ci_jobs VALUES(?,?,?,?,?,?,?,?,?)').run(id,'linux-offline','a'.repeat(40),'FAIL',1,2,3,'private path','private secret');
  db.prepare('INSERT INTO pob_ci_attempt_history VALUES(1,?,?,?)').run(old,id,JSON.stringify({
    job_id:old,recipe:'linux-offline',revision:'a'.repeat(40),state:'FAIL',submitted_utc_ms:1,claimed_utc_ms:2,finished_utc_ms:3,
    reason:'private secret',evidence:{log:'private secret'}
  }));db.close();
  const before=readFileSync(path),history=createLegacyCiHistory(path);
  assert.equal(history.result(id).job.state,'FAIL');
  assert.equal(history.result(old).superseded_by,id);
  assert.equal(history.result(randomUUID()).status,'NOT_FOUND');
  assert.equal(JSON.stringify(history.result(old)).includes('private secret'),false);
  assert.deepEqual(readFileSync(path),before);
});
test('existing MCP tool names route VM status/run, reject legacy submit and keep calculations working',async t=>{
  const id=randomUUID(),token='v'.repeat(32);
  let reads=0,ticks=0;
  const reader={status:()=>{reads++;return {status:'OK',backend:'vm-ci',attempts:[{run_id:id,revision:'a'.repeat(40),state:'PASS'}]};},
    result:run=>run===id?{status:'OK',backend:'vm-ci',run:{run_id:id,state:'PASS'}}:{status:'NOT_FOUND'}};
  const service=createVmCiService({reader,sync:{status:()=>({state:'UP_TO_DATE'}),tick(){ticks++;}}});
  const server=http.createServer(createHandler({lab:{status:()=>({status:'gateway_ready'})},token,localCi:service}));
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  t.after(()=>{server.closeAllConnections();server.close();});
  const call=async(name,args={},authorized=true)=>{
    const response=await fetch('http://127.0.0.1:'+server.address().port+'/mcp',{method:'POST',
      headers:{'Content-Type':'application/json',...(authorized?{Authorization:'Bearer '+token}:{})},
      body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})});
    const body=await response.json();
    return {http:response.status,body,value:body.result?.content?.[0]&&JSON.parse(body.result.content[0].text)};
  };
  assert.equal((await call('get_ci_status')).value.backend,'vm-ci');
  assert.equal((await call('get_ci_result',{job_id:id})).value.run.run_id,id);
  assert.equal((await call('get_ci_result',{job_id:randomUUID()})).value.status,'NOT_FOUND');
  assert.equal((await call('submit_ci_job',{recipe:'linux-poe2-engine',revision:'a'.repeat(40)})).value.reason,'VM_CI_AUTOMATIC_SOURCE_WATCH');
  assert.equal((await call('get_ci_status',{dbPath:'/secret'})).body.error.code,-32602);
  assert.equal((await call('get_ci_status',{},false)).http,401);
  assert.equal((await call('pob_status')).value.status,'gateway_ready');
  assert.equal(reads,1);assert.equal(ticks,0);
});
test('latest managed PASS can read the verified guest snapshot without attaching an unrelated log',async t=>{
  const id=randomUUID(),token='v'.repeat(32);
  const task={name:'r1',recipe:'linux-poe2-engine',profile:'linux',state:'PASS',reason:'VERIFIED_STAGES',
    started_utc_ms:1,finished_utc_ms:2,job_id:randomUUID(),evidence_status:'VERIFIED_CONTRACT'};
  const run={run_id:id,revision:'a'.repeat(40),state:'PASS',tasks:[task]};
  const scope={status:'OK',backend:'vm-ci',project:'pob'};
  const localCi={result:()=>({...scope,run}),status:()=>({...scope,attempts:[run],
    active_tasks:[],active_tasks_truncated:false})};
  let reads=0;
  const localCiDiagnostics=async(...args)=>{
    assert.deepEqual(args,[]);reads++;
    return JSON.stringify({schema:'POB_CI_DIAGNOSTICS_V1',status:'OK',reason:null,
      scope:'CURRENT_GUEST_SNAPSHOT',jobCorrelation:'NOT_ATTESTED',attestation:'DIAGNOSTIC_ONLY',
      observedUtcMs:1,log:{state:'MISSING',bytes:null,sha256:null,truncated:false,
        identity:{source:'NONE',revision:null,recipe:null},unit:null,failures:[],signals:[],tail:''},
      processes:{complete:true,truncated:false,readFailures:0,rows:[]},
      storage:{tmp:{totalBytes:10,availableBytes:4,freeInodes:1},state:null,quota:'NOT_MEASURED'}});
  };
  const server=http.createServer(createHandler({lab:{status:()=>({status:'gateway_ready'})},token,localCi,
    localCiDiagnostics}));
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  t.after(()=>{server.closeAllConnections();server.close();});
  const response=await fetch('http://127.0.0.1:'+server.address().port+'/mcp',{method:'POST',
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
    body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',
      params:{name:'get_ci_result',arguments:{job_id:id}}})});
  const body=await response.json();
  const result=JSON.parse(body.result.content[0].text);
  assert.equal(reads,1);
  assert.deepEqual(result.run,run);
  assert.equal(result.diagnostics.attestation,'DIAGNOSTIC_ONLY');
  assert.equal(result.diagnostics.storage.tmp.availableBytes,4);
  assert.equal(result.diagnostics.log,null);
});
test('unavailable shared backend is explicit; foreign run lookup cannot acquire arbitrary path or history',()=>{
  let legacyReads=0;
  const vm=createVmCiService({reader:{status:()=>({status:'UNAVAILABLE'}),result:()=>({status:'UNAVAILABLE'})},
    history:{result(){legacyReads++;return {status:'OK'};}}});
  assert.equal(vm.result(randomUUID()).status,'UNAVAILABLE');assert.equal(legacyReads,0);
  assert.equal(vm.submit({}).status,'REFUSED');
});
