import test from 'node:test';
import assert from 'node:assert/strict';
import {projectMasteryAudit,LIFE_ARMOUR_EFFECT,FIRE_IGNITE_EFFECT} from '../src/mastery-audit.mjs';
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

const fireTree={treeVersion:'3_30',nodes:[19749],masteryEffects:{19749:6216}};
const fireEngine={masteries:[{nodeId:19749,nodeName:'Fire Mastery',allocatedEffect:6216,availableEffects:[{effectId:6216,stat:'Critical Strikes do not inherently Ignite, 100% increased Damage with Hits against Ignited Enemies'}]}]};
const fireObservation=(configured,effective)=>({
 scenario:configured===null?{}:{conditionEnemyIgnited:configured},
 enemyAilmentState:['Ignite','Chill','Freeze','Shock','Scorch','Brittle','Sap'].map(name=>({name,configured:name==='Ignite'?configured:null,effective:name==='Ignite'?effective:false,configured_magnitude:null,applied_magnitude:null}))
});
test('Fire Mastery is conditional in both observed states, not permanently inactive',()=>{
 for(const [configured,effective] of [[null,false],[false,false],[true,true],[false,true]]){
  const f=projectMasteryAudit(fireTree,fireEngine,fireObservation(configured,effective)).findings[0];
  assert.equal(f.status,'conditional');
  assert.equal(f.reason,effective?'EFFECTIVE_IGNITE_ON':'EFFECTIVE_IGNITE_OFF');
  assert.deepEqual(f.evidence.ignite,{configured,effective});
  assert.equal(f.evidence.uptime,'UNVERIFIED');
  assert.equal(f.evidence.inherent_critical_ignite,'DISABLED_BY_SELECTED_EFFECT');
  assert.equal(f.suggestedAction,'COMPARE_MATCHED_IGNITE_SCENARIOS');
  assert.equal(f.scope,'CONDITIONAL_HIT_BONUS_ONLY');
 }
 assert.equal(FIRE_IGNITE_EFFECT,fireEngine.masteries[0].availableEffects[0].stat.toLowerCase());
});
test('Fire Mastery unknown observation, changed text/version or unverified selection never imply an inactive mastery',()=>{
 for(const fault of [
  o=>delete o.enemyAilmentState,
  o=>o.enemyAilmentState[0].effective=null,
  o=>o.enemyAilmentState[0].configured=true,
  o=>o.enemyAilmentState[0].configured_magnitude=10,
  o=>o.enemyAilmentState[1].name='Ignite',
  o=>o.enemyAilmentState[1].name='Other',
  o=>o.scenario.conditionEnemyIgnited=null,
  o=>o.scenario.conditionEnemyIgnited='false'
 ]){
  const o=fireObservation(false,false);fault(o);
  const f=projectMasteryAudit(fireTree,fireEngine,o).findings[0];
  assert.equal(f.status,'conditional');assert.equal(f.reason,'EFFECTIVE_IGNITE_UNOBSERVED');assert.equal(f.evidence.ignite,null);
 }
 assert.equal(projectMasteryAudit(fireTree,fireEngine).findings[0].reason,'EFFECTIVE_IGNITE_UNOBSERVED');
 assert.equal(projectMasteryAudit({...fireTree,treeVersion:'3_29'},fireEngine,fireObservation(false,false)).findings[0].status,'unknown');
 const other=structuredClone(fireEngine);other.masteries[0].availableEffects[0].stat+=' for spells';
 assert.equal(projectMasteryAudit(fireTree,other,fireObservation(false,false)).findings[0].status,'unknown');
 other.masteries[0].allocatedEffect=2;
 assert.equal(projectMasteryAudit(fireTree,other,fireObservation(false,false)).findings[0].reason,'SELECTION_EVIDENCE_INCOMPLETE');
});
