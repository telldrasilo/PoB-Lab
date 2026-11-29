import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeRpcBody,validRpcId} from '../src/guards.mjs';

test('RPC JSON input uses strict UTF-8 without changing BOM or JSON syntax handling',()=>{
 const valid=Buffer.from('{"jsonrpc":"2.0","id":"Привет","method":"ping"}','utf8');
 assert.equal(decodeRpcBody(valid).id,'Привет');
 const prefix=Buffer.from('{"jsonrpc":"2.0","id":"','utf8');
 const suffix=Buffer.from('","method":"ping"}','utf8');
 for(const bad of [[0xff],[0xc0,0xaf],[0xed,0xa0,0x80],[0xe2,0x82],[0x80]]){
  const raw=Buffer.concat([prefix,Buffer.from(bad),suffix]);
  // The former lossy conversion would parse successfully with replacement characters.
  assert.doesNotThrow(()=>JSON.parse(raw.toString('utf8')));
  assert.throws(()=>decodeRpcBody(raw));
 }
 assert.throws(()=>decodeRpcBody(Buffer.concat([Buffer.from([0xef,0xbb,0xbf]),valid])));
 assert.throws(()=>decodeRpcBody(Buffer.from('{invalid')));
});

test('RPC request IDs accept strings and finite numbers, not numeric overflow or objects',()=>{
 for(const id of ['','Привет',0,-1,1.5,Number.MAX_VALUE])assert.equal(validRpcId(id),true);
 for(const id of [undefined,null,true,[],{},Infinity,-Infinity,NaN])assert.equal(validRpcId(id),false);
 assert.equal(validRpcId(decodeRpcBody(Buffer.from('{"id":1e400}')).id),false);
});
