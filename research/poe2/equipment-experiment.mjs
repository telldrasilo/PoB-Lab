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
// Initial explicit-affix profile: one local physical-damage prefix and one
// local attack-speed suffix. IDs and values are checked again by the native
// data table, spawn weights, ranges and Craft implementation in Lua.
export function prepareRareWeaponExperiment(declarations,operation){
 const keys=['type','slot','expectedItemId','baseName','quality','implicitRoll','itemLevel','prefix','suffix'];
 const affix=(v,pattern)=>v&&typeof v==='object'&&!Array.isArray(v)&&
  Object.keys(v).length===2&&Object.hasOwn(v,'modId')&&Object.hasOwn(v,'value')&&
  typeof v.modId==='string'&&v.modId.length<=80&&pattern.test(v.modId)&&
  Number.isInteger(v.value)&&v.value>=1&&v.value<=1000;
 if(!operation||typeof operation!=='object'||Array.isArray(operation)||
  Object.keys(operation).length!==keys.length||keys.some(k=>!Object.hasOwn(operation,k))||
  operation.type!=='add_equip_rare_weapon'||!Number.isInteger(operation.itemLevel)||
  operation.itemLevel<1||operation.itemLevel>100||
  !affix(operation.prefix,/^LocalIncreasedPhysicalDamagePercent[1-9][0-9]?_*$/)||
  !affix(operation.suffix,/^LocalIncreasedAttackSpeed[1-9][0-9]?_*$/))invalid();
 const {itemLevel,prefix,suffix,...base}=operation;
 const plan=prepareNewWeaponExperiment(declarations,{...base,type:'add_equip_weapon'});
 plan.operation={...plan.operation,type:'add_equip_rare_weapon',itemLevel,
  prefix:{modId:prefix.modId,value:prefix.value},suffix:{modId:suffix.modId,value:suffix.value}};
 plan.wire.push(itemLevel,prefix.modId,prefix.value,suffix.modId,suffix.value);
 return plan;
}
export function readRareWeaponProof(stdout,plan,outcome){
 if(typeof stdout!=='string'||Buffer.byteLength(stdout)>1024*1024)mismatch();
 const marker='POB2_WEAPON_AFFIX_V1\t';
 const rows=stdout.split(/\r?\n/).filter(s=>s.startsWith('POB2_WEAPON_AFFIX_V1'));
 if(outcome.status==='REJECTED'){if(rows.length!==0)mismatch();return null;}
 if(outcome.status!=='APPLIED'||rows.length!==1||!rows[0].startsWith(marker)||rows[0].length>512)mismatch();
 let row;try{row=JSON.parse(rows[0].slice(marker.length));}catch{mismatch();}
 const {itemLevel,prefix,suffix}=plan.operation;
 if(!Array.isArray(row)||row.length!==10||row[0]!==plan.itemId||row[1]!==itemLevel||
  row[2]!==prefix.modId||row[3]!==prefix.value||row[4]!==suffix.modId||row[5]!==suffix.value||
  !Number.isInteger(row[6])||row[6]<0||row[6]>100||
  !Number.isInteger(row[7])||row[7]<1||!Number.isInteger(row[8])||row[8]<row[7]||
  typeof row[9]!=='number'||!Number.isFinite(row[9])||row[9]<=0)mismatch();
 return {itemId:row[0],itemLevel:row[1],prefix:{modId:row[2],value:row[3]},
  suffix:{modId:row[4],value:row[5]},requiredLevel:row[6],
  physicalMin:row[7],physicalMax:row[8],attackRate:row[9]};
}
export function verifyNewWeaponExperiment(plan,before,after,outcome,proof=null){
 const {slot,expectedItemId,baseName,quality}=plan.operation;
 const rare=plan.operation.type==='add_equip_rare_weapon';
 if(!rare&&proof!==null)mismatch();
 if(rare&&outcome.status==='APPLIED'&&(!proof||proof.itemId!==plan.itemId||
  proof.itemLevel!==plan.operation.itemLevel||!isDeepStrictEqual(proof.prefix,plan.operation.prefix)||
  !isDeepStrictEqual(proof.suffix,plan.operation.suffix)))mismatch();
 if(outcome.status==='REJECTED'&&proof!==null)mismatch();
 const itemId=plan.itemId;
 const current=before.structure.equipped.find(e=>e.slot===slot);
 if(current?.itemId!==expectedItemId||!Array.isArray(before.inventory)||
  !Array.isArray(after.inventory)||before.inventory.some(e=>e.itemId===itemId))mismatch();
 const checkInventory=()=>{
  const selected=after.inventory.find(e=>e.itemId===itemId);
  if(after.inventory.length!==before.inventory.length+1||
   after.inventory.filter(e=>e.itemId===itemId).length!==1||
   !selected||selected.base!==baseName||selected.quality!==quality||
   selected.rarity!==(rare?'RARE':'NORMAL')||current.rarity!=='NORMAL'||selected.type!==current.type||
   (rare&&selected.requirements.level!==proof.requiredLevel)||
   !isDeepStrictEqual(before.inventory,after.inventory.filter(e=>e.itemId!==itemId)))mismatch();
 };
 const result=finishExperiment(plan,before,after,outcome,()=>{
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
 return rare?{...result,weaponAffixes:proof}:result;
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
