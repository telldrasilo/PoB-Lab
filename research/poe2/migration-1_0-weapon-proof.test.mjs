// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyMigrationWeaponProof as verify} from './migration-1_0-weapon-proof.mjs';
const profileId='poe2-pob2-0250-tree-10';
function fixture({unlock=true,selected=1,sets=[false,false,true],counts=[1,2,3]}={}){
 const effective=sets[selected-1]?selected:sets.indexOf(true)+1;
 let id=100;
 const weaponNodes=counts.flatMap((n,i)=>Array.from({length:n},()=>[++id,i+1]));
 const slots={'Weapon 1':11,'Weapon 2':0,'Weapon 1 Swap':21,'Weapon 2 Swap':22,'Weapon 1 Set 3':unlock?31:0,'Weapon 2 Set 3':0};
 const names=Object.keys(slots);
 const d={profileId,scope:'WEAPON_SET_DECLARATIONS_ONLY',expected:{className:'Duelist',activeSpec:1,treeVersion:'1_0'},
  selectedWeaponSet:selected,activeItemSet:7,activeSkillSet:9,mainGroup:1,treeSpecs:[{weaponNodes}],
  itemSets:[{id:7,weaponSet:selected,slots:{...slots,'Weapon 2 Set 3':null}}],
  skillSets:[{id:9,groups:[{enabled:true,sourceProvided:false,sets}]}]};
 const n={profileId,className:'Duelist',activeSpec:1,itemSet:7,skillSet:9,mainGroup:1,selectedSet:selected,effectiveSet:effective,
  groupSets:[...sets],conditions:[1,2,3].map(x=>x===effective),skillEnabled:true,skillDisabled:false,
  additionalWeaponSet:unlock,ascendancy:unlock?'Duelist1':'NONE',manifoldAllocated:unlock,freeAscendancyNodes:[],
  weaponNodes:structuredClone(weaponNodes),ordinaryWeaponNodes:true,weaponCounts:counts,paidPassives:8,paidAscendancy:unlock?2:0,
  baseWeaponPoints:24,convertedWeaponPoints:unlock?6:0,loadedSlots:slots,
  effectiveItems:names.slice(2*(effective-1),2*effective).map(k=>slots[k])};
 return {d,n};
}
test('separate selected and effective set, correct third-set weapon and shared editor point accounting',()=>{
 const {d,n}=fixture(),r=verify(d,n);
 assert.equal(r.selectedSet,1);assert.equal(r.effectiveSet,3);assert.equal(r.thirdSetUnlocked,true);
 assert.deepEqual(r.editorPoints,{limitPerSet:30,shared:5});assert.equal(r.gameLegality,'NOT_ESTABLISHED');
});
test('empty third slots and permissive set3 flag do not themselves establish an unlock',()=>{
 const {d,n}=fixture({unlock:false,sets:[true,true,true],counts:[1,2,0]});
 assert.equal(verify(d,n).thirdSetUnlocked,false);
 for(const options of [{selected:3,sets:[true,true,true],counts:[0,0,0]},
  {selected:1,sets:[false,false,true],counts:[0,0,0]},{selected:1,sets:[true,true,true],counts:[0,0,1]}]){
  const {d,n}=fixture({unlock:false,...options});assert.throws(()=>verify(d,n),/LOCKED_THIRD_SET/);
 }
 const bad=fixture({unlock:false,sets:[true,true,true],counts:[0,0,0]});
 bad.d.itemSets[0].slots['Weapon 1 Set 3']=31;bad.n.loadedSlots['Weapon 1 Set 3']=31;
 assert.throws(()=>verify(bad.d,bad.n),/LOCKED_THIRD_SET/);
});
test('all nonempty group masks and selected sets follow source precedence; all-false refuses',()=>{
 for(let bits=0;bits<8;bits++)for(let selected=1;selected<=3;selected++){
  const sets=[1,2,4].map(b=>Boolean(bits&b));const {d,n}=fixture({selected,sets});
  if(bits===0)assert.throws(()=>verify(d,n));
  else assert.equal(verify(d,n).effectiveSet,sets[selected-1]?selected:sets.indexOf(true)+1);
 }
});
test('do not turn native mismatches or unavailable proof into legal builds',()=>{
 const mutations=[n=>n.additionalWeaponSet=undefined,n=>n.manifoldAllocated=false,n=>n.ascendancy='Duelist2',
  n=>n.paidAscendancy=1,n=>n.freeAscendancyNodes=[32805],n=>n.effectiveSet=1,n=>n.conditions=[true,false,true],
  n=>n.groupSets=[true,true,true],n=>n.skillDisabled=true,n=>n.skillEnabled=false,n=>n.loadedSlots['Weapon 1 Set 3']=32,
  n=>n.effectiveItems=[11,0],n=>n.weaponCounts=[1,2,2],n=>n.weaponNodes[0]=[101,3],n=>n.ordinaryWeaponNodes=false,
  n=>n.paidPassives=5,n=>n.convertedWeaponPoints=5,n=>n.baseWeaponPoints=-1,n=>n.mainGroup=2,n=>n.profileId='old'];
 for(const mutate of mutations){const {d,n}=fixture();mutate(n);assert.throws(()=>verify(d,n));}
 const {d,n}=fixture();d.skillSets[0].groups[0].sourceProvided=true;assert.throws(()=>verify(d,n),/SKILL/);
});
