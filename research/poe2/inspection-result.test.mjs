// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {readInspectionRecord,verifyInspectionIdentity,verifySyntheticInspection} from './inspection-result.mjs';
import {compareObservedInspections} from './compare-inspections.mjs';

const ctx='version=0.23.1|targetVersion=0_1|tree=0_5|class=Witch|primaryAscendancy=NONE|level=20|autoLevel=false|activeSpec=1|itemSet=1|configSet=1|weaponSet=1|mainGroup=1|skill=Spark|skillPart=!MISSING|enemyLevel=20|boss=None|effective=true|buffs=true|combat=true|configuredShock=false|configuredShockEffect=!MISSING|effectiveShock=false|enemyFireResist=0|enemyColdResist=0|enemyLightningResist=0|enemyChaosResist=0';
const stats='Life=300|LifeUnreserved=300|Mana=100|ManaUnreserved=100|EnergyShield=0|Spirit=10|SpiritReserved=10|SpiritUnreserved=-20|Str=10|Dex=10|Int=20|Armour=0|Evasion=0|EvadeChance=0|BlockChance=0|SpellBlockChance=0|FireResist=-60|ColdResist=-60|LightningResist=-60|ChaosResist=0|PhysicalMaximumHitTaken=300|FireMaximumHitTaken=187|ColdMaximumHitTaken=187|LightningMaximumHitTaken=187|ChaosMaximumHitTaken=300|TotalEHP=!NONFINITE|NetLifeRegen=-1.5|NetManaRegen=2.1e+1|NetEnergyShieldRegen=!MISSING|TotalDPS=12.5|AverageDamage=8|Speed=1.5|HitChance=100|ManaCost=5|ManaPerSecondCost=7.5|LifeCost=0|LifePerSecondCost=!MISSING|ESCost=!INVALID_TYPE|ESPerSecondCost=!MISSING|CurrentShock=0';
const row='POB2_INSPECT_V1\tpoe2|'+ctx+'|'+stats;
const expected=row.replace('POB2_INSPECT_V1','POB2_INSPECT_EXPECTED_V1');
const xml=Buffer.from('<?xml version="1.0" encoding="UTF-8"?>\n<PathOfBuilding2><Build targetVersion="0_1" level="20" className="Witch" characterLevelAutoMode="false"/><Tree activeSpec="1"><Spec treeVersion="0_5" classInternalId="1"/></Tree><Skills/></PathOfBuilding2>');
test('typed bounded readback preserves zero, negatives, finite values and missing reasons',()=>{
 const result=readInspectionRecord('Loading\n'+row+'\r\n');
 assert.equal(result.context.configuredShock.value,false);
 assert.deepEqual(result.stats.EnergyShield,{value:0,status:'OBSERVED'});
 assert.deepEqual(result.stats.SpiritUnreserved,{value:-20,status:'OBSERVED'});
 assert.deepEqual(result.stats.NetManaRegen,{value:21,status:'OBSERVED'});
 assert.deepEqual(result.stats.TotalEHP,{value:null,status:'NONFINITE'});
 assert.deepEqual(result.stats.ESCost,{value:null,status:'INVALID_TYPE'});
 assert.deepEqual(result.stats.NetEnergyShieldRegen,{value:null,status:'MISSING'});
});
test('wrong game, field order, duplicate, unknown, type, marker, version and output bounds refuse',()=>{
 for(const altered of ['',row+'\n'+row,row.replace('poe2','poe1'),row.replace('Life=300','Life=Infinity'),
  row.replace('Life=300','Life=!MISSING'),row.replace('Mana=100','Life=100'),
  row.replace('|Mana=100',''),row+'|Unknown=0',row.replace('effective=true','effective=false'),
  row.replace('autoLevel=false','autoLevel=0'),row.replace('version=0.23.1','version=1.0.0'),
  row.replace('CurrentShock=0','CurrentShock=!UNKNOWN'),row.replace('level=20','level=101'),
  row.replace('TotalDPS=12.5','TotalDPS=1e999'),'a'.repeat(1024*1024+1)])
  assert.throws(()=>readInspectionRecord(altered),/SMOKE_/);
 assert.throws(()=>readInspectionRecord(expected),/SMOKE_MARKER_COUNT/);
});
test('actual engine identity and all observed fields must agree with preflight and fixture',()=>{
 const ok=verifySyntheticInspection(xml,expected,row);
 assert.match(ok.sourceSha256,/^[a-f0-9]{64}$/);
 assert.equal(ok.observation.stats.TotalDPS.value,12.5);
 assert.equal(ok.structuralVerification,'PARTIAL');
 assert.equal(ok.game1_0,'UNVERIFIED');
 for(const altered of [row.replace('level=20','level=21'),row.replace('class=Witch','class=Warrior'),
  row.replace('tree=0_5','tree=0_4'),row.replace('TotalDPS=12.5','TotalDPS=12.6'),
  row.replace('SpiritUnreserved=-20','SpiritUnreserved=-19'),row.replace('ESCost=!INVALID_TYPE','ESCost=0')])
  assert.throws(()=>verifySyntheticInspection(xml,expected,altered),/SMOKE_REPEAT_MISMATCH/);
 assert.throws(()=>verifyInspectionIdentity({game:'poe1'},readInspectionRecord(row)),/SMOKE_REPEAT_MISMATCH/);
});

function inspected(record=row,itemId=1){
 return {game:'poe2',sourceSha256:'a'.repeat(64),observation:readInspectionRecord(record),
  structure:{schemaVersion:1,activeSkillSet:1,coverage:'ACTIVE_STRUCTURE_CORE_SLOTS_ONLY',
   tree:{allocatedNodes:[]},skillGroups:[],equipped:[{slot:'Amulet',itemId,base:'Bloodstone Amulet',type:'Amulet'}]},
  structuralVerification:'PARTIAL',game1_0:'UNVERIFIED'};
}
test('comparison keeps partial context, native deltas, unknowns and local item identity separate',()=>{
 const a=inspected(),b=inspected(row.replace('TotalDPS=12.5','TotalDPS=25').replace('FireResist=-60','FireResist=-50'),2);
 const c=compareObservedInspections(a,b);
 assert.equal(c.context.status,'OBSERVED_CONTEXT_MATCH_PARTIAL');
 assert.equal(c.context.fullEquivalence,'NOT_ESTABLISHED');
 assert.ok(c.context.unknown.includes('skillPart'));
 assert.equal(c.stats.TotalDPS.absolute,12.5);assert.equal(c.stats.TotalDPS.percent,100);
 assert.equal(c.stats.FireResist.absolute,10);assert.equal(c.stats.FireResist.percent,null);
 assert.equal(c.stats.TotalEHP.status,'UNAVAILABLE');assert.equal(c.stats.TotalEHP.absolute,null);
 assert.equal(c.stats.EnergyShield.absolute,0);assert.equal(c.stats.EnergyShield.percent,null);
 assert.equal(c.structure.equipment.length,0);
 assert.equal(c.ranking,'NOT_PERFORMED');
});
test('different enemy or skill set suppresses deltas; structural change remains visible',()=>{
 const a=inspected(),b=inspected(row.replace('enemyLevel=20','enemyLevel=21'));
 b.structure.equipped[0].base='Solar Amulet';
 const c=compareObservedInspections(a,b);
 assert.equal(c.context.status,'OBSERVED_CONTEXT_MISMATCH');
 assert.deepEqual(c.context.differences,['enemyLevel']);
 assert.equal(c.stats,null);assert.equal(c.structure.equipment[0].key,'Amulet');
 b.observation=a.observation;b.structure.activeSkillSet=2;
 assert.deepEqual(compareObservedInspections(a,b).context.differences,['activeSkillSet']);
});
test('different actual primary ascendancy is a different calculation context',()=>{
 const a=inspected(),b=inspected(row.replace('primaryAscendancy=NONE','primaryAscendancy=Witch1'));
 const c=compareObservedInspections(a,b);
 assert.deepEqual(c.context.differences,['primaryAscendancy']);
 assert.equal(c.stats,null);
 for(const invalid of ['!MISSING','Witch 1','bad/value',''])assert.throws(
  ()=>readInspectionRecord(row.replace('primaryAscendancy=NONE','primaryAscendancy='+invalid)),/SMOKE_/);
});
test('invalid provenance, missing field and nonfinite fabricated value refuse',()=>{
 const a=inspected();
 for(const mutate of [x=>x.game='poe1',x=>x.sourceSha256='bad',x=>delete x.observation.stats.Life,
  x=>x.observation.stats.TotalDPS.value=Infinity,x=>x.game1_0='VERIFIED']){
  const b=structuredClone(a);mutate(b);
  assert.throws(()=>compareObservedInspections(a,b),/INSPECT_COMPARISON_INVALID/);
 }
});

test('same allocated node IDs can have different native attribute choices',()=>{
 const a=inspected(),b=inspected(row.replace('Str=10','Str=15').replace('Int=20','Int=15'));
 a.attributeChoices=[[123,'Intelligence']];b.attributeChoices=[[123,'Strength']];
 const c=compareObservedInspections(a,b);
 assert.deepEqual(c.structure.attributeChoices,[{key:123,before:'Intelligence',after:'Strength'}]);
 assert.equal(c.stats.Str.absolute,5);
 delete b.attributeChoices;
 assert.equal(compareObservedInspections(a,b).structure.attributeChoices,null);
});
