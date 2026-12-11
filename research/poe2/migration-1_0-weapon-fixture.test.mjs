// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {compareWeaponFixture} from './migration-1_0-weapon-fixture.mjs';
const marker='POB2_MIGRATION_1_0_WEAPON_V1\t';
const hash=b=>createHash('sha256').update(b).digest('hex');
const slots={'Weapon 1':11,'Weapon 2':0,'Weapon 1 Swap':21,'Weapon 2 Swap':0,'Weapon 1 Set 3':31,'Weapon 2 Set 3':0};
function fixture(){
 const files={},rows=[1,2,3].map(set=>{
  const flags=[1,2,3].map(i=>i===set);
  const xml='<PathOfBuilding2><Build targetVersion="0_1" level="60" className="Duelist" characterLevelAutoMode="false" mainSocketGroup="1"/>'+
   '<Tree activeSpec="1"><Spec treeVersion="1_0" classInternalId="3" ascendancyInternalId="Duelist1" nodes="34463,50042,50986,59779,62386"><WeaponSet3 nodes="59779"/></Spec></Tree>'+
   '<Skills activeSkillSet="1"><SkillSet id="1"><Skill enabled="true" set1="'+flags[0]+'" set2="'+flags[1]+'" set3="'+flags[2]+'"/></SkillSet></Skills>'+
   '<Items activeItemSet="1" weaponSet="1"><Item id="11"/><Item id="21"/><Item id="31"/><ItemSet id="1" weaponSet="1">'+
   Object.entries(slots).map(([k,v])=>'<Slot name="'+k+'" itemId="'+v+'"/>').join('')+'</ItemSet></Items></PathOfBuilding2>';
  files['weapon-'+set]=Buffer.from(xml);
  return {set,native:{profileId:'poe2-pob2-0250-tree-10',className:'Duelist',activeSpec:1,itemSet:1,skillSet:1,mainGroup:1,
   selectedSet:1,effectiveSet:set,groupSets:flags,conditions:flags,skillEnabled:true,skillDisabled:false,additionalWeaponSet:true,
   ascendancy:'Duelist1',manifoldAllocated:true,freeAscendancyNodes:[],weaponNodes:[[59779,3]],ordinaryWeaponNodes:true,
   weaponCounts:[0,0,1],paidPassives:1,paidAscendancy:2,baseWeaponPoints:24,convertedWeaponPoints:6,
   loadedSlots:{...slots},effectiveItems:[[11,21,31][set-1],0]},skillId:'SparkPlayer',enemyLevel:60,boss:'None',
   stats:{Armour:set===3?'10':'0',Evasion:set===3?'8':'0',Life:'900',TotalDPS:'10'},xmlSha256:hash(xml)};
 });return {files,rows};
}
const output=rows=>rows.map(r=>marker+JSON.stringify(r)).join('\n');
test('fixed independent XML and native context proof across all three sets',()=>{
 const {files,rows}=fixture(),a=output(rows);
 assert.equal(compareWeaponFixture(a,a,files).scope,'FIXED_ORDINARY_SET3_REIMPORT');
});
test('reject mismatched reimport and absent third-only defensive effect',()=>{
 let {files,rows}=fixture();const a=output(rows);rows[2].stats.Armour='0';
 assert.throws(()=>compareWeaponFixture(a,output(rows),files),/REIMPORT/);
 assert.throws(()=>compareWeaponFixture(output(rows),output(rows),files),/MODE3_EFFECT/);
});
test('reject unsupported path even with matching XML digest and record',()=>{
 let {files,rows}=fixture();files['weapon-3']=Buffer.from(files['weapon-3'].toString().replace('34463,50042','34464,50042'));
 rows[2].xmlSha256=hash(files['weapon-3']);assert.throws(()=>compareWeaponFixture(output(rows),output(rows),files),/ASCENDANCY_PATH/);
});
test('reject wrong effective item and missing native unlock',()=>{
 for(const mutate of [n=>n.effectiveItems=[11,0],n=>n.additionalWeaponSet=false]){
  const {files,rows}=fixture();mutate(rows[2].native);
  assert.throws(()=>compareWeaponFixture(output(rows),output(rows),files));
 }
});
