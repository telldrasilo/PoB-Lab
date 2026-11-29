import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createHandler} from '../src/server.mjs';

test('HTTP gateway rejects malformed RPC bytes and IDs before dispatch, accepts omitted arguments',async()=>{
 const token='synthetic-token-for-unit-tests';
 let calls=0;
 const server=http.createServer(createHandler({token,lab:{status(){calls++;return {status:'fixture'};}}}));
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 try{
  async function call(body){
   const response=await fetch('http://127.0.0.1:'+server.address().port+'/mcp',{
    method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body
   });
   return {status:response.status,body:await response.json()};
  }
  const prefix=Buffer.from('{"jsonrpc":"2.0","id":"');
  const suffix=Buffer.from('","method":"tools/call","params":{"name":"pob_status"}}');
  assert.deepEqual(await call(Buffer.concat([prefix,Buffer.from([0xff]),suffix])),
   {status:400,body:{error:'INVALID_JSON'}});
  assert.deepEqual(await call('{"jsonrpc":"2.0","id":1e400,"method":"tools/call","params":{"name":"pob_status"}}'),
   {status:400,body:{error:'INVALID_REQUEST_ID'}});
  const rejected=await call(JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'pob_status',arguments:null}}));
  assert.equal(rejected.body.error.message,'INVALID_TOOL_PARAMETERS_ENVELOPE');
  assert.equal(calls,0);
  for(const params of [{name:'pob_status'},{name:'pob_status',arguments:{},_meta:{progressToken:'fixture'}}]){
   const accepted=await call(JSON.stringify({jsonrpc:'2.0',id:'Привет',method:'tools/call',params}));
   assert.equal(accepted.status,200);
   assert.equal(accepted.body.id,'Привет');
   assert.deepEqual(JSON.parse(accepted.body.result.content[0].text),{status:'fixture'});
  }
  assert.equal(calls,2);
 }finally{await new Promise(resolve=>server.close(resolve));}
});

test('RPC admission bounds actual in-flight work and releases only after settlement',async()=>{
 const token='synthetic-token-for-unit-tests';
 let release,entered;
 const started=new Promise(r=>{entered=r;});
 const gate=new Promise(r=>{release=r;});
 const server=http.createServer(createHandler({token,maxActiveRpc:1,lab:{async inspect(){
   entered();await gate;return {status:'fixture'};
 }}}));
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const url='http://127.0.0.1:'+server.address().port+'/mcp';
 const controller=new AbortController();
 const call=(method,params,signal)=>fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal});
 try{
  const pending=call('tools/call',{name:'pob_inspect_build',arguments:{build_name:'Test.xml'}},controller.signal);
  const rejected=assert.rejects(pending);
  await started;
  controller.abort();await rejected;
  const busy=await call('ping');
  assert.equal(busy.status,503);assert.deepEqual(await busy.json(),{error:'RPC_BUSY'});
  release();
  // Admission is released in the operation finally, not on disconnect.
  // Allow the already resolved gate's microtasks to settle before next call.
  await new Promise(r=>setImmediate(r));
  const ok=await call('ping');assert.equal(ok.status,200);await ok.json();
 }finally{release();await new Promise(r=>server.close(r));}
});
test('RPC absolute body deadline and size cap reject before dispatch and recover',async()=>{
 const token='synthetic-token-for-unit-tests';
 let calls=0;
 const server=http.createServer(createHandler({token,maxActiveRpc:1,bodyDeadlineMs:500,lab:{status(){calls++;return {status:'fixture'};}}}));
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const url='http://127.0.0.1:'+server.address().port+'/mcp';
 const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
 try{
  const over=await fetch(url,{method:'POST',headers,body:'x'.repeat(65537)});
  assert.equal(over.status,413);assert.deepEqual(await over.json(),{error:'BODY_TOO_LARGE'});
  // Actual chunked overflow, with no Content-Length to pre-check.
  const chunked=await new Promise((resolve,reject)=>{
   const req=http.request(url,{method:'POST',headers},res=>{
    let text='';res.setEncoding('utf8');res.on('data',c=>text+=c);
    res.on('end',()=>resolve({status:res.statusCode,body:JSON.parse(text)}));res.on('error',reject);
   });
   req.on('error',reject);req.write('x'.repeat(32768));req.end('x'.repeat(32769));
  });
  assert.deepEqual(chunked,{status:413,body:{error:'BODY_TOO_LARGE'}});
  // Keep sending bytes more often than the deadline; inactivity alone cannot
  // terminate this request. No valid RPC is completed or dispatched.
  await new Promise((resolve,reject)=>{
   let interval,watchdog;
   const cleanup=()=>{clearInterval(interval);clearTimeout(watchdog);};
   const req=http.request(url,{method:'POST',headers},res=>{
    cleanup();res.resume();req.destroy();reject(Error('unexpected response'));
   });
   interval=setInterval(()=>req.write(' '),40);
   watchdog=setTimeout(()=>{cleanup();req.destroy();reject(Error('body deadline not enforced'));},4000);
   req.on('error',e=>{cleanup();if(e.code==='ECONNRESET')resolve();else reject(e);});
   req.write('{');
  });
  assert.equal(calls,0);
  const accepted=await fetch(url,{method:'POST',headers,body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'pob_status'}})});
  assert.equal(accepted.status,200);await accepted.json();assert.equal(calls,1);
 }finally{await new Promise(r=>server.close(r));}
});
