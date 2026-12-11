// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareSequence,verifySequence} from './sequence-experiment.mjs';
import {OBSERVATION_FIELDS,OBSERVATION_CONTEXT_FIELDS} from './inspection-result.mjs';
const declarations={nodes:[[4739,0],[54447,0]],masteries:[],
 groups:[{enabled:true,provided:false,gems:[{
 enabled:true,gameId:'Metadata/Items/Gems/SkillGemSpark',variantId:'Spark',effectId:'SparkPlayer',level:2}]}]};
const allocate={type:'allocate_passive',nodeId:18845};
const refund={type:'refund_passive',nodeId:18845};
const gem={type:'set_gem_level',groupIndex:1,gemIndex:1,effectId:'SparkPlayer',expectedLevel:2,level:3};
const field=value=>({status:'OBSERVED',value});
const node=(nodeId,type='Normal')=>({nodeId,mode:0,type,free:false,granted:false});
function build(dec){
 const level=dec.groups[0].gems[0].level;
 return {game:'poe2',sourceSha256:'a'.repeat(64),declaredActiveStructure:'VERIFIED_NATIVE_ACTIVE_SUBSET',
  structuralVerification:'PARTIAL',game1_0:'UNVERIFIED',inventory:[],
  observation:{game:'poe2',schemaVersion:1,
   context:Object.fromEntries(OBSERVATION_CONTEXT_FIELDS.map(k=>[k,field(k==='skill'?'Spark':1)])),
   stats:Object.fromEntries(OBSERVATION_FIELDS.map(k=>[k,field(k==='TotalDPS'?10*dec.nodes.length*level:10)]))},
  structure:{schemaVersion:1,coverage:'ACTIVE_STRUCTURE_CORE_SLOTS_ONLY',activeSkillSet:1,
   tree:{counts:{ordinary:dec.nodes.length-1,ascendancy:0,secondaryAscendancy:0,sockets:0,weaponSet1:0,weaponSet2:0},
    allocatedNodes:dec.nodes.map(([n])=>node(n,n===54447?'ClassStart':'Normal')),masterySelections:[]},
   equipped:[],skillGroups:[{index:1,gems:[{effectId:'SparkPlayer',name:'Spark',level,origin:'GEM',support:false}]}]}};
}
// Fake record payloads are confined to this pure test harness. Actual CI
// exercises all four native parsers on each fresh real-engine snapshot.
const markers=['POB2_INSPECT_V1','POB2_STRUCTURE_V1','POB2_DECLARATIONS_V1','POB2_INVENTORY_V1'];
const frame=(i,outcome)=>[...(i?[['POB2_EXPERIMENT_V1',outcome??'APPLIED\tNONE']]:[]),
 ...markers.map(m=>[m,String(i)])].map(([m,v])=>'POB2_SEQ_'+i+'\t'+m+'\t'+v).join('\n');
const end=(i,status='APPLIED')=>'POB2_SEQUENCE_END_V1\t'+i+'\t'+status;
test('ordered bounded plan carries prior declarations and never mutates original',()=>{
 const sequence=prepareSequence(declarations,[allocate,gem,refund,{...gem,expectedLevel:3,level:2}]);
 assert.deepEqual(sequence.plans[3].expected,declarations);
 assert.deepEqual(sequence.wire[0],['passive',['allocate_passive',18845]]);
 assert.equal(sequence.plans[1].expected.nodes.length,3);
 assert.equal(declarations.groups[0].gems[0].level,2);
 for(const ops of [[],[gem],Array(5).fill(gem),[allocate,allocate],[gem,gem],
  [refund,gem],[allocate,{type:'constructor'}],[allocate,{type:'__proto__'}],
  [allocate,{type:'set_gem_level',...gem,expectedLevel:3}]])
  assert.throws(()=>prepareSequence(declarations,ops),/POB2_EXPERIMENT_INVALID/);
});
test('every successful step is checked against sequential declared state',()=>{
 const sequence=prepareSequence(declarations,[allocate,gem]);
 const snapshots=[declarations,...sequence.plans.map(p=>p.expected)];
 const source=[frame(0),frame(1),frame(2),end(2)].join('\n');
 const read=(record,expected)=>{
  const i=Number(record.split('\n').find(s=>s.startsWith('POB2_INSPECT_V1\t')).split('\t')[1]);
  assert.deepEqual(expected,snapshots[i]);return build(expected);
 };
 const result=verifySequence(sequence,declarations,source,read);
 assert.equal(result.status,'APPLIED');assert.equal(result.steps.length,2);
 assert.equal(result.comparison.stats.TotalDPS.absolute,50);
 assert.equal(result.after.structure.skillGroups[0].gems[0].level,3);
 assert.throws(()=>verifySequence(sequence,declarations,source,(s,d)=>{
  const b=read(s,d);
  if(d.groups[0].gems[0].level===3)b.structure.tree.counts.ordinary++;
  return b;
 }),/POB2_EXPERIMENT_MISMATCH/);
});
test('refusal after a successful step discards partial result and verifies unchanged state at refusal',()=>{
 const sequence=prepareSequence(declarations,[allocate,{...gem,level:20},refund]);
 const source=[frame(0),frame(1),frame(2,'REJECTED\tR2_GEM_REQUIREMENT'),end(2,'REJECTED')].join('\n');
 const result=verifySequence(sequence,declarations,source,(s,d)=>build(d));
 assert.equal(result.status,'REJECTED');assert.equal(result.failedStep,2);
 assert.equal(result.appliedStepsBeforeRefusal,1);assert.equal(result.after,null);
 assert.equal(result.comparison,null);assert.deepEqual(result.steps,[]);
 assert.deepEqual(result.baseline,build(declarations));
 let count=0;
 assert.throws(()=>verifySequence(sequence,declarations,source,(s,d)=>{
  const b=build(d);if(++count===3)b.observation.stats.Life.value++;
  return b;
 }),/POB2_EXPERIMENT_MISMATCH/);
});
test('missing, duplicate, reordered, legacy, post-end and false completion records refuse',()=>{
 const seq=prepareSequence(declarations,[allocate,gem]);
 const f0=frame(0),f1=frame(1),f2=frame(2),done=end(2);
 for(const parts of [[f0,f1,done],[f0,f2,done],[f1,f0,f2,done],[f0,f1,f1,f2,done],
  [f0,f1,f2],[f0,f1,f2,done,done],[f0,f1,f2,done,f2],
  [f0,f1,f2,done,'POB2_INSPECT_V1\tbad'],
  [f0,f1,f2,end(2,'REJECTED')],[f0,f1,frame(2,'REJECTED\tR2_GEM_REQUIREMENT'),done],
  [f0,f1,f2,'POB2_SEQUENCE_END_V1\t3\tAPPLIED'],
  [f0,f1,f2.replace('POB2_SEQ_2\tPOB2_INVENTORY_V1','POB2_SEQ_2\tUNKNOWN'),done]])
  assert.throws(()=>verifySequence(seq,declarations,parts.join('\n'),(s,d)=>build(d)),/POB2_EXPERIMENT_MISMATCH/);
});

test('mixed weapon and gem sequence retains new inventory and verifies native rare proof at its own step',()=>{
 const dec=structuredClone(declarations);
 dec.weaponSet=1;dec.inventory=[1];dec.equipped={'Weapon 1':1};
 const op={type:'add_equip_rare_weapon',slot:'Weapon 1',expectedItemId:1,baseName:'Oak Greathammer',quality:20,
  implicitRoll:30,itemLevel:20,prefix:{modId:'LocalIncreasedPhysicalDamagePercent2',value:57},
  suffix:{modId:'LocalIncreasedAttackSpeed2',value:9}};
 const sequence=prepareSequence(dec,[op,gem]);
 const old={itemId:1,base:'Felled Greatclub',type:'Two Hand Mace',rarity:'NORMAL',quality:20,requirements:{level:1,str:0,dex:0,int:0}};
 const item={itemId:2,base:'Oak Greathammer',type:'Two Hand Mace',rarity:'RARE',quality:20,requirements:{level:8,str:11,dex:0,int:0}};
 const proof=[2,20,op.prefix.modId,57,op.suffix.modId,9,8,30,57,1.09];
 const snapshots=[dec,...sequence.plans.map(p=>p.expected)];
 const f1=frame(1)+'\nPOB2_SEQ_1\tPOB2_WEAPON_AFFIX_V1\t'+JSON.stringify(proof);
 const source=[frame(0),f1,frame(2),end(2)].join('\n');
 const read=(record,expected)=>{
  const i=Number(record.split('\n').find(s=>s.startsWith('POB2_INSPECT_V1\t')).split('\t')[1]);
  assert.deepEqual(expected,snapshots[i]);
  const b=build(expected);
  b.inventory=i===0?[structuredClone(old)]:[structuredClone(old),structuredClone(item)];
  b.structure.equipped=[{slot:'Weapon 1',...(i===0?old:item)}];
  return b;
 };
 const r=verifySequence(sequence,dec,source,read);
 assert.equal(r.steps[0].weaponAffixes.physicalMax,57);
 assert.equal(r.steps[1].weaponAffixes,undefined);
 assert.deepEqual(r.after.inventory,[old,item]);
 assert.equal(r.comparison.structure.equipment.length,1);
 assert.throws(()=>verifySequence(sequence,dec,source.replace(JSON.stringify(proof),JSON.stringify(proof.map((v,i)=>i===3?58:v))),read),/POB2_EXPERIMENT_MISMATCH/);
 assert.throws(()=>verifySequence(sequence,dec,source.replace(f1,frame(1)),read),/POB2_EXPERIMENT_MISMATCH/);
 assert.throws(()=>verifySequence(sequence,dec,source.replace(frame(2),frame(2)+'\nPOB2_SEQ_2\tPOB2_WEAPON_AFFIX_V1\t'+JSON.stringify(proof)),read),/POB2_EXPERIMENT_MISMATCH/);
 assert.throws(()=>verifySequence(sequence,dec,source,(s,d)=>{
  const b=read(s,d);if(d.groups[0].gems[0].level===3)b.inventory[1].quality=19;
  return b;
 }),/POB2_EXPERIMENT_MISMATCH/);
});
