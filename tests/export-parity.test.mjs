import test from 'node:test';
import assert from 'node:assert/strict';
import {assertReimportParity,assertMasterySelections} from '../src/export-parity.mjs';
const sample=()=>({level:90,tree:{nodes:[1,2],masteries:{2:123}},items:[{slot:'Flask 1',id:4,active:true,savedActive:true}],specs:{activeSpec:1},sets:{activeItemSetId:1},skills:{groups:[]},config:{enemyIsBoss:'Pinnacle'},stats:{Life:4000,TotalDPS:1000,EnergyShield:null}});
test('reimport compares complete state, finite metrics and item flag diagnostics',()=>{
 const a=sample(),b=sample();assert.doesNotThrow(()=>assertReimportParity(a,b));
 for(const [field,mutate] of [['items:0:active',x=>x.items[0].active=false],['tree',x=>x.tree.nodes.push(3)],['config',x=>x.config.enemyIsBoss='None'],['skills',x=>x.skills.groups.push({index:1})],['sets',x=>x.sets.activeItemSetId=2],['level',x=>x.level=89],['stat:TotalDPS',x=>delete x.stats.TotalDPS],['stat:Life',x=>x.stats.Life=NaN]]){
  const x=sample();mutate(x);assert.throws(()=>assertReimportParity(a,x),e=>e.message==='EXPORT_REIMPORT_MISMATCH:'+field);
 }
});
test('mastery change must preserve other selections',()=>{
 assert.doesNotThrow(()=>assertMasterySelections({1:7,2:8},{masteryEffects:{2:8,1:7}}));
 assert.throws(()=>assertMasterySelections({1:7,2:8},{masteryEffects:{1:7}}),/MASTERY_UNREQUESTED_SELECTION_CHANGE/);
});
