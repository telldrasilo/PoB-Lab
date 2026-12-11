// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import test from 'node:test';
import {createPoe2TunnelFetch} from '../scripts/poe2-tunnel-stdio.mjs';

test('only the fixed PoE2 design and experiment calls replace the shared deadline',t=>{
  const timeout=t.mock.method(AbortSignal,'timeout',()=>new AbortController().signal);
  const url='http://127.0.0.1:8765/mcp';
  const signal=new AbortController().signal;
  const forward=createPoe2TunnelFetch((receivedUrl, options)=>{
    assert.equal(receivedUrl,url);
    return options;
  });
  for(const [method,name] of [
    ['tools/list','pob_design_poe2_build'],
    ['tools/list','pob_experiment_poe2_build'],
    ['tools/CALL','pob_experiment_poe2_build'],
    ['tools/call','POB_EXPERIMENT_POE2_BUILD'],
    ['tools/call','pob_experiment_poe2_build '],
    ['tools/call','pob_find_mechanics'],
    ['tools/call','pob_import_build'],
    ['tools/call','pob_simulate'],
    ['tools/call','POB_DESIGN_POE2_BUILD']
  ]){
    const input={signal,body:JSON.stringify({method,params:{name}})};
    assert.equal(forward(url,input),input);
  }
  assert.equal(timeout.mock.callCount(),0);
  for (const [name,deadline] of [
    ['pob_design_poe2_build',90_000],
    ['pob_experiment_poe2_build',180_000]
  ]){
    const input={signal,body:JSON.stringify({method:'tools/call',params:{name,deadline:1}}),
      headers:{Authorization:'fixture'},redirect:'error'};
    const routed=forward(url,input);
    assert.notEqual(routed.signal,signal);
    assert.ok(routed.signal instanceof AbortSignal&&!routed.signal.aborted);
    assert.deepEqual({...routed,signal},input);
    assert.deepEqual(timeout.mock.calls.at(-1).arguments,[deadline]);
  }
  assert.equal(timeout.mock.callCount(),2);
});
