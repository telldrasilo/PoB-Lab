// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareGemExperiment,readExperimentOutcome,verifyGemExperiment} from './gem-experiment.mjs';
import {OBSERVATION_FIELDS,OBSERVATION_CONTEXT_FIELDS} from './inspection-result.mjs';
const declarations={groups:[{enabled:true,provided:false,gems:[{
 enabled:true,gameId:'Metadata/Items/Gems/SkillGemSpark',variantId:'Spark',effectId:'SparkPlayer',level:2}]}]};
const operation={type:'set_gem_level',groupIndex:1,gemIndex:1,effectId:'SparkPlayer',expectedLevel:2,level:3};
const field=value=>({status:'OBSERVED',value});
function result(){
 return {game:'poe2',sourceSha256:'a'.repeat(64),declaredActiveStructure:'VERIFIED_NATIVE_ACTIVE_SUBSET',
  structuralVerification:'PARTIAL',game1_0:'UNVERIFIED',observation:{game:'poe2',schemaVersion:1,
   context:Object.fromEntries(OBSERVATION_CONTEXT_FIELDS.map(k=>[k,field(k==='skill'?'Spark':1)])),
   stats:Object.fromEntries(OBSERVATION_FIELDS.map(k=>[k,field(10)]))},
  structure:{schemaVersion:1,coverage:'ACTIVE_STRUCTURE_CORE_SLOTS_ONLY',activeSkillSet:1,
   tree:{allocatedNodes:[]},equipped:[],skillGroups:[{index:1,gems:[{
    effectId:'SparkPlayer',name:'Spark',level:2,origin:'GEM',support:false}]}]}};
}
test('bounded operation validates exact precondition and changes only target declaration',()=>{
 const p=prepareGemExperiment(declarations,operation);
 assert.deepEqual(p.wire,[1,1,'SparkPlayer',2,3]);
 assert.equal(p.expected.groups[0].gems[0].level,3);
 assert.equal(declarations.groups[0].gems[0].level,2);
 for(const altered of [{...operation,path:'x'},{...operation,type:'eval'},{...operation,expectedLevel:1},
  {...operation,effectId:'Other'},{...operation,level:2},{...operation,level:21},{...operation,gemIndex:2},
  {...operation,level:'3'},{...operation,level:1.5}])
  assert.throws(()=>prepareGemExperiment(declarations,altered),/POB2_EXPERIMENT_INVALID/);
 const provided=structuredClone(declarations);provided.groups[0].provided=true;
 assert.throws(()=>prepareGemExperiment(provided,operation),/POB2_EXPERIMENT_INVALID/);
});
test('outcomes are strict; an error or missing marker is not a successful experiment',()=>{
 const applied='POB2_EXPERIMENT_V1\tAPPLIED\tNONE';
 assert.deepEqual(readExperimentOutcome(applied),{status:'APPLIED',reason:null});
 assert.deepEqual(readExperimentOutcome('POB2_EXPERIMENT_V1\tREJECTED\tR2_GEM_REQUIREMENT'),
  {status:'REJECTED',reason:'R2_GEM_REQUIREMENT'});
 for(const value of ['',applied+'\n'+applied,applied+'\textra','POB2_EXPERIMENT_V1\tREJECTED\tOTHER'])
  assert.throws(()=>readExperimentOutcome(value),/POB2_EXPERIMENT_MISMATCH/);
});
test('applied result must match exactly one structural change and same configured context',()=>{
 const p=prepareGemExperiment(declarations,operation),before=result(),after=structuredClone(before);
 after.structure.skillGroups[0].gems[0].level=3;after.observation.stats.TotalDPS.value=12;
 const applied={status:'APPLIED',reason:null};
 const r=verifyGemExperiment(p,before,after,applied);
 assert.equal(r.comparison.stats.TotalDPS.absolute,2);
 assert.equal(r.candidatePersistence,'NOT_PERFORMED');
 for(const change of [x=>x.structure.equipped.push({slot:'Amulet'}),x=>x.structure.skillGroups[0].gems[0].level=4,
  x=>x.observation.context.enemyLevel.value=2,x=>x.sourceSha256='b'.repeat(64)]){
  const modified=structuredClone(after);change(modified);
  assert.throws(()=>verifyGemExperiment(p,before,modified,applied),/POB2_EXPERIMENT_MISMATCH/);
 }
});
test('rejected operation requires exact unchanged observed state',()=>{
 const p=prepareGemExperiment(declarations,operation),before=result(),after=structuredClone(before);
 const rejected={status:'REJECTED',reason:'R2_GEM_REQUIREMENT'};
 assert.equal(verifyGemExperiment(p,before,after,rejected).status,'REJECTED');
 after.observation.stats.Life.value=11;
 assert.throws(()=>verifyGemExperiment(p,before,after,rejected),/POB2_EXPERIMENT_MISMATCH/);
});
