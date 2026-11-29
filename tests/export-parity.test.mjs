import test from 'node:test';
import assert from 'node:assert/strict';
import {assertReimportParity,assertMasterySelections,reimportSnapshot} from '../src/export-parity.mjs';
const sample=()=>({level:90,tree:{nodes:[1,2],masteries:{2:123}},items:[{slot:'Flask 1',id:4,canonical_sha256:'a'.repeat(64),active:true,savedActive:true}],specs:{activeSpec:1},sets:{activeItemSetId:1},skills:{groups:[]},config:{enemyIsBoss:'Pinnacle'},stats:{Life:4000,TotalDPS:1000,EnergyShield:null}});
test('reimport compares complete state, finite metrics and item flag diagnostics',()=>{
 const a=sample(),b=sample();assert.doesNotThrow(()=>assertReimportParity(a,b));
 for(const [field,mutate] of [['items:0:active',x=>x.items[0].active=false],['tree',x=>x.tree.nodes.push(3)],['config',x=>x.config.enemyIsBoss='None'],['skills:groups:count',x=>x.skills.groups.push({index:1})],['sets',x=>x.sets.activeItemSetId=2],['level',x=>x.level=89],['stat:TotalDPS',x=>delete x.stats.TotalDPS],['stat:Life',x=>x.stats.Life=NaN]]){
  const x=sample();mutate(x);assert.throws(()=>assertReimportParity(a,x),e=>e.message==='EXPORT_REIMPORT_MISMATCH:'+field);
 }
});
test('mastery change must preserve other selections',()=>{
 assert.doesNotThrow(()=>assertMasterySelections({1:7,2:8},{masteryEffects:{2:8,1:7}}));
 assert.throws(()=>assertMasterySelections({1:7,2:8},{masteryEffects:{1:7}}),/MASTERY_UNREQUESTED_SELECTION_CHANGE/);
});

test('skill mismatch reports structural field only, never private values or unknown keys',()=>{
 const a=sample(),b=sample();
 a.skills.groups=[{gems:[{name:'private value A',level:20}]}];
 b.skills.groups=[{gems:[{name:'private value A',level:19}]}];
 assert.throws(()=>assertReimportParity(a,b),e=>e.message==='EXPORT_REIMPORT_MISMATCH:skills:groups:0:gems:0:level:value');
 b.skills.groups[0].gems[0].level=20;
 b.skills.groups[0].gems[0].name='private value B';
 assert.throws(()=>assertReimportParity(a,b),e=>e.message==='EXPORT_REIMPORT_MISMATCH:skills:groups:0:gems:0:name:value');
 b.skills.groups[0].gems[0].name='private value A';
 b.skills.groups[0]['secret-custom-key']='secret-custom-value';
 assert.throws(()=>assertReimportParity(a,b),e=>e.message==='EXPORT_REIMPORT_MISMATCH:skills:groups:0:field#1:value');
});

test('only absent versus false Full DPS inclusion is a semantic no-op',()=>{
 const a=sample(),b=sample();
 a.skills.groups=[{index:1,gems:[]}];
 b.skills.groups=[{index:1,gems:[],includeInFullDPS:false}];
 assert.doesNotThrow(()=>assertReimportParity(a,b));
 assert.doesNotThrow(()=>assertReimportParity(b,a));
 for(const bad of [true,null,'false',0]){
   b.skills.groups[0].includeInFullDPS=bad;
   assert.throws(()=>assertReimportParity(a,b),/skills:groups:0:includeInFullDPS:value/);
 }
 b.skills.groups[0].includeInFullDPS=false;
 b.skills.groups[0].enabled=false;
 assert.throws(()=>assertReimportParity(a,b),/skills:groups:0:enabled:value/);
});

test('default active skill index is equivalent only to absent index',()=>{
 const a=sample(),b=sample();a.skills.groups=[{index:1}];b.skills.groups=[{index:1,mainActiveSkill:1}];
 assert.doesNotThrow(()=>assertReimportParity(a,b));assert.doesNotThrow(()=>assertReimportParity(b,a));
 for(const v of [2,0,null,'1',false]){b.skills.groups[0].mainActiveSkill=v;assert.throws(()=>assertReimportParity(a,b),/mainActiveSkill:value/);}
});

test('canonical item digest is required and detects a modifier change even at identical scalar stats',async()=>{
 const client={listSpecs:async()=>({activeSpec:1}),listItemSets:async()=>({activeItemSetId:1})};
 const data={info:{level:90},tree:{nodes:[1,2]},items:[{slot:'Ring 1',id:4,name:'Synthetic',baseName:'Ruby Ring',raw:'PRIVATE imported text',canonicalRaw:'PRIVATE canonical mod'},{slot:'Ring 2',id:0}],skills:{groups:[]},config:{},stats:{Life:4000,TotalDPS:1000}};
 const a=await reimportSnapshot(client,data);
 assert.match(a.items[0].canonical_sha256,/^[a-f0-9]{64}$/);
 assert.equal(a.items[1].canonical_sha256,null);
 assert.doesNotMatch(JSON.stringify(a),/PRIVATE/);
 const equivalent=structuredClone(data);equivalent.items[0].raw='another representation';
 assertReimportParity(a,await reimportSnapshot(client,equivalent));
 equivalent.items[0].canonicalRaw='PRIVATE different mod';
 const b=await reimportSnapshot(client,equivalent);
 assert.throws(()=>assertReimportParity(a,b),/^Error: EXPORT_REIMPORT_MISMATCH:items:0:canonical_sha256$/);
 delete equivalent.items[0].canonicalRaw;
 await assert.rejects(()=>reimportSnapshot(client,equivalent),/^Error: EXPORT_REIMPORT_MISMATCH:items:canonical_missing$/);
 const missing=structuredClone(a);delete missing.items[0].canonical_sha256;
 assert.throws(()=>assertReimportParity(missing,missing),/^Error: EXPORT_REIMPORT_MISMATCH:items:0:canonical_missing$/);
});
