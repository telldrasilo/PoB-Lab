// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,realpathSync,linkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import http from 'node:http';
import {createManagedStatus} from '../src/managed-status.mjs';
import {createHandler} from '../src/server.mjs';
const sha='a'.repeat(40),other='b'.repeat(40),epoch='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
function fixture(){
 const root=realpathSync(mkdtempSync(join(tmpdir(),'pob-status-'))),repo=join(root,'repo'),stateRoot=join(root,'state');
 mkdirSync(repo);mkdirSync(join(repo,'.git'));mkdirSync(stateRoot);
 const head=join(repo,'.git','HEAD'),worker=join(stateRoot,'managed-worker.json'),receipt=join(stateRoot,'last-update.json');
 writeFileSync(head,sha+'\n');
 const w={version:1,pid:100,ticks:'123',epoch,revision:sha,phase:'TRANSPORT_STARTED',listenerPid:200,listenerTicks:'456'};
 const u={version:1,attempt_id:'a'.repeat(32),previous_sha:other,target_sha:sha,actual_sha:sha,started_at:'ignored',finished_at:'ignored',stage:'COMPLETE',status:'OFFLINE_PASS',rollback:'NOT_NEEDED',readiness:'TRANSPORT_STARTED',reason:'PRIVATE_SENTINEL',tests:{tests:2,pass:1,fail:0,cancelled:0,skipped:1,todo:0},protected_unchanged:'PASS'};
 const write=(p,x)=>writeFileSync(p,JSON.stringify(x));
 write(worker,w);write(receipt,u);
 return {root,repo,stateRoot,head,worker,receipt,w,u,write,observe:createManagedStatus({repo,stateRoot,epoch,pid:200})};
}
test('status distinguishes startup checkout, current checkout, worker and update receipt',()=>{
 const f=fixture();try{
  const s=f.observe();assert.equal(s.revision_consistency,'MATCH');assert.equal(s.last_update.status,'OFFLINE_PASS');assert.equal(s.last_update.tests.skipped,1);
  assert.equal(s.live,'NOT_VERIFIED');assert.equal(s.attestation,'LOCAL_METADATA_ONLY');
  for(const secret of [epoch,'PRIVATE_SENTINEL',f.root,'listenerPid','attempt_id'])assert.ok(!JSON.stringify(s).includes(secret));
  writeFileSync(f.head,other+'\n');assert.equal(f.observe().revision_consistency,'MISMATCH');
  f.write(f.worker,{...f.w,listenerPid:201});assert.equal(f.observe().worker_record.state,'UNVERIFIED');
 }finally{rmSync(f.root,{recursive:true,force:true});}
});
test('invalid, absent, oversized and linked metadata remains diagnostic only',()=>{
 const f=fixture();try{
  f.write(f.receipt,{...f.u,actual_sha:other});assert.equal(f.observe().last_update.state,'UNVERIFIED');
  writeFileSync(f.receipt,'x'.repeat(8193));assert.equal(f.observe().last_update.state,'UNVERIFIED');
  rmSync(f.receipt);assert.equal(f.observe().last_update.state,'ABSENT');
  const external=join(f.root,'other.json');f.write(external,f.u);linkSync(external,f.receipt);
  assert.equal(f.observe().last_update.state,'UNVERIFIED');
  writeFileSync(f.head,'ref: refs/heads/main\n');assert.equal(f.observe().current_checkout.state,'UNVERIFIED');
 }finally{rmSync(f.root,{recursive:true,force:true});}
});
test('private PoE2 worker profile preserves legacy status output and refuses ambiguous records',()=>{
 const f=fixture();try{
  const legacy=f.observe();
  for(const poe2Imports of [false,true]){
   f.write(f.worker,{...f.w,poe2Imports});
   assert.deepEqual(f.observe(),legacy);
  }
  for(const poe2Imports of ['true','false',0,1,null,[],{}]){
   f.write(f.worker,{...f.w,poe2Imports});
   assert.equal(f.observe().worker_record.state,'UNVERIFIED');
  }
  f.write(f.worker,{...f.w,poe2Imports:true,unexpected:'must not be accepted'});
  assert.equal(f.observe().worker_record.state,'UNVERIFIED');
 }finally{rmSync(f.root,{recursive:true,force:true});}
});
test('existing authenticated status returns bounded additive data, legacy output unchanged',async()=>{
 const f=fixture(),token='synthetic-status-token-123456789';
 try{
  for(const managedStatus of [null,f.observe]){
   const server=http.createServer(createHandler({lab:{status:()=>({status:'fixture'})},token,managedStatus}));
   await new Promise(r=>server.listen(0,'127.0.0.1',r));
   try{
    const url='http://127.0.0.1:'+server.address().port+'/mcp',body=JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'pob_status'}});
    const refused=await fetch(url,{method:'POST',body});assert.equal(refused.status,401);await refused.text();
    const reply=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token},body});
    const data=JSON.parse((await reply.json()).result.content[0].text);
    assert.equal(data.status,'fixture');assert.equal(Object.hasOwn(data,'managed'),!!managedStatus);
    if(managedStatus){assert.equal(data.managed.revision_consistency,'MATCH');assert.equal(data.poe2_import,'NOT_BOUND');}
   }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
  }
 }finally{rmSync(f.root,{recursive:true,force:true});}
});
