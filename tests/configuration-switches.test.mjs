import test from 'node:test';
import assert from 'node:assert/strict';
import {validateExperiment} from '../src/simulation.mjs';
test('select spec and item set are bounded and deduplicated',()=>{
 assert.deepEqual(validateExperiment([{type:'select_spec',index:2},{type:'select_item_set',id:3}]).map(x=>x.type),['select_spec','select_item_set']);
 for(const change of [{type:'select_spec',index:0},{type:'select_item_set',id:31},{type:'select_spec',index:1,filename:'unsafe'}])assert.throws(()=>validateExperiment([change]),/CHANGE_NOT_ALLOWED/);
 assert.throws(()=>validateExperiment([{type:'select_spec',index:1},{type:'select_spec',index:2}]),/DUPLICATE_CHANGE_TARGET/);
});
