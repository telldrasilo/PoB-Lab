// SPDX-License-Identifier: GPL-3.0-only
// Candidate only. The trusted supervisor owns isolation and actual native readback.
import {createHash} from 'node:crypto';
import {decodeNativeDeclarations,verifyNativeTreeJewels,verifyExtraSockets,verifyNativeMinion} from './native-declarations.mjs';
import {OBSERVATION_FIELDS,OBSERVATION_CONTEXT_FIELDS,verifyInspectionIdentity} from './inspection-result.mjs';
import {projectActiveStructure} from './structure-result.mjs';
import {POE2_PROFILE} from './engine-profile.mjs';
const texts=new Set(['version','targetVersion','tree','class','primaryAscendancy','skill','boss']);
const flags=new Set(['autoLevel','effective','buffs','combat','configuredShock','effectiveShock']);
const invalid=()=>{throw Error('POB2_IMPORT_RESULT_INVALID');};
function project(record,keys,context=false){
 return Object.fromEntries(keys.map(k=>{
  const f=record?.[k];if(!f||typeof f!=='object')invalid();
  const {value,status}=f;
  if(status==='OBSERVED'){
   if(context&&texts.has(k)){if(typeof value!=='string'||!value||Buffer.byteLength(value)>120||/[\x00-\x1f\x7f|]/.test(value))invalid();}
   else if(context&&flags.has(k)){if(typeof value!=='boolean')invalid();}
   else if(typeof value!=='number'||!Number.isFinite(value))invalid();
  }else if(!['MISSING','INVALID_TYPE','NONFINITE'].includes(status)||value!==null)invalid();
  return [k,{value,status}];
 }));
}
export function createPoe2ImportAdapter({inspect}={}){
 if(typeof inspect!=='function')throw Error('INVALID_POE2_ADAPTER');
 let busy=false,quarantined=false;
 return async(input,format)=>{
  if(quarantined)throw Error('POB2_ENGINE_QUARANTINED');
  if(busy)throw Error('POB2_ENGINE_BUSY');
  const prepared=decodeNativeDeclarations(input,format);
  const sourceSha256=createHash('sha256').update(prepared.xml,'utf8').digest('hex');
  busy=true;
  try{
   const r=await inspect(input,format);
   if(r?.game!=='poe2'||r.sourceSha256!==sourceSha256||r.declaredActiveStructure!=='VERIFIED_NATIVE_ACTIVE_SUBSET'||r.structuralVerification!=='PARTIAL'||r.game1_0!=='UNVERIFIED'||r.observation?.game!=='poe2'||r.observation.schemaVersion!==1)invalid();
   const observation={game:'poe2',schemaVersion:1,context:project(r.observation.context,OBSERVATION_CONTEXT_FIELDS,true),stats:project(r.observation.stats,OBSERVATION_FIELDS)};
   verifyInspectionIdentity(prepared.expected,observation);
   if(observation.context.version.value!==POE2_PROFILE.engineVersion||observation.context.effective.value!==true||observation.context.weaponSet.value!==prepared.declarations.weaponSet||!(observation.stats.Life.value>=1))invalid();
   const structure=projectActiveStructure(r.structure);
   if(structure.activeSkillSet!==prepared.declarations.skillSet)invalid();
   const treeJewels=verifyNativeTreeJewels(prepared.declarations,structure,r.treeJewels,sourceSha256);
   const minion=verifyNativeMinion(observation,r.minion,sourceSha256);
   const itemModifierLimitations=treeJewels.filter(row=>row[4]==='PREFIX_EFFECT_UNMODELED')
    .map(([socketId,itemId])=>({socketId,itemId,modifier:'Increased Effect of Prefixes',status:'UNMODELED'}));
   if(treeJewels.some(row=>row[4]==='FROM_NOTHING_VARASHTA')){
    itemModifierLimitations.push(
     {itemId:9,modifier:'Maximum stacks of Puppet Master',status:'PARTIALLY_PARSED'},
     {itemId:9,modifier:'Mana Cost Efficiency of Command Skills',status:'PARTIALLY_PARSED'},
     {itemId:9,modifier:'Bonded: Temporary Minion Skill summon limit',status:'UNMODELED'},
     {itemId:13,modifier:'Bonded: Minion revival speed',status:'UNMODELED'});
   }
   if(treeJewels.some(row=>row[4]==='ORACLE_ADORNED_RADIUS')){
    for(const itemId of [1,5,6,7,8,10,12,28]){
     itemModifierLimitations.push({itemId,modifier:'Increased Effect of Suffixes',status:'UNMODELED'});
    }
    itemModifierLimitations.push(
     {itemId:26,modifier:'Bonded rune properties',status:'UNMODELED'},
     {itemId:30,modifier:'Bonded: Command Skill cooldown recovery',status:'UNMODELED'},
     {itemId:32,modifier:'Movement Speed modifiers applying to Energy Shield Recharge Rate',status:'UNMODELED'});
   }
   if(treeJewels.some(row=>row[4]==='TIME_LOST_SAPPHIRE_INFERNALIST')){
    for(const itemId of [1,4,9]){
     itemModifierLimitations.push({itemId,modifier:'Increased Effect of Suffixes',status:'UNMODELED'});
    }
    for(const itemId of [11,15,16,21,24,25]){
     itemModifierLimitations.push({itemId,modifier:'Runic Ward properties',status:'PARTIALLY_PARSED'});
    }
    itemModifierLimitations.push(
     {itemId:11,modifier:'Remnant pickup range',status:'UNMODELED'},
     {itemId:14,modifier:'Headhunter modifier gain on rare kills',status:'UNMODELED'},
     {itemId:24,modifier:'Bonded rune properties',status:'UNMODELED'});
   }
   const itemSockets=verifyExtraSockets(prepared.declarations,structure,r.extraSockets,sourceSha256);
   if(structure.omittedOccupiedSlots!==treeJewels.length+itemSockets)invalid();
   return {game:'poe2',sourceSha256,observation,structure,
    ...(treeJewels.length?{treeJewels}:{}),...(r.extraSockets?{extraSockets:r.extraSockets}:{}),
    ...(itemModifierLimitations.length?{itemModifierLimitations}:{}),
    ...(minion?{minion}:{}),
    declaredActiveStructure:'VERIFIED_NATIVE_ACTIVE_SUBSET',structuralVerification:'PARTIAL',game1_0:'UNVERIFIED'};
  }catch(e){
   if(e?.message==='INSPECT_CLOSE_UNCONFIRMED'){quarantined=true;throw Error('POB2_ENGINE_QUARANTINED');}
   throw Error('POB2_IMPORT_FAILED');
  }finally{busy=false;}
 };
}
