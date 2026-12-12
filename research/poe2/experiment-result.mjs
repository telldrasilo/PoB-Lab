// SPDX-License-Identifier: GPL-3.0-only
// Shared bounded result validation for the internal one-operation experiments.
import {isDeepStrictEqual} from 'node:util';
import {compareObservedInspections} from './compare-inspections.mjs';
const mismatch=()=>{throw Error('POB2_EXPERIMENT_MISMATCH');};
const gemReasons=['R2_GEM_REQUIREMENT','R2_GEM_REQUIREMENT_UNKNOWN','R2_INVALID_GEM_LEVEL',
 'R2_UNSUPPORTED_GEM','R2_GEM_IDENTITY','R2_INVALID_GEM_INDEX'];
const passiveReasons=['R2_PASSIVE_CONTEXT','R2_PASSIVE_ID','R2_PASSIVE_PATH',
 'R2_PASSIVE_BUDGET','R2_PASSIVE_DEPENDENTS'];
function knownReason(type,reason){
 if(type==='set_gem_level')return gemReasons.includes(reason);
 if(type==='allocate_passive')return passiveReasons.includes(reason)&&reason!=='R2_PASSIVE_DEPENDENTS';
 if(type==='refund_passive')return ['R2_PASSIVE_CONTEXT','R2_PASSIVE_ID','R2_PASSIVE_DEPENDENTS'].includes(reason);
 if(type==='equip_inventory_item')return ['R2_ITEM_SLOT','R2_ITEM_REQUIREMENT','R2_ITEM_REQUIREMENT_UNKNOWN'].includes(reason);
 if(type==='add_equip_weapon')return ['R2_ITEM_SLOT','R2_ITEM_REQUIREMENT','R2_ITEM_REQUIREMENT_UNKNOWN',
  'R2_ITEM_BASE','R2_ITEM_IMPLICIT'].includes(reason);
 if(type==='add_equip_rare_weapon')return ['R2_ITEM_SLOT','R2_ITEM_REQUIREMENT','R2_ITEM_REQUIREMENT_UNKNOWN',
  'R2_ITEM_BASE','R2_ITEM_IMPLICIT','R2_ITEM_AFFIX'].includes(reason);
 return false;
}
export function readExperimentOutcome(stdout,type='set_gem_level'){
 if(typeof stdout!=='string'||Buffer.byteLength(stdout)>1024*1024)mismatch();
 const rows=stdout.split(/\r?\n/).filter(x=>x.startsWith('POB2_EXPERIMENT_V1'));
 if(rows.length!==1)mismatch();
 const parts=rows[0].split('\t');
 if(parts.length!==3||parts[0]!=='POB2_EXPERIMENT_V1')mismatch();
 if(parts[1]==='APPLIED'&&parts[2]==='NONE')return {status:'APPLIED',reason:null};
 if(parts[1]==='REJECTED'&&knownReason(type,parts[2]))
  return {status:'REJECTED',reason:parts[2]};
 mismatch();
}
export function finishExperiment(plan,before,after,outcome,checkApplied,checkInventory){
 if(before.sourceSha256!==after.sourceSha256||
  before.declaredActiveStructure!=='VERIFIED_NATIVE_ACTIVE_SUBSET'||
  after.declaredActiveStructure!=='VERIFIED_NATIVE_ACTIVE_SUBSET'||
  !isDeepStrictEqual(before.attributeChoices,after.attributeChoices)||!isDeepStrictEqual(before.setCatalog,after.setCatalog))mismatch();
 if(['add_equip_weapon','add_equip_rare_weapon'].includes(plan.operation.type)&&outcome.status==='APPLIED'){
  if(typeof checkInventory!=='function')mismatch();
  checkInventory();
 }else if(!isDeepStrictEqual(before.inventory,after.inventory))mismatch();
 if(outcome.status==='REJECTED'){
  if(!knownReason(plan.operation.type,outcome.reason)||!isDeepStrictEqual(before,after))mismatch();
 }else if(outcome.status==='APPLIED'&&outcome.reason===null){
  checkApplied();
  for(const key of ['version','targetVersion','tree','class','primaryAscendancy','level','autoLevel','activeSpec','itemSet',
   'configSet','weaponSet','mainGroup','skill','skillPart','enemyLevel','boss','effective','buffs','combat',
   'configuredShock','configuredShockEffect']){
   if(!isDeepStrictEqual(before.observation.context[key],after.observation.context[key]))mismatch();
  }
 }else mismatch();
 return {game:'poe2',operation:plan.operation,status:outcome.status,reason:outcome.reason,
  before,after,comparison:compareObservedInspections(before,after),
  candidatePersistence:'NOT_PERFORMED',independentReimport:'NOT_RUN',game1_0:'UNVERIFIED'};
}
