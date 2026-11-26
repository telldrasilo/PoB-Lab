import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {PinnedTransport,bridgeEnvironment} from '../src/pinned-transport.mjs';

const ready="console.log(JSON.stringify({ok:true,ready:true,version:{adapter:'vanilla-stdio-v2'}}));\n";
const handler=body=>"import readline from 'node:readline';\n"+ready+"for await(const line of readline.createInterface({input:process.stdin})){const r=JSON.parse(line);if(r.action==='quit'){console.log(JSON.stringify({ok:true,quit:true}));break;}"+body+"}\n";
async function using(code,fn,options={}){
 const dir=await mkdtemp(join(tmpdir(),'pob-transport-test-'));
 const adapterPath=join(dir,'bridge.mjs');
 await writeFile(adapterPath,code);
 const c=new PinnedTransport({config:{pobPath:dir,pobCmd:process.execPath,compatLoader:adapterPath},adapterPath,scratchDir:dir,...options});
 try{await fn(c);}finally{try{await c.stop();}finally{await rm(dir,{recursive:true,force:true});}}
}
test('explicit child env excludes credentials, inherited Lua paths and debug',()=>{
 const e=bridgeEnvironment({pobPath:join(tmpdir(),'src'),compatLoader:'loader'},'scratch',{PATH:'bin',POBLAB_API_TOKEN:'secret',POB_DEBUG:'true',LUA_CPATH:'evil',POE_TRADE_ENABLED:'true',NODE_OPTIONS:'evil'});
 assert.equal(e.PATH,'bin');assert.equal(e.POE_TRADE_ENABLED,'false');assert.equal(e.POB_DIRECTORY,'scratch');assert.equal(e.LUA_INIT,'@loader');
 for(const k of ['POBLAB_API_TOKEN','POB_DEBUG','NODE_OPTIONS'])assert.equal(Object.hasOwn(e,k),false);
 assert.notEqual(e.LUA_CPATH,'evil');
});
test('real child transport handles ready, CRLF normalization, split UTF8, private stderr and close',async()=>{
 await using(handler("if(r.action==='load_build_xml'){console.log(JSON.stringify({ok:r.params.xml==='a\\nb\\nc'}));continue;}process.stderr.write('PRIVATE_DIAGNOSTIC\\n');const b=Buffer.from(JSON.stringify({ok:true,stats:{Life:100,name:'ж'}})+'\\n');const i=b.indexOf(Buffer.from('ж'));process.stdout.write(b.subarray(0,i+1));process.stdout.write(b.subarray(i+1));"),async c=>{
  await c.start();await c.loadBuildXml('a\r\nb\rc','fixture');
  assert.deepEqual(await c.getStats(['Life']),{Life:100,name:'ж'});
  await c.stop();await c.stop();await assert.rejects(()=>c.getStats(),/BRIDGE_/);
 });
});
test('unknown readiness, invalid JSON and malformed envelopes fail closed',async()=>{
 await using("console.log(JSON.stringify({ok:true,ready:true,version:{adapter:'wrong'}}));setInterval(()=>{},100);",async c=>assert.rejects(()=>c.start(),/BRIDGE_INVALID_READY/));
 for(const [output,expected] of [["{broken",/BRIDGE_INVALID_RESPONSE/],['{"stats":{"Life":1}}',/BRIDGE_INVALID_RESPONSE/],['{"ok":true}',/BRIDGE_INVALID_RESPONSE/]]){
  await using(handler("console.log("+JSON.stringify(output)+");"),async c=>{await c.start();await assert.rejects(()=>c.getStats(),expected);});
 }
});
test('stdout line and combined stderr byte limits terminate child without raw text',async()=>{
 await using(handler("process.stdout.write('x'.repeat(8192));"),async c=>{await c.start();await assert.rejects(()=>c.getStats(),/BRIDGE_LINE_LIMIT/);},{lineMax:1024});
 await using(handler("process.stderr.write('private'.repeat(8192));"),async c=>{await c.start();await assert.rejects(()=>c.getStats(),/BRIDGE_OUTPUT_LIMIT/);},{outputMax:4096});
});
test('absolute request deadline, concurrency rejection, and session deadline',async()=>{
 await using(handler("setInterval(()=>console.log('diagnostic'),20);"),async c=>{
  await c.start();const t=Date.now(),pending=c.getStats();
  const failed=assert.rejects(pending,/BRIDGE_TIMEOUT/);
  await assert.rejects(()=>c.getTree(),/BRIDGE_BUSY/);await failed;assert.ok(Date.now()-t<3000);
  await assert.rejects(()=>c.getStats(),/BRIDGE_TIMEOUT/);
 },{timeoutMs:500});
 await using(handler("setInterval(()=>console.log('diagnostic'),30);"),async c=>{
  await c.start();await assert.rejects(()=>c.getStats(),/BRIDGE_SESSION_TIMEOUT/);
 },{sessionMs:700,timeoutMs:3000});
});
test('raw engine errors sanitized; known batch classification preserved',async()=>{
 await using(handler("console.log(JSON.stringify({ok:false,error:r.action==='batch_modify'?'flask slot empty PRIVATE':'PRIVATE /path'}));"),async c=>{
  await c.start();await assert.rejects(()=>c.getStats(),/^Error: BRIDGE_ACTION_FAILED$/);
  await assert.rejects(()=>c.batchModify([]),/^Error: flask slot empty$/);
 });
});
test('unexpected exit and extra response fail closed',async()=>{
 await using(handler("process.exit(7);"),async c=>{await c.start();await assert.rejects(()=>c.getStats(),/BRIDGE_EXITED/);});
 await using(handler("process.stdout.write('{\"ok\":true,\"stats\":{\"Life\":1}}\\n{\"ok\":true}\\n');"),async c=>{
  await c.start();await assert.rejects(()=>c.getStats(),/BRIDGE_UNSOLICITED_RESPONSE/);
 });
});
