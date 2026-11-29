import test from 'node:test';
import assert from 'node:assert/strict';
import {projectMasteryAudit,LIFE_ARMOUR_EFFECT} from '../src/mastery-audit.mjs';
const tree={nodes:[1,2,3],masteryEffects:{1:100,2:200,3:300,4:400}};
const engine=hasLifeModifier=>({masteries:[
 {nodeId:1,nodeName:'Life Mastery',allocatedEffect:100,availableEffects:[{effectId:100,stat:LIFE_ARMOUR_EFFECT},{effectId:101,stat:'Another option'}]},
 {nodeId:2,nodeName:'Life Mastery',allocatedEffect:200,availableEffects:[{effectId:200,stat:'10% increased Life while on Full Life'}]},
 {nodeId:3,nodeName:'Other',allocatedEffect:301,availableEffects:[{effectId:300,stat:LIFE_ARMOUR_EFFECT}]},
 {nodeId:4,nodeName:'Unallocated',allocatedEffect:400,availableEffects:[{effectId:400,stat:LIFE_ARMOUR_EFFECT}]}
],bodyArmourLifeCondition:{status:'OBSERVED',hasLifeModifier},privateItemRaw:'DO NOT EXPOSE'});
test('selected Life mastery uses engine predicate, not stat totals or unselected options',()=>{
 for(const hasLife of [true,false]){
  const a=projectMasteryAudit(tree,engine(hasLife));
  assert.equal(a.allocatedCount,3);
  assert.equal(a.findings[0].status,hasLife?'inactive':'active');
  assert.equal(a.findings[0].evidence.hasLifeModifier,hasLife);
  assert.equal(a.findings[0].scope,'ITEM_CONDITION_ONLY');
  assert.equal(a.findings[1].status,'unknown');
  assert.equal(a.findings[2].reason,'SELECTION_EVIDENCE_INCOMPLETE');
  assert.doesNotMatch(JSON.stringify(a),/DO NOT EXPOSE|Unallocated|Another option/);
 }
});
test('missing, malformed and duplicated evidence does not label mastery active or inactive',()=>{
 for(const observed of [null,{status:'NO_EFFECTIVE_BODY_ARMOUR'},{status:'OBSERVED',hasLifeModifier:'false'}]){
  const e=engine(false);e.bodyArmourLifeCondition=observed;
  assert.equal(projectMasteryAudit(tree,e).findings[0].status,'unknown');
 }
 const e=engine(true);e.masteries.push(e.masteries[0]);
 assert.equal(projectMasteryAudit(tree,e).findings[0].status,'unknown');
 const near=engine(true);near.masteries[0].availableEffects[0].stat+=' while on Full Life';
 assert.equal(projectMasteryAudit(tree,near).findings[0].status,'unknown');
 const many={nodes:Array.from({length:31},(_,i)=>i+1),masteryEffects:Object.fromEntries(Array.from({length:31},(_,i)=>[i+1,i+100]))};
 const a=projectMasteryAudit(many,{});
 assert.equal(a.allocatedCount,31);assert.equal(a.findings.length,30);assert.equal(a.truncated,true);
});
