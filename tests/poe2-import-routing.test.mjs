import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createHandler} from '../src/server.mjs';
test('dual-game import is opt-in and legacy routing is unchanged',async()=>{
 for(const enabled of [false,true]){
  const calls=[],token='synthetic-dual-import-token-123456';
  const lab={async importBuild(...a){calls.push(['poe1',...a]);return {game:'poe1'};}};
  const poe2Import=enabled?async(...a)=>{calls.push(['poe2',...a]);return {game:'poe2'};}:null;
  const server=http.createServer(createHandler({lab,token,importsEnabled:true,experimentsEnabled:true,poe2Import}));
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const rpc=async(method,params)=>{const res=await fetch('http://127.0.0.1:'+server.address().port+'/mcp',{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});return res.json();};
  const args={input:'fixture',format:'code'},invoke=a=>rpc('tools/call',{name:'pob_import_build',arguments:a});
  try{
   const tool=(await rpc('tools/list')).result.tools.find(t=>t.name==='pob_import_build');
   assert.equal(Object.hasOwn(tool.inputSchema.properties,'game'),enabled);
   await invoke(args);
   assert.deepEqual(calls[0],['poe1','fixture','code',{query:undefined,changes:undefined}]);
   for(const bad of [{...args,game:null},{...args,game:'other'},{...args,game:'poe2',query:{}},{...args,game:'poe2',changes:[]},{...args,game:'poe2',path:'x'}])
    assert.equal((await invoke(bad)).error.message,'INVALID_TOOL_PARAMETERS_ARGUMENTS');
   const r=await invoke({...args,game:'poe2'});
   if(enabled){assert.equal(JSON.parse(r.result.content[0].text).game,'poe2');assert.deepEqual(calls[1],['poe2','fixture','code']);await invoke({...args,game:'poe1'});assert.equal(calls.length,3);}
   else{assert.equal(r.error.message,'INVALID_TOOL_PARAMETERS_ARGUMENTS');assert.equal(calls.length,1);}
  }finally{await new Promise(r=>server.close(r));}
 }
});
