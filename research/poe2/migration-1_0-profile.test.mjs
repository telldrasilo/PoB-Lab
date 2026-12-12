// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {deflateSync} from 'node:zlib';
import {decodePob2Import} from './import-build.mjs';
import {MIGRATION_1_0_PROFILE,decodeMigrationDeclarations} from './migration-1_0-profile.mjs';

const xml='<PathOfBuilding2><Build targetVersion="0_1" level="25" className="Duelist" characterLevelAutoMode="false" mainSocketGroup="1"/>'+
 '<Tree activeSpec="1"><Spec treeVersion="1_0" classInternalId="3" nodes="100,101,102,103"><WeaponSet1 nodes="101"/><WeaponSet2 nodes="102"/><WeaponSet3 nodes="103"/></Spec>'+
 '<Spec treeVersion="1_0" classInternalId="4" nodes="200"><WeaponSet3 nodes="200"/></Spec></Tree>'+
 '<Skills activeSkillSet="1"><SkillSet id="1"><Skill enabled="true" set1="false" set2="false" set3="true"/></SkillSet>'+
 '<SkillSet id="2"><Skill enabled="false" set1="true" set2="true" set3="false"/></SkillSet></Skills>'+
 '<Items activeItemSet="1" weaponSet="3"><Item id="7"/><ItemSet id="1" weaponSet="3"><Slot name="Weapon 1 Set 3" itemId="7"/><Slot name="Weapon 2 Set 3" itemId="0"/></ItemSet>'+
 '<ItemSet id="2" weaponSet="2"><Slot name="Weapon 1 Swap" itemId="7"/></ItemSet></Items></PathOfBuilding2>';
const decode=x=>decodeMigrationDeclarations(x,'xml');
const code=x=>deflateSync(x).toString('base64url');
const legacy='<PathOfBuilding2><Build targetVersion="0_1" level="25" className="Witch" characterLevelAutoMode="false"/><Tree activeSpec="1"><Spec treeVersion="0_5" classInternalId="1"/></Tree><Skills/></PathOfBuilding2>';
const negatives=[
 xml.replace('weaponSet="3"','weaponSet="3" useSecondWeaponSet="false"'),
 xml.replace('id="2" weaponSet="2"','id="2" useSecondWeaponSet="true"'),
 xml.replace('activeItemSet="1" weaponSet="3"','activeItemSet="1" weaponSet="2"'),
 xml.replace('id="2" weaponSet="2"','id="2" weaponSet="4"'),
 xml.replace('WeaponSet3 nodes="200"','WeaponSet4 nodes="200"'),
 xml.replace('WeaponSet3 nodes="103"','WeaponSet3 nodes="101"'),
 xml.replace('WeaponSet3 nodes="200"','WeaponSet3 nodes="201"'),
 xml.replace('WeaponSet3 nodes="200"/>','WeaponSet3 nodes="200"/><WeaponSet3 nodes=""/>'),
 xml.replace('set3="false"','set3="maybe"'),
 xml.replace(' set3="false"',''),
 xml.replace('enabled="false"','enabled="false" removed="true"'),
 xml.replace('Weapon 1 Set 3" itemId="7"','Weapon 1 Set 3" itemId="8"'),
 xml.replace('Weapon 2 Set 3','Weapon 1 Set 3'),
 xml.replace('Weapon 1 Swap','Weapon 1 Set 4'),
 xml.replace('classInternalId="3"','classInternalId="4"'),
 xml.replace('className="Duelist"','className="Templar"'),
 xml.replace('treeVersion="1_0" classInternalId="4"','treeVersion="0_5" classInternalId="4"'),
 xml.replace('mainSocketGroup="1"','mainSocketGroup="2"'),
 xml.replaceAll('PathOfBuilding2','PathOfBuilding'),
 xml.replace('<Skills','<!DOCTYPE x><Skills'),
];
test('candidate identity is fixed, source-only and separate from legacy import',()=>{
 const p=MIGRATION_1_0_PROFILE;
 assert.equal(p.id,'poe2-pob2-0250-tree-10');
 assert.equal(p.pins.pob,'9a094f80853e72e5ca4a71530363dd5ea478dcb0');
 assert.equal(p.native,'NOT_RUN');
 assert.ok(Object.isFrozen(p)&&Object.isFrozen(p.pins)&&Object.isFrozen(p.classIds));
 assert.throws(()=>decodePob2Import(xml,'xml'),/INVALID_POB2_IMPORT/);
 assert.equal(decodePob2Import(legacy,'xml').expected.treeVersion,'0_5');
 assert.throws(()=>decode(legacy));
});
test('three weapon sets, inactive sets, empty versus missing slots and new class identities',()=>{
 const r=decode(xml);
 assert.deepEqual(decodeMigrationDeclarations(code(xml),'code'),r);
 assert.deepEqual(r.expected,{game:'poe2',level:25,className:'Duelist',targetVersion:'0_1',autoLevel:false,activeSpec:1,treeVersion:'1_0'});
 assert.equal(r.selectedWeaponSet,3);
 assert.deepEqual(r.treeSpecs,[{nodeCount:4,weaponNodes:[[101,1],[102,2],[103,3]]},{nodeCount:1,weaponNodes:[[200,3]]}]);
 assert.deepEqual(r.skillSets.map(s=>s.groups[0].sets),[[false,false,true],[true,true,false]]);
 assert.equal(r.itemSets[0].slots['Weapon 1 Set 3'],7);
 assert.equal(r.itemSets[0].slots['Weapon 2 Set 3'],0);
 assert.equal(r.itemSets[0].slots['Weapon 1'],null);
 assert.equal(r.itemSets[1].weaponSet,2);
 assert.equal(r.thirdSetLegality,'NOT_VERIFIED');
 assert.equal(r.scope,'WEAPON_SET_DECLARATIONS_ONLY');
 const shadow=xml.replace('className="Duelist"','className="Shadow"').replace('classInternalId="3"','classInternalId="4"');
 assert.equal(decode(shadow).expected.className,'Shadow');
});
test('reject mixed formats, invalid active/inactive sets, dangling references and removed groups',()=>{
 for(const x of negatives){
  assert.throws(()=>decode(x),/POB2_0250_DECLARATION_UNSUPPORTED|INVALID_POB2_IMPORT/);
  assert.throws(()=>decodeMigrationDeclarations(code(x),'code'),/POB2_0250_DECLARATION_UNSUPPORTED|INVALID_POB2_IMPORT/);
 }
 assert.equal(decode(xml).selectedWeaponSet,3);
});
