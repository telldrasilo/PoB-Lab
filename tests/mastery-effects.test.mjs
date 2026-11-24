import test from 'node:test';
import assert from 'node:assert/strict';
import {validateExperiment} from '../src/simulation.mjs';
test('mastery effects require exact bounded IDs and reject duplicates',()=>{
 assert.deepEqual(validateExperiment([{type:'set_mastery_effect',nodeId:1234,effectId:5678}]),[{type:'set_mastery_effect',nodeId:1234,effectId:5678}]);
 for(const op of [{type:'set_mastery_effect',nodeId:0,effectId:1},{type:'set_mastery_effect',nodeId:1,effectId:0},{type:'set_mastery_effect',nodeId:1,effectId:2,xml:'x'}])assert.throws(()=>validateExperiment([op]),/CHANGE_NOT_ALLOWED/);
 assert.throws(()=>validateExperiment([{type:'set_mastery_effect',nodeId:1,effectId:2},{type:'set_mastery_effect',nodeId:1,effectId:3}]),/DUPLICATE_CHANGE_TARGET/);
});

test('mastery effects cannot be mixed with a tree/spec switch before revalidation support',()=>{
 for(const tree of [{type:'select_spec',index:1},{type:'update_tree_delta',addNodes:[100],removeNodes:[]}])
 assert.throws(()=>validateExperiment([{type:'set_mastery_effect',nodeId:123,effectId:456},tree]),/MASTERY_WITH_TREE_CHANGE_NOT_ALLOWED/);
});
