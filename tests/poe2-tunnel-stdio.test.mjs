// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import test from 'node:test';
import {createPoe2TunnelFetch} from '../scripts/poe2-tunnel-stdio.mjs';

test('only the fixed PoE2 design call replaces the shared deadline',()=>{
  const url='http://127.0.0.1:8765/mcp';
  const signal=new AbortController().signal;
  const forward=createPoe2TunnelFetch((receivedUrl, options)=>{
    assert.equal(receivedUrl,url);
    return options;
  });
  for(const [method,name] of [
    ['tools/list','pob_design_poe2_build'],
    ['tools/call','pob_find_mechanics'],
    ['tools/call','pob_import_build'],
    ['tools/call','pob_simulate'],
    ['tools/call','POB_DESIGN_POE2_BUILD']
  ]){
    const input={signal,body:JSON.stringify({method,params:{name}})};
    assert.equal(forward(url,input),input);
  }
  const input={signal,body:JSON.stringify({method:'tools/call',params:{name:'pob_design_poe2_build'}}),
    headers:{Authorization:'fixture'},redirect:'error'};
  const routed=forward(url,input);
  assert.notEqual(routed.signal,signal);
  assert.ok(routed.signal instanceof AbortSignal&&!routed.signal.aborted);
  assert.deepEqual({...routed,signal},input);
});
