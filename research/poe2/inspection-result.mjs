// SPDX-License-Identifier: GPL-3.0-only
// Strict internal observation readback; no raw stdout/engine exceptions returned.
import {isDeepStrictEqual} from 'node:util';
import {createHash} from 'node:crypto';
import {assertPob2Identity} from './import-build.mjs';
import {prepareNativeFixture} from './native-import-check.mjs';
import {POE2_PROFILE} from './engine-profile.mjs';

const MAX=1024*1024;
export const OBSERVATION_FIELDS=Object.freeze([
 'Life','LifeUnreserved','Mana','ManaUnreserved','EnergyShield',
 'Spirit','SpiritReserved','SpiritUnreserved','Str','Dex','Int','Armour','Evasion',
 'EvadeChance','BlockChance','SpellBlockChance','FireResist','ColdResist','LightningResist','ChaosResist',
 'PhysicalMaximumHitTaken','FireMaximumHitTaken','ColdMaximumHitTaken','LightningMaximumHitTaken',
 'ChaosMaximumHitTaken','TotalEHP','NetLifeRegen','NetManaRegen','NetEnergyShieldRegen',
 'TotalDPS','AverageDamage','Speed','HitChance','ManaCost','ManaPerSecondCost',
 'LifeCost','LifePerSecondCost','ESCost','ESPerSecondCost','CurrentShock'
]);
export const OBSERVATION_CONTEXT_FIELDS=Object.freeze([
 'version','targetVersion','tree','class','primaryAscendancy','level','autoLevel','activeSpec','itemSet','configSet',
 'weaponSet','mainGroup','skill','skillPart','enemyLevel','boss','effective','buffs','combat',
 'configuredShock','configuredShockEffect','effectiveShock','enemyFireResist','enemyColdResist',
 'enemyLightningResist','enemyChaosResist'
]);
const textFields=new Set(['version','targetVersion','tree','class','primaryAscendancy','skill','boss']);
const flags=new Set(['autoLevel','effective','buffs','combat','configuredShock','effectiveShock']);
const classes=new Set(['Ranger','Huntress','Warrior','Mercenary','Druid','Witch','Sorceress','Monk']);
const reason=new Set(['MISSING','INVALID_TYPE','NONFINITE']);
const fail=()=>{throw Error('SMOKE_RECORD_INVALID');};
function readField(raw,name,kind){
 const prefix=name+'=';
 if(!raw.startsWith(prefix))fail();
 const value=raw.slice(prefix.length);
 if(value.startsWith('!')){
  if(!reason.has(value.slice(1)))fail();
  return {value:null,status:value.slice(1)};
 }
 if(kind==='text'){
  if(!value||Buffer.byteLength(value)>120||/[\x00-\x1f\x7f|]/.test(value))fail();
  return {value,status:'OBSERVED'};
 }
 if(kind==='flag'){
  if(value!=='true'&&value!=='false')fail();
  return {value:value==='true',status:'OBSERVED'};
 }
 if(!/^-?(?:\d+(?:\.\d+)?)(?:[eE][+-]?\d+)?$/.test(value))fail();
 const n=Number(value);
 if(!Number.isFinite(n))fail();
 return {value:Object.is(n,-0)?0:n,status:'OBSERVED'};
}
export function readInspectionRecord(stdout,kind='actual'){
 if(typeof stdout!=='string'||Buffer.byteLength(stdout)>MAX)throw Error('SMOKE_OUTPUT_LIMIT');
 const marker=kind==='actual'?'POB2_INSPECT_V1':kind==='expected'?'POB2_INSPECT_EXPECTED_V1':null;
 if(!marker)fail();
 const rows=stdout.split(/\r?\n/).filter(s=>s.startsWith(marker));
 if(rows.length!==1)throw Error('SMOKE_MARKER_COUNT');
 const parts=rows[0].split('|');
 if(parts.shift()!==marker+'\tpoe2'||parts.length!==OBSERVATION_CONTEXT_FIELDS.length+OBSERVATION_FIELDS.length)fail();
 let index=0;
 const context={},stats={};
 for(const name of OBSERVATION_CONTEXT_FIELDS)context[name]=readField(parts[index++],name,textFields.has(name)?'text':flags.has(name)?'flag':'number');
 for(const name of OBSERVATION_FIELDS)stats[name]=readField(parts[index++],name,'number');
 const v=name=>context[name].value;
 if(v('version')!==POE2_PROFILE.engineVersion||v('targetVersion')!==POE2_PROFILE.targetVersion||!POE2_PROFILE.treeVersions.includes(v('tree'))||
  !classes.has(v('class'))||!/^[A-Za-z][A-Za-z0-9_]{0,79}$/.test(v('primaryAscendancy')??'')||!Number.isInteger(v('level'))||v('level')<1||v('level')>100||
  typeof v('autoLevel')!=='boolean'||!Number.isInteger(v('activeSpec'))||v('activeSpec')<1||v('activeSpec')>30||
  ![1,2].includes(v('weaponSet'))||typeof v('skill')!=='string'||
  (v('boss')!==null&&!['None','Boss','Pinnacle','Uber'].includes(v('boss')))||
  v('effective')!==true||typeof v('effectiveShock')!=='boolean'||
  stats.Life.value===null||stats.Life.value<1)fail();
 return {game:'poe2',schemaVersion:1,context,stats};
}
export function verifyInspectionIdentity(expected,record){
 const c=record.context;
 try{assertPob2Identity(expected,{game:record.game,level:c.level.value,className:c.class.value,
   targetVersion:c.targetVersion.value,autoLevel:c.autoLevel.value,activeSpec:c.activeSpec.value,treeVersion:c.tree.value});}
 catch{throw Error('SMOKE_REPEAT_MISMATCH');}
 return record;
}
// The caller-provided XML path remains outside this pure helper. CI only
// supplies its own synthetic bytes; positive scalar parity is not full REIMPORT.
export function verifySyntheticInspection(bytes,expectedOutput,actualOutput){
 const {expected}=prepareNativeFixture(bytes);
 const a=verifyInspectionIdentity(expected,readInspectionRecord(expectedOutput,'expected'));
 return verifySyntheticObservation(bytes,a,readInspectionRecord(actualOutput));
}
export function verifySyntheticObservation(bytes,expectedRecord,actualRecord){
 const {expected}=prepareNativeFixture(bytes);
 const a=verifyInspectionIdentity(expected,expectedRecord);
 const b=verifyInspectionIdentity(expected,actualRecord);
 if(!isDeepStrictEqual(a,b)||b.stats.TotalDPS.value===null||b.stats.TotalDPS.value<=0)
  throw Error('SMOKE_REPEAT_MISMATCH');
 return {sourceSha256:createHash('sha256').update(bytes).digest('hex'),
  observation:b,structuralVerification:'PARTIAL',game1_0:'UNVERIFIED'};
}
