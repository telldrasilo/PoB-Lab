// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {preparePassiveExperiment,verifyPassiveExperiment} from './passive-experiment.mjs';
import {readExperimentOutcome} from './experiment-result.mjs';
import {OBSERVATION_FIELDS,OBSERVATION_CONTEXT_FIELDS} from './inspection-result.mjs';
const declarations={nodes:[[4739,0],[54447,0]],masteries:[]};
const allocate={type:'allocate_passive',nodeId:18845};
const refund={type:'refund_passive',nodeId:4739};
const applied={status:'APPLIED',reason:null};
const node=(nodeId,type='Normal')=>({nodeId,mode:0,type,free:false,granted:false});
const field=value=>({status:'OBSERVED',value});
function result(){
 return {game:'poe2',sourceSha256:'a'.repeat(64),declaredActiveStructure:'VERIFIED_NATIVE_ACTIVE_SUBSET',
  structuralVerification:'PARTIAL',game1_0:'UNVERIFIED',observation:{game:'poe2',schemaVersion:1,
   context:Object.fromEntries(OBSERVATION_CONTEXT_FIELDS.map(k=>[k,field(k==='skill'?'Spark':1)])),
   stats:Object.fromEntries(OBSERVATION_FIELDS.map(k=>[k,field(10)]))},
  structure:{schemaVersion:1,coverage:'ACTIVE_STRUCTURE_CORE_SLOTS_ONLY',activeSkillSet:1,
   tree:{counts:{ordinary:1,ascendancy:0,secondaryAscendancy:0,sockets:0,weaponSet1:0,weaponSet2:0},
    allocatedNodes:[node(4739),node(54447,'ClassStart')],masterySelections:[]},
   equipped:[],skillGroups:[],omittedOccupiedSlots:0}};
}
test('exact typed preconditions; only one ordinary global node declaration changes',()=>{
 assert.deepEqual(preparePassiveExperiment(declarations,allocate).expected.nodes,[[4739,0],[18845,0],[54447,0]]);
 assert.deepEqual(preparePassiveExperiment(declarations,refund).expected.nodes,[[54447,0]]);
 assert.deepEqual(declarations.nodes,[[4739,0],[54447,0]]);
 for(const op of [{...allocate,path:'x'},{...allocate,nodeId:4739},{...refund,nodeId:18845},
  {...allocate,nodeId:0},{...allocate,nodeId:65536},{...allocate,nodeId:'18845'},{type:'eval',nodeId:1}])
  assert.throws(()=>preparePassiveExperiment(declarations,op),/POB2_EXPERIMENT_INVALID/);
 assert.throws(()=>preparePassiveExperiment({...declarations,nodes:[[4739,1]]},allocate),/POB2_EXPERIMENT_INVALID/);
 assert.throws(()=>preparePassiveExperiment({...declarations,masteries:[[4739,1]]},allocate),/POB2_EXPERIMENT_INVALID/);
});
test('allocation and refund require exact node, point count and all other structural state',()=>{
 const before=result(),a=structuredClone(before),r=structuredClone(before);
 a.structure.tree.allocatedNodes.splice(1,0,node(18845));a.structure.tree.counts.ordinary=2;
 a.observation.stats.TotalDPS.value=12;
 r.structure.tree.allocatedNodes.shift();r.structure.tree.counts.ordinary=0;
 r.observation.stats.TotalDPS.value=8;
 assert.equal(verifyPassiveExperiment(preparePassiveExperiment(declarations,allocate),before,a,applied).comparison.stats.TotalDPS.absolute,2);
 assert.equal(verifyPassiveExperiment(preparePassiveExperiment(declarations,refund),before,r,applied).comparison.stats.TotalDPS.absolute,-2);
 for(const change of [x=>x.structure.tree.counts.ordinary=3,x=>x.structure.tree.allocatedNodes[1].mode=1,
  x=>x.structure.tree.allocatedNodes[1].free=true,x=>x.structure.tree.allocatedNodes.shift(),
  x=>x.structure.skillGroups.push({index:1}),x=>x.observation.context.skill.value='Other']){
  const b=structuredClone(a);change(b);
  assert.throws(()=>verifyPassiveExperiment(preparePassiveExperiment(declarations,allocate),before,b,applied),/POB2_EXPERIMENT_MISMATCH/);
 }
});
test('refusal is operation-specific and must preserve every observed field',()=>{
 const before=result(),after=structuredClone(before);
 const plan=preparePassiveExperiment(declarations,{type:'refund_passive',nodeId:54447});
 const rejected=readExperimentOutcome('POB2_EXPERIMENT_V1\tREJECTED\tR2_PASSIVE_DEPENDENTS','refund_passive');
 assert.equal(verifyPassiveExperiment(plan,before,after,rejected).status,'REJECTED');
 assert.throws(()=>readExperimentOutcome('POB2_EXPERIMENT_V1\tREJECTED\tR2_PASSIVE_DEPENDENTS','allocate_passive'),/POB2_EXPERIMENT_MISMATCH/);
 assert.throws(()=>readExperimentOutcome('POB2_EXPERIMENT_V1\tREJECTED\tR2_GEM_REQUIREMENT','refund_passive'),/POB2_EXPERIMENT_MISMATCH/);
 after.structure.tree.counts.ordinary=0;
 assert.throws(()=>verifyPassiveExperiment(plan,before,after,rejected),/POB2_EXPERIMENT_MISMATCH/);
});
