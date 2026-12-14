// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {deflateSync} from 'node:zlib';
import {createHandler} from '../../src/server.mjs';
import {importThroughHandler} from './check-import-candidate.mjs';
import {readPublicImport,selectPublicImport} from './public-import-preview.mjs';

const xml=`<PathOfBuilding2>
<Build className="Warrior" level="28" characterLevelAutoMode="false" targetVersion="0_1" mainSocketGroup="1"/>
<Tree activeSpec="1"><Spec treeVersion="1_0" classInternalId="6" nodes="123,456"><WeaponSet1 nodes="456"/></Spec></Tree>
<Items activeItemSet="1" weaponSet="2"><Item id="1">
Rarity: RARE
Pain Touch
Tempered Mitts
Has +3 to Evasion Rating per 2 player levels
</Item><ItemSet id="1" title="Default" weaponSet="2"><Slot name="Gloves" itemId="1"/></ItemSet></Items>
<Skills activeSkillSet="1"><SkillSet id="1"><Skill enabled="true" set1="true" set2="false" set3="true"><Gem enabled="true" nameSpec="Shield Wall" skillId="ShieldWallPlayer" level="8"/></Skill></SkillSet></Skills>
<Config activeConfigSet="1"><ConfigSet id="1"/></Config>
</PathOfBuilding2>`;
const input=deflateSync(xml).toString('base64url');
const args={game:'poe2',format:'code',input};
const token='synthetic-native-gateway-qualification';

test('structural receipt uses exact source digest, lists data, and has no metrics or raw payload',async()=>{
 let calls=0;
 const h=createHandler({token,importsEnabled:true,poe2Primary:{inspect(){calls++;throw Error('POB2_MIGRATION_UNPARSED_ITEM_MOD');}}});
 const p=await importThroughHandler(h,args);
 assert.equal(p.status,'IMPORTED_NOT_CALCULATED');
 assert.deepEqual(p.calculation,{status:'REFUSED',metrics:null,reason:'POB2_MIGRATION_UNPARSED_ITEM_MOD'});
 assert.equal(p.selection.enabledOnSelectedWeapon,false);
 assert.equal(p.skillSets[0].groups[0].gems[0].name,'Shield Wall');
 assert.deepEqual(p.tree[0].weaponNodes,{'1':[456]});
 assert.deepEqual(p.equipment,[{id:1,rarity:'RARE',name:'Pain Touch',base:'Tempered Mitts'}]);
 assert.equal(p.sourceSha256,readPublicImport(xml,'xml').preview.sourceSha256);
 assert.ok(!JSON.stringify(p).includes('Has +3'));
 assert.ok(!('stats' in p));
 assert.equal(p.sourceSaved,false);
 const q=await importThroughHandler(h,{...args,mode:'structure'});
 assert.equal(q.calculation.status,'NOT_REQUESTED');
 assert.equal(calls,1);
 const offline=createHandler({token,importsEnabled:true,poe2Primary:null});
 await assert.rejects(importThroughHandler(offline,{...args,mode:'structure'}));
 await assert.rejects(importThroughHandler(offline,args));
});

test('explicit calculation draws from a copy; unsupported selection and operational errors still refuse',async()=>{
 let calls=0, source;
 const h=createHandler({token,importsEnabled:true,poe2Primary:{inspect(code,format){
  calls++;source=readPublicImport(code,format);
  return {game:'poe2',stats:{Life:42},independentReimport:'VERIFIED'};
 }}});
 const selected=await importThroughHandler(h,{...args,selection:{group:1,weaponSet:1}});
 assert.equal(source.xml,xml.replaceAll('weaponSet="2"','weaponSet="1"'));
 assert.equal(selected.independentReimport,'VERIFIED');
 assert.equal(selected.explicitSelection.originalSha256,readPublicImport(input,'code').preview.sourceSha256);
 assert.equal(readPublicImport(input,'code').preview.selection.weaponSet,2);
 await assert.rejects(importThroughHandler(h,{...args,selection:{group:1,weaponSet:2}}));
 await assert.rejects(importThroughHandler(h,{...args,selection:{group:1,weaponSet:1},mode:'structure'}));
 await assert.rejects(importThroughHandler(h,{...args,game:'poe1',mode:'structure'}));
 await assert.rejects(importThroughHandler(h,{...args,mode:'structure',input:'not-valid-native-code'}));
 assert.equal(calls,1);
 assert.throws(()=>selectPublicImport(input,'code',{group:128,weaponSet:1}),/SELECTION/);
 const broken=createHandler({token,importsEnabled:true,poe2Primary:{inspect(){throw Error('POB2_MIGRATION_QUARANTINED');}}});
 await assert.rejects(importThroughHandler(broken,args));
 const untouched=createHandler({token,importsEnabled:true,poe2Primary:null,lab:{importBuild(){return {game:'poe1'};}}});
 assert.deepEqual(await importThroughHandler(untouched,{format:'code',input:'unchanged'}),{game:'poe1'});
});
