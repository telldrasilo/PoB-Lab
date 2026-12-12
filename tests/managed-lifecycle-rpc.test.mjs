// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdtempSync,realpathSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {bindProductAdmission,changeProductAdmission} from '../src/local-ci-admission.mjs';
import {createHandler} from '../src/server.mjs';

test('authenticated maintenance status distinguishes draining from drained without exposing generation',async t=>{
 const rootDir=mkdtempSync(join(realpathSync.native(tmpdir()),'pob-product-rpc-'));
 t.after(()=>rmSync(rootDir,{recursive:true,force:true}));
 writeFileSync(join(rootDir,'managed-lifecycle.enabled'),'pob-managed-v1\n');
 const epoch=changeProductAdmission(rootDir,'open');
 const token='synthetic-token-for-maintenance-tests';
 let entered,release;
 const started=new Promise(r=>{entered=r;});
 const blocked=new Promise(r=>{release=r;});
 const handler=createHandler({token,lifecycleAdmission:bindProductAdmission(rootDir,epoch),lab:{async inspect(){
  entered();await blocked;return {status:'fixture'};
 }}});
 const server=http.createServer(handler);
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const root='http://127.0.0.1:'+server.address().port;
 const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
 const call=(method,params)=>fetch(root+'/mcp',{method:'POST',headers,body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});
 const health=async(auth=true)=>(await fetch(root+'/health',auth?{headers}:{})).json();
 let pending;
 try{
  assert.deepEqual((await health()).maintenance,{admission:'OPEN',activeRpc:0});
  const catalog=await (await call('tools/list',{})).json();
  assert.deepEqual(catalog.result.tools.map(x=>x.name),['pob_status','pob_list_builds','pob_inspect_build']);
  assert.equal(Object.hasOwn(await health(false),'maintenance'),false);
  pending=call('tools/call',{name:'pob_inspect_build',arguments:{build_name:'Test.xml'}});
  await started;
  assert.equal(changeProductAdmission(rootDir,'close'),'POB_MCP_ADMISSION_CLOSED');
  assert.deepEqual((await health()).maintenance,{admission:'CLOSED',activeRpc:1});
  const refusal=await call('ping');assert.equal(refusal.status,503);
  assert.deepEqual(await refusal.json(),{error:'MCP_DRAINING'});
  release();const completed=await pending;assert.equal(completed.status,200);await completed.json();
  assert.deepEqual((await health()).maintenance,{admission:'CLOSED',activeRpc:0});
  assert.equal(Object.hasOwn(await health(false),'maintenance'),false);
 }finally{
  release();if(pending)await pending.catch(()=>{});
  await new Promise(r=>server.close(r));
 }
});
