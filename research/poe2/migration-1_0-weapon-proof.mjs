// SPDX-License-Identifier: GPL-3.0-only
// Research-only verifier of a fixed ordinary-skill native observation.
// Declaration parsing, native execution, and gameplay legality are separate.
import {isDeepStrictEqual as same} from 'node:util';
const PROFILE='poe2-pob2-0250-tree-10';
const slots=['Weapon 1','Weapon 2','Weapon 1 Swap','Weapon 2 Swap','Weapon 1 Set 3','Weapon 2 Set 3'];
const insist=(v,reason)=>{if(!v)throw Error('POB2_WEAPON_PROOF_'+reason);};
const integer=(v,max=2147483647)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
const mask=v=>Array.isArray(v)&&v.length===3&&v.every(x=>typeof x==='boolean');
const setId=v=>integer(v,3)&&v>0;
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const fields=['profileId','className','activeSpec','itemSet','skillSet','mainGroup','selectedSet','effectiveSet',
 'groupSets','conditions','skillEnabled','skillDisabled','additionalWeaponSet','ascendancy','manifoldAllocated',
 'freeAscendancyNodes','weaponNodes','ordinaryWeaponNodes','weaponCounts','paidPassives','paidAscendancy',
 'baseWeaponPoints','convertedWeaponPoints','loadedSlots','effectiveItems'];
const exact=(v,keys)=>record(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));

export function verifyMigrationWeaponProof(d,n){
 insist(d?.profileId===PROFILE&&d.scope==='WEAPON_SET_DECLARATIONS_ONLY'&&
  d.expected?.treeVersion==='1_0'&&exact(n,fields)&&n.profileId===PROFILE,'PROFILE');
 insist(n.className===d.expected.className&&n.activeSpec===d.expected.activeSpec&&
  n.itemSet===d.activeItemSet&&n.skillSet===d.activeSkillSet&&n.mainGroup===d.mainGroup&&
  setId(n.selectedSet)&&n.selectedSet===d.selectedWeaponSet&&setId(n.effectiveSet),'CONTEXT');
 const spec=d.treeSpecs?.[n.activeSpec-1],item=d.itemSets?.find(x=>x.id===n.itemSet);
 const group=d.skillSets?.find(x=>x.id===n.skillSet)?.groups[n.mainGroup-1];
 insist(spec&&item&&item.weaponSet===n.selectedSet&&group?.enabled===true&&group.sourceProvided===false&&
  mask(group.sets)&&mask(n.groupSets)&&same(group.sets,n.groupSets)&&n.skillEnabled===true&&n.skillDisabled===false,'SKILL');
 // Upstream chooses the selected set if allowed, otherwise the first allowed
 // set. All-false fallback is intentionally not a supported usable action.
 const effective=group.sets[n.selectedSet-1]?n.selectedSet:group.sets.indexOf(true)+1;
 insist(setId(effective)&&n.effectiveSet===effective&&mask(n.conditions)&&
  same(n.conditions,[1,2,3].map(x=>x===effective)),'EFFECTIVE_SET');
 insist(typeof n.additionalWeaponSet==='boolean'&&typeof n.manifoldAllocated==='boolean'&&
  typeof n.ascendancy==='string'&&Array.isArray(n.freeAscendancyNodes)&&n.freeAscendancyNodes.length===0,
  'UNSUPPORTED_ASCENDANCY');
 // This slice proves only the verified candidate source for a third set.
 // Never use ItemsTab:GetWeaponSetCount() as an unlock oracle.
 insist(n.additionalWeaponSet===n.manifoldAllocated&&(!n.manifoldAllocated||
  (n.className==='Duelist'&&n.ascendancy==='Duelist1'&&n.paidAscendancy>=2)), 'UNLOCK');
 insist(Array.isArray(n.weaponNodes)&&n.weaponNodes.length<=4096&&n.ordinaryWeaponNodes===true&&
  same(n.weaponNodes,spec.weaponNodes),'PASSIVES');
 const counts=[0,0,0],seen=new Set();
 for(const row of n.weaponNodes){
  insist(Array.isArray(row)&&row.length===2&&integer(row[0])&&row[0]>0&&setId(row[1])&&!seen.has(row[0]),'PASSIVES');
  seen.add(row[0]);counts[row[1]-1]++;
 }
 const total=counts.reduce((a,b)=>a+b,0),max=Math.max(...counts);
 insist(same(counts,n.weaponCounts)&&integer(n.paidPassives,16384)&&n.paidPassives>=total&&
  integer(n.paidAscendancy,8)&&integer(n.baseWeaponPoints,1000)&&integer(n.convertedWeaponPoints,1000)&&
  (!n.manifoldAllocated||n.convertedWeaponPoints>=6),'POINTS');
 const limit=n.baseWeaponPoints+n.convertedWeaponPoints;
 insist(counts.every(v=>v<=limit),'POINT_LIMIT');
 insist(exact(n.loadedSlots,slots)&&slots.every(k=>integer(n.loadedSlots[k])&&
  n.loadedSlots[k]===(item.slots[k]??0)),'LOADED_SLOTS');
 const pair=slots.slice(2*(effective-1),2*effective).map(k=>n.loadedSlots[k]);
 insist(Array.isArray(n.effectiveItems)&&same(n.effectiveItems,pair),'EQUIPMENT');
 const usesThird=n.selectedSet===3||effective===3||counts[2]>0||slots.slice(4).some(k=>n.loadedSlots[k]>0);
 insist(!usesThird||n.additionalWeaponSet,'LOCKED_THIRD_SET');
 return {scope:'VERIFIED_ACTIVE_ORDINARY_WEAPON_CONTEXT',selectedSet:n.selectedSet,effectiveSet:effective,
  thirdSetUnlocked:n.additionalWeaponSet,weaponCounts:counts,editorPoints:{limitPerSet:limit,
   shared:n.paidPassives-total+max},gameLegality:'NOT_ESTABLISHED',freeMasterySupport:'NOT_ESTABLISHED'};
}
