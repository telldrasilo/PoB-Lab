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
