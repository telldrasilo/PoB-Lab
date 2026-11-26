import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {UpstreamClient,MAX_UPSTREAM_LINE_BYTES,MAX_UPSTREAM_OUTPUT_BYTES} from '../src/upstream.mjs';

async function fixture(body,fn,timeoutMs=5000){
 const dir=await mkdtemp(join(tmpdir(),'pob-stdio-'));
 const entry=join(dir,'fixture.cjs');
 await writeFile(entry,body);
 const client=new UpstreamClient({entry,timeoutMs});
 try{await fn(client);}
 finally{await client.close();await rm(dir,{recursive:true,force:true});}
}
const responder=`
const rl=require('node:readline').createInterface({input:process.stdin});
rl.on('line',line=>{
 const msg=JSON.parse(line);
 if(msg.id===undefined)return;
 if(msg.method==='initialize'){
  process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:msg.id,result:{ready:true}})+'\\n');
  return;
 }
 ACTION
});
`;

test('legacy subprocess accepts split UTF-8 JSON, ignores stderr and closes direct child',async()=>{
 await fixture(responder.replace('ACTION',`
 process.stderr.write('PRIVATE-FIXTURE');
 const bytes=Buffer.from(JSON.stringify({jsonrpc:'2.0',id:msg.id,result:{name:'Иерофант'}})+'\\n');
 const pos=bytes.indexOf(Buffer.from('И'))+1;
 process.stdout.write(bytes.subarray(0,pos));
 setTimeout(()=>process.stdout.write(bytes.subarray(pos)),20);
 `),async client=>{
  await client.connect();
  assert.deepEqual(await client.tool('fixture'),{name:'Иерофант'});
  await client.close();
  assert.equal(client.closed,true);
  await assert.rejects(client.tool('fixture'),/UPSTREAM_UNAVAILABLE/);
 });
});

test('legacy subprocess refuses an oversized unterminated stdout line',async()=>{
 await fixture(responder.replace('ACTION',`process.stdout.write(Buffer.alloc(${MAX_UPSTREAM_LINE_BYTES+1},65));`),async client=>{
  await client.connect();
  await assert.rejects(client.tool('fixture'),/UPSTREAM_LINE_LIMIT/);
  assert.equal(client.parts.length,0);
  await client.close();
  assert.equal(client.closed,true);
 });
});

test('legacy subprocess refuses cumulative stderr output without echoing it',async()=>{
 await fixture(responder.replace('ACTION',`process.stderr.write(Buffer.alloc(${MAX_UPSTREAM_OUTPUT_BYTES+1},65));`),async client=>{
  await client.connect();
  await assert.rejects(client.tool('fixture'),/UPSTREAM_OUTPUT_LIMIT/);
  await client.close();
  assert.equal(client.closed,true);
 },10000);
});

test('legacy request deadline does not reset on diagnostic lines; concurrent requests rejected',async()=>{
 await fixture(responder.replace('ACTION',`setInterval(()=>process.stdout.write('diagnostic\\n'),20);`),async client=>{
  await client.connect();
  const pending=client.tool('fixture');
  await assert.rejects(client.tool('fixture'),/UPSTREAM_BUSY/);
  await assert.rejects(pending,/UPSTREAM_TIMEOUT/);
  await client.close();
  assert.equal(client.closed,true);
  assert.equal(client.pending.size,0);
  await assert.rejects(client.tool('fixture'),/UPSTREAM_UNAVAILABLE/);
 },1000);
});

test('legacy child exit and malformed matching response fail closed',async()=>{
 for(const [action,error] of [
  ['process.exit(7);','UPSTREAM_EXITED'],
  ["process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:msg.id})+'\\n');",'UPSTREAM_INVALID_RESPONSE']
 ]){
  await fixture(responder.replace('ACTION',action),async client=>{
   await client.connect();
   await assert.rejects(client.tool('fixture'),new RegExp(error));
   await client.close();
   assert.equal(client.closed,true);
  });
 }
});
