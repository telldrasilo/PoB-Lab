import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createHandler} from '../src/server.mjs';
test('authenticated import is opt-in; changes separately gated and no paths or mixed operation',async()=>{
 const token='synthetic-import-token-123456';
 for(const importsEnabled of [false,true])for(const experimentsEnabled of [false,true]){
  const calls=[];
  const server=http.createServer(createHandler({token,importsEnabled,experimentsEnabled,lab:{async importBuild(...args){calls.push(args);return {status:'fixture'};}}}));
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const call=async(method,params,auth=token)=>{
   const response=await fetch('http://127.0.0.1:'+server.address().port+'/mcp',{method:'POST',headers:{Authorization:'Bearer '+auth},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});
   return {status:response.status,body:await response.json()};
  };
  const args={input:'fixture',format:'code'};
  const invoke=(arguments_)=>call('tools/call',{name:'pob_import_build',arguments:arguments_});
  try{
   assert.equal((await call('tools/list')).body.result.tools.some(t=>t.name==='pob_import_build'),importsEnabled);
   assert.equal((await call('tools/call',{name:'pob_import_build',arguments:args},'wrong')).status,401);
   const r=await invoke(args);
   if(!importsEnabled){assert.equal(r.body.error.message,'UNKNOWN_TOOL');assert.equal(calls.length,0);continue;}
   assert.equal(JSON.parse(r.body.result.content[0].text).status,'fixture');
   for(const bad of [{...args,path:'x'},{...args,format:'url'},{...args,query:{},changes:[]}])
    assert.equal((await invoke(bad)).body.error.message,'INVALID_TOOL_PARAMETERS_ARGUMENTS');
   const change={...args,changes:[{type:'set_level',level:88}]},result=await invoke(change);
   if(experimentsEnabled)assert.equal(JSON.parse(result.body.result.content[0].text).status,'fixture');
   else assert.equal(result.body.error.message,'INVALID_TOOL_PARAMETERS_ARGUMENTS');
   assert.equal(calls.length,experimentsEnabled?2:1);
  }finally{await new Promise(r=>server.close(r));}
 }
});
