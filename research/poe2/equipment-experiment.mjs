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
// New normal weapon construction is a typed hypothesis using the pinned
// engine's own base and implicit data. No raw text, explicit mods or custom reqs.
export function prepareNewWeaponExperiment(declarations,operation){
 const keys=['type','slot','expectedItemId','baseName','quality','implicitRoll'];
 if(!operation||typeof operation!=='object'||Array.isArray(operation)||
  Object.keys(operation).length!==keys.length||keys.some(k=>!Object.hasOwn(operation,k))||
  operation.type!=='add_equip_weapon'||operation.slot!=='Weapon 1'||
  !id(operation.expectedItemId)||typeof operation.baseName!=='string'||
  !/^[A-Za-z][A-Za-z0-9 '\-]{0,99}$/.test(operation.baseName)||
  !Number.isInteger(operation.quality)||operation.quality<0||operation.quality>20||
  !(operation.implicitRoll===null||(Number.isInteger(operation.implicitRoll)&&
    operation.implicitRoll>=0&&operation.implicitRoll<=10000)))invalid();
 const {type,slot,expectedItemId,baseName,quality,implicitRoll}=operation;
 if(declarations.weaponSet!==1||declarations.equipped[slot]!==expectedItemId||
  ['Weapon 2','Weapon 1 Swap','Weapon 2 Swap'].some(k=>Object.hasOwn(declarations.equipped,k))||
  !declarations.inventory.includes(expectedItemId)||declarations.inventory.length>=4096)invalid();
 const ids=new Set(declarations.inventory);
 let itemId=1;while(ids.has(itemId))itemId++;
 const expected=structuredClone(declarations);
 expected.inventory.push(itemId);expected.inventory.sort((a,b)=>a-b);
 expected.equipped[slot]=itemId;
 return {operation:{type,slot,expectedItemId,baseName,quality,implicitRoll},itemId,
  wire:[expectedItemId,itemId,baseName,quality,implicitRoll],expected};
}
export function verifyNewWeaponExperiment(plan,before,after,outcome){
 const {slot,expectedItemId,baseName,quality}=plan.operation;
 const itemId=plan.itemId;
 const current=before.structure.equipped.find(e=>e.slot===slot);
 if(current?.itemId!==expectedItemId||!Array.isArray(before.inventory)||
  !Array.isArray(after.inventory)||before.inventory.some(e=>e.itemId===itemId))mismatch();
 const checkInventory=()=>{
  const selected=after.inventory.find(e=>e.itemId===itemId);
  if(after.inventory.length!==before.inventory.length+1||
   after.inventory.filter(e=>e.itemId===itemId).length!==1||
   !selected||selected.base!==baseName||selected.quality!==quality||
   selected.rarity!=='NORMAL'||current.rarity!=='NORMAL'||selected.type!==current.type||
   !isDeepStrictEqual(before.inventory,after.inventory.filter(e=>e.itemId!==itemId)))mismatch();
 };
 return finishExperiment(plan,before,after,outcome,()=>{
  const selected=after.inventory.find(e=>e.itemId===itemId);
  const expected=structuredClone(before.structure);
  const index=expected.equipped.findIndex(e=>e.slot===slot);
  if(index<0)mismatch();
  expected.equipped[index]={slot,...selected};
  if(!isDeepStrictEqual(expected,after.structure))mismatch();
  for(const name of ['Str','Dex','Int']){
   const a=before.observation.stats[name],b=after.observation.stats[name];
   if(a?.status!=='OBSERVED'||!isDeepStrictEqual(a,b))mismatch();
  }
 },checkInventory);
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
