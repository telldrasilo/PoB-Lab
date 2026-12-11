// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyPublicCampaignRepeat} from './public-campaign-result.mjs';
const fixture={key:'oracle25',sourceSha256:'a'.repeat(64),level:25,className:'Druid',ascendancy:'Druid1',mainGroup:2,skill:'Bonestorm',nodes:35,attrs:8,groups:8,gems:20,items:13};
const field=value=>({status:'OBSERVED',value});
function result(){
 return {game:'poe2',sourceSha256:fixture.sourceSha256,declaredActiveStructure:'VERIFIED_NATIVE_ACTIVE_SUBSET',
  structuralVerification:'PARTIAL',game1_0:'UNVERIFIED',setCatalog:{specCount:1,skillSetIds:[1],itemSetIds:[1]},
  attributeChoices:Array.from({length:8},(_,i)=>[i+1,'Strength']),inventory:Array.from({length:13},(_,i)=>({itemId:i+1})),
  observation:{game:'poe2',schemaVersion:1,context:Object.fromEntries(Object.entries({version:'0.23.1',targetVersion:'0_1',tree:'0_5',level:25,
   class:'Druid',primaryAscendancy:'Druid1',autoLevel:false,activeSpec:1,itemSet:1,configSet:1,mainGroup:2,skill:'Bonestorm',effective:true,
   weaponSet:1,skillPart:1,enemyLevel:25,boss:'None',buffs:true,combat:true}).map(([k,v])=>[k,field(v)])),
   stats:{Life:field(100),EnergyShield:field(0),Mana:field(100),Spirit:field(30),TotalDPS:field(10),AverageDamage:field(5)}},
  structure:{schemaVersion:1,coverage:'ACTIVE_STRUCTURE_CORE_SLOTS_ONLY',activeSkillSet:1,omittedOccupiedSlots:0,
   tree:{allocatedNodes:Array.from({length:35},(_,i)=>({nodeId:i+1}))},
   skillGroups:Array.from({length:8},(_,i)=>({gems:Array(i<4?3:2).fill({})})),equipped:Array.from({length:13},(_,i)=>({itemId:i+1}))}};
}
test('fixed public repeat accepts identical projected receipts, not release or GUI parity',()=>{
 const a=result(),proof=verifyPublicCampaignRepeat(fixture,a,structuredClone(a));
 assert.equal(proof.result,'VERIFIED_PUBLIC_CAMPAIGN_REPEAT_PARTIAL');
 assert.deepEqual(proof.stats.EnergyShield,field(0));assert.equal(proof.game1_0,'UNVERIFIED');assert.equal(proof.gui,'NOT_RUN');
 assert.equal(proof.independentReimport,'NOT_RUN');assert.equal(proof.live,'NOT_RUN');
 assert.equal(Object.hasOwn(proof,'inventory'),false);
});
test('refuse divergent numerical or structural readback in the second process',()=>{
 const a=result();for(const change of [x=>x.observation.stats.Life.value++,x=>x.attributeChoices[0][1]='Dexterity',x=>x.structure.skillGroups.pop()]){
  const b=structuredClone(a);change(b);assert.throws(()=>verifyPublicCampaignRepeat(fixture,a,b),/POB2_PUBLIC_REPEAT_MISMATCH/);
 }
});
test('even repeatable wrong skill/config, lost content and unavailable damage refuse',()=>{
 for(const change of [x=>x.observation.context.skill=field('Chaos Bolt'),x=>x.observation.context.configSet=field(2),
  x=>x.observation.context.primaryAscendancy=field('NONE'),x=>x.sourceSha256='b'.repeat(64),
  x=>x.structure.equipped.pop(),x=>x.structure.tree.allocatedNodes.pop(),x=>x.attributeChoices.pop(),
  x=>x.observation.stats.Life=field(0),x=>{x.observation.stats.TotalDPS=field(0);x.observation.stats.AverageDamage={status:'MISSING',value:null};},
  x=>x.game1_0='VERIFIED']){
  const a=result();change(a);assert.throws(()=>verifyPublicCampaignRepeat(fixture,a,structuredClone(a)),/POB2_PUBLIC_REPEAT_MISMATCH/);
 }
});
test('a valid hit measurement can be reported when TotalDPS is unavailable without inventing DPS',()=>{
 const a=result();a.observation.stats.TotalDPS={status:'MISSING',value:null};
 const proof=verifyPublicCampaignRepeat(fixture,a,structuredClone(a));assert.deepEqual(proof.stats.TotalDPS,{status:'MISSING',value:null});
});
