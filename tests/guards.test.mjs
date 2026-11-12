import test from 'node:test';import assert from 'node:assert/strict';
import {authorized,safeBuildName,validateChanges} from '../src/guards.mjs';
import {createHandler} from '../src/server.mjs';
import http from 'node:http';
test('build names allow unicode and reject traversal',()=>{
  assert.equal(safeBuildName('Иерофант Early.xml'),'Иерофант Early.xml');
  for (const n of ['../test.xml','..\\test.xml','a/b.xml','a..b.xml','build.txt']) assert.throws(()=>safeBuildName(n));
});
test('bearer token exact comparison',()=>{
  assert.ok(authorized('Bearer abc123','abc123'));assert.ok(!authorized('Bearer xxx','abc123'));assert.ok(!authorized(undefined,'abc123'));
});
test('only bounded safe experiments',()=>{
  assert.equal(validateChanges([{type:'flask',slot:1,active:false}])[0].tool,'toggle_flask');
  for (const changes of [[],[{type:'config',key:'evil',value:true}],[{type:'lua',command:'os.execute'}],Array.from({length:9},()=>({type:'level',level:10}))])assert.throws(()=>validateChanges(changes));
});
test('HTTP MCP requires token and offers bounded tool list',async()=>{
  const lab={status:()=>({ok:true}),list:async()=>['Test.xml']};const server=http.createServer(createHandler({lab,token:'abcdefghijklmnopqrstuvwx'}));await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
    const url='http://127.0.0.1:'+server.address().port+'/mcp';
    const body=JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list'});
    const fail=await fetch(url,{method:'POST',body});assert.equal(fail.status,401);
    const res=await fetch(url,{method:'POST',headers:{Authorization:'Bearer abcdefghijklmnopqrstuvwx'},body});assert.equal(res.status,200);
    const data=await res.json();assert.equal(data.result.tools.length,3);
    assert.deepEqual(data.result.tools.map(t=>t.name),['pob_status','pob_list_builds','pob_inspect_build']);
    assert.ok(data.result.tools.every(t=>t.annotations.readOnlyHint===true));
    assert.ok(!data.result.tools.some(t=>t.name==='lua_set_tree'));
  }finally{server.close();}
});
