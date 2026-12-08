// SPDX-License-Identifier: GPL-3.0-only
// Existing inventory item IDs only; initial profile is normal same-type
// two-handed primary weapons, first weapon set, no other hand occupied.
import {isDeepStrictEqual} from 'node:util';
import {finishExperiment} from './experiment-result.mjs';
const invalid=()=>{throw Error('POB2_EXPERIMENT_INVALID');};
const mismatch=()=>{throw Error('POB2_EXPERIMENT_MISMATCH');};
const id=n=>Number.isSafeInteger(n)&&n>=1&&n<=2147483647;
export function prepareEquipmentExperiment(declarations,operation){
 const keys=['type','slot','expectedItemId','itemId'];
 if(!operation||typeof operation!=='object'||Array.isArray(operation)||
  Object.keys(operation).length!==keys.length||keys.some(k=>!Object.hasOwn(operation,k))||
  operation.type!=='equip_inventory_item'||operation.slot!=='Weapon 1'||
  !id(operation.expectedItemId)||!id(operation.itemId)||operation.expectedItemId===operation.itemId)invalid();
 const {type,slot,expectedItemId,itemId}=operation;
 if(declarations.weaponSet!==1||declarations.equipped[slot]!==expectedItemId||
  ['Weapon 2','Weapon 1 Swap','Weapon 2 Swap'].some(k=>Object.hasOwn(declarations.equipped,k))||
  !declarations.inventory.includes(expectedItemId)||!declarations.inventory.includes(itemId)||
  Object.values(declarations.equipped).includes(itemId))invalid();
 const expected=structuredClone(declarations);
 expected.equipped[slot]=itemId;
 return {operation:{type,slot,expectedItemId,itemId},wire:[expectedItemId,itemId],expected};
}
export function verifyEquipmentExperiment(plan,before,after,outcome){
 const {slot,expectedItemId,itemId}=plan.operation;
 const current=before.structure.equipped.find(e=>e.slot===slot);
 const selected=before.inventory?.find(e=>e.itemId===itemId);
 if(current?.itemId!==expectedItemId||!selected||!Array.isArray(after.inventory))mismatch();
 return finishExperiment(plan,before,after,outcome,()=>{
  const expected=structuredClone(before.structure);
  const index=expected.equipped.findIndex(e=>e.slot===slot);
  if(index<0||selected.rarity!=='NORMAL'||current.rarity!=='NORMAL'||selected.type!==current.type)mismatch();
  expected.equipped[index]={slot,...selected};
  if(!isDeepStrictEqual(expected,after.structure))mismatch();
  for(const name of ['Str','Dex','Int']){
   const a=before.observation.stats[name],b=after.observation.stats[name];
   if(a?.status!=='OBSERVED'||!isDeepStrictEqual(a,b))mismatch();
  }
 });
}
