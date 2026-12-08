// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {readInspectionRecord,verifyInspectionIdentity,verifySyntheticInspection} from './inspection-result.mjs';

const ctx='version=0.23.1|targetVersion=0_1|tree=0_5|class=Witch|level=20|autoLevel=false|activeSpec=1|itemSet=1|configSet=1|weaponSet=1|mainGroup=1|skill=Spark|skillPart=!MISSING|enemyLevel=20|boss=None|effective=true|buffs=true|combat=true|configuredShock=false|configuredShockEffect=!MISSING|effectiveShock=false|enemyFireResist=0|enemyColdResist=0|enemyLightningResist=0|enemyChaosResist=0';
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
