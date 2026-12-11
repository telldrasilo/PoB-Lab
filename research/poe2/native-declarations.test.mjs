// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {deflateSync} from 'node:zlib';
import {decodeNativeDeclarations,verifyNativeDeclarations,readNativeIdentityRecord,verifyNativeTreeJewels,verifyExtraSockets,verifyNativeMinion} from './native-declarations.mjs';
import {makeNativeNegative} from './native-negative-fixtures.mjs';
import {verifyInventory} from './structure-result.mjs';
const xml='<PathOfBuilding2><Build targetVersion="0_1" level="20" className="Witch" characterLevelAutoMode="false" mainSocketGroup="1"/><Tree activeSpec="1"><Spec treeVersion="0_5" classInternalId="1" ascendancyInternalId="" secondaryAscendClassId="0" nodes="54447,4739"><WeaponSet2 nodes="4739"/><Sockets/><Overrides><AttributeOverride strNodes="" dexNodes="" intNodes=""/></Overrides></Spec></Tree><Skills activeSkillSet="1"><SkillSet id="1"><Skill enabled="true" mainActiveSkill="nil"><Gem skillId="SparkPlayer" gemId="Metadata/Items/Gems/SkillGemSpark" variantId="Spark" level="2" quality="0" enabled="true"/></Skill></SkillSet></Skills><Items activeItemSet="1" useSecondWeaponSet="false"><Item id="1">synthetic item</Item><Item id="2">synthetic unequipped item</Item><ItemSet id="1" useSecondWeaponSet="false"><Slot name="Amulet" itemId="1"/><Slot name="Ring 1" itemId="0"/></ItemSet></Items></PathOfBuilding2>';
const parsed=()=>decodeNativeDeclarations(xml,'xml').declarations;
const native={inventory:[1,2],groups:[[false,[['Metadata/Items/Gems/SkillGemSpark','Spark']]]],
 setCatalog:{specCount:1,skillSetIds:[1],itemSetIds:[1]},attributeChoices:[]};
const observation={context:Object.fromEntries(Object.entries({mainGroup:1,itemSet:1,weaponSet:1,primaryAscendancy:'NONE'}).map(([k,value])=>[k,{status:'OBSERVED',value}]))};
const structure={activeSkillSet:1,omittedOccupiedSlots:0,tree:{allocatedNodes:[{nodeId:4739,mode:2},{nodeId:54447,mode:0}],masterySelections:[]},
 equipped:[{slot:'Amulet',itemId:1,base:'Bloodstone Amulet',type:'Amulet'}],
 skillGroups:[{enabled:true,mainActiveSkill:1,slot:null,slotKind:'UNBOUND',gems:[{effectId:'SparkPlayer',name:'Spark',level:2,quality:0,enabled:true}]}]};
test('modern native declarations remain independent of saved stat results and ID order',()=>{
 const e=parsed();
 assert.deepEqual(e.nodes,[[4739,2],[54447,0]]);
 assert.deepEqual(e.inventory,[1,2]);assert.deepEqual(e.equipped,{Amulet:1});
 assert.deepEqual(e,decodeNativeDeclarations(deflateSync(xml).toString('base64url'),'code').declarations);
 assert.equal(verifyNativeDeclarations(e,observation,structure,native),'VERIFIED_NATIVE_ACTIVE_SUBSET');
});
test('refuse duplicate IDs, wrong active sets, name-only fallback and uncovered occupied slots before loading',()=>{
 for(const altered of [xml.replace('54447,4739','54447,4739,4739'),xml.replace('WeaponSet2 nodes="4739"','WeaponSet2 nodes="123"'),
  xml.replace('activeSkillSet="1"','activeSkillSet="2"'),xml.replace('activeItemSet="1"','activeItemSet="2"'),
  xml.replace('variantId="Spark"',''),xml.replace('gemId="Metadata/Items/Gems/SkillGemSpark" variantId="Spark"',''),
  xml.replace('name="Amulet" itemId="1"','name="unknown" itemId="1"'),xml.replace('itemId="1"','itemId="9"'),
  xml.replace('<Item id="2">','<Item id="1">'),xml.replace('strNodes=""','strNodes="123456"'),
  xml.replace('<Sockets/>','<Sockets><Socket nodeId="4739" itemId="1"/></Sockets>')])
  assert.throws(()=>decodeNativeDeclarations(altered,'xml'),/POB2_NATIVE_STRUCTURE_UNSUPPORTED/);
});
test('detect silent dropped nodes, wrong modes, fallback gem variant, lost inventory and slot',()=>{
 for(const change of [
  (s,n)=>s.tree.allocatedNodes.shift(),(s,n)=>s.tree.allocatedNodes[0].mode=0,
  (s,n)=>n.groups[0][1][0][1]='OtherVariant',(s,n)=>n.inventory.pop(),
  (s,n)=>s.equipped=[],(s,n)=>s.skillGroups[0].gems[0].level=3,
  (s,n)=>s.skillGroups[0].gems[0].effectId='OtherSkill',
  (s,n)=>s.skillGroups[0].gems[0].enabled=false,(s,n)=>s.omittedOccupiedSlots=1]){
  const s=structuredClone(structure),n=structuredClone(native);change(s,n);
  assert.throws(()=>verifyNativeDeclarations(parsed(),observation,s,n),/POB2_IMPORT_STRUCTURE_MISMATCH/);
 }
});
test('primary ascendancy declarations must match actual class-local readback; reject malformed IDs',()=>{
 const selected=decodeNativeDeclarations(xml.replace('ascendancyInternalId=""','ascendancyInternalId="Witch1"'),'xml').declarations;
 assert.equal(selected.primaryAscendancy,'Witch1');
 const observed=structuredClone(observation);
 observed.context.primaryAscendancy.value='Witch1';
 assert.equal(verifyNativeDeclarations(selected,observed,structure,native),'VERIFIED_NATIVE_ACTIVE_SUBSET');
 for(const id of ['NONE','Witch2','Ranger1','UnknownAscendancy']){
  observed.context.primaryAscendancy.value=id;
  assert.throws(()=>verifyNativeDeclarations(selected,observed,structure,native),e=>
   e.message==='POB2_IMPORT_STRUCTURE_MISMATCH'&&e.component==='TREE');
 }
 for(const id of ['NONE','Witch 1','Ranger/1','a'.repeat(81)]){
  assert.throws(()=>decodeNativeDeclarations(xml.replace('ascendancyInternalId=""','ascendancyInternalId="'+id+'"'),'xml'),/POB2_NATIVE_STRUCTURE_UNSUPPORTED/);
 }
});
test('strict auxiliary record bounds and identity types',()=>{
 const marker='POB2_DECLARATIONS_V1\t';
 const row=marker+JSON.stringify([native.inventory,native.groups,[1,[1],[1]],[]]);
 assert.deepEqual(readNativeIdentityRecord(row),native);
 for(const v of ['',row+'\n'+row,...[
  [[2,1],[],[1,[1],[1]],[]],[[1,1],[],[1,[1],[1]],[]],
  [[],[[false,[[{},null]]]],[1,[1],[1]],[]],[[],[[false,[[null,"invalid space"]]]],[1,[1],[1]],[]],
  [[],[],[1,[1,1],[1]],[]],[[],[],[0,[1],[1]],[]],[[],[],[1,[],[1]],[]],
  [[],[],[1,[1],[0]],[]],[[],[],[1,[1],[1]]],
  [[],[],[1,[1],[1]],[[2,"Strength"],[2,"Dexterity"]]],
  [[],[],[1,[1],[1]],[[1,"other"]]],
  [[],[],[1,[1],[1]],[[3,"Intelligence"],[1,"Strength"]]]
 ].map(x=>marker+JSON.stringify(x)),'POB2_DECLARATIONS_V1\t[[],[]]'])
  assert.throws(()=>readNativeIdentityRecord(v),/POB2_IMPORT_STRUCTURE_MISMATCH/);
});

test('native serialized unset weapon set and secondary ascendancy preserve no-selection semantics',()=>{
 const normalized=xml.replaceAll('useSecondWeaponSet="false"','useSecondWeaponSet="nil"')
  .replace('secondaryAscendClassId="0"','secondaryAscendClassId="nil"');
 assert.deepEqual(decodeNativeDeclarations(normalized,'xml').declarations,parsed());
 for(const altered of [xml.replace('secondaryAscendClassId="0"','secondaryAscendClassId="7"'),
  xml.replaceAll('useSecondWeaponSet="false"','useSecondWeaponSet="garbage"')])
  assert.throws(()=>decodeNativeDeclarations(altered,'xml'),/POB2_NATIVE_STRUCTURE_UNSUPPORTED/);
});
test('legacy weapon selections remain supported; integer selectors also refuse hybrid declarations',()=>{
 const second=xml.replaceAll('useSecondWeaponSet="false"','useSecondWeaponSet="true"');
 assert.deepEqual(decodeNativeDeclarations(second,'xml').declarations,{...parsed(),weaponSet:2});
 const cases=[
  // Integer-only exports were already unsupported: keep that boundary.
  xml.replaceAll('useSecondWeaponSet="false"','weaponSet="1"'),
 ];
 for(const selected of [1,2,3]){
  cases.push(xml.replace('<Items activeItemSet="1"',`<Items weaponSet="${selected}" activeItemSet="1"`),
   xml.replace('<ItemSet id="1"',`<ItemSet weaponSet="${selected}" id="1"`));
 }
 const items=xml.match(/<ItemSet\b[^>]*>[\s\S]*?<\/ItemSet>/)[0];
 cases.push(xml.replace(items,items+items.replace('id="1"','id="9" weaponSet="3"')));
 for(const altered of cases){
  for(const [input,format] of [[altered,'xml'],[deflateSync(altered).toString('base64url'),'code']])
   assert.throws(()=>decodeNativeDeclarations(input,format),
    e=>e.message==='POB2_NATIVE_STRUCTURE_UNSUPPORTED'&&e.component==='ITEM');
 }
});
test('third weapon-set declarations are refused even when empty or in inactive sets',()=>{
 const legacy=xml.replace('<Skill ','<Skill set1="true" set2="false" ')
  .replace('name="Ring 1" itemId="0"','name="Weapon 1 Jewel Socket 1" itemId="0"');
 assert.deepEqual(decodeNativeDeclarations(legacy,'xml').declarations,parsed());
 const cases=[];
 for(const nodes of ['','54447'])cases.push([xml.replace('</Spec>',`<WeaponSet3 nodes="${nodes}"/></Spec>`),'TREE']);
 for(const enabled of ['true','false'])cases.push([xml.replace('<Skill ',`<Skill set3="${enabled}" `),'GEM']);
 for(const slot of ['Weapon 1 Set 3','Weapon 2 Set 3']){
  cases.push([xml.replace('</ItemSet>',`<Slot name="${slot}" itemId="0"/></ItemSet>`),'ITEM']);
 }
 for(const [tag,field,component] of [['Spec','<WeaponSet3 nodes="54447"/>','TREE'],
  ['SkillSet','set3="true"','GEM'],['ItemSet','<Slot name="Weapon 1 Set 3" itemId="0"/>','ITEM']]){
  const section=xml.match(new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}>`))[0];
  const inactive=tag==='SkillSet'?section.replace('<Skill ',`<Skill ${field} `):section.replace(`</${tag}>`,`${field}</${tag}>`);
  cases.push([xml.replace(section,section+inactive.replace('id="1"','id="9"')),component]);
 }
 for(const [altered,component] of cases){
  for(const [input,format] of [[altered,'xml'],[deflateSync(altered).toString('base64url'),'code']])
   assert.throws(()=>decodeNativeDeclarations(input,format),
    e=>e.message==='POB2_NATIVE_STRUCTURE_UNSUPPORTED'&&e.component===component);
 }
});
test('fixed negative fixture transformations change only the designated native declaration',()=>{
 for(const [kind,component] of [['bad-node','TREE'],['bad-variant','GEM'],['bad-item','ITEM']]){
  const fixture=makeNativeNegative(xml,kind);
  assert.equal(fixture.component,component);
  const expected=decodeNativeDeclarations(fixture.xml,'xml').declarations;
  assert.throws(()=>verifyNativeDeclarations(expected,observation,structure,native),
   e=>e.message==='POB2_IMPORT_STRUCTURE_MISMATCH'&&e.component===component);
 }
});

test('multiple sets preserve declared catalog order, active ordinal and distinct native IDs',()=>{
 const spec=xml.match(/<Spec\b[^>]*>[\s\S]*?<\/Spec>/)[0];
 const skills=xml.match(/<SkillSet\b[^>]*>[\s\S]*?<\/SkillSet>/)[0];
 const items=xml.match(/<ItemSet\b[^>]*>[\s\S]*?<\/ItemSet>/)[0];
 const multi=xml.replace(spec,spec+spec.replace('54447,4739','54447').replace('<WeaponSet2 nodes="4739"/>',''))
  .replace(skills,skills+skills.replace('id="1"','id="7"').replace('level="2"','level="3"'))
  .replace(items,items+items.replace('id="1"','id="9"').replace('itemId="1"','itemId="2"'))
  .replace('activeSpec="1"','activeSpec="2"').replace('activeSkillSet="1"','activeSkillSet="7"')
  .replace('activeItemSet="1"','activeItemSet="9"');
 const e=decodeNativeDeclarations(multi,'xml');
 assert.equal(e.expected.activeSpec,2);
 assert.deepEqual(e.declarations.setCatalog,{specCount:2,skillSetIds:[1,7],itemSetIds:[1,9]});
 assert.deepEqual(e.declarations.nodes,[[54447,0]]);
 assert.equal(e.declarations.groups[0].gems[0].level,3);
 assert.deepEqual(e.declarations.equipped,{Amulet:2});
 const o=structuredClone(observation),s=structuredClone(structure),n=structuredClone(native);
 o.context.itemSet.value=9;s.activeSkillSet=7;s.tree.allocatedNodes.shift();
 s.skillGroups[0].gems[0].level=3;s.equipped[0].itemId=2;
 n.setCatalog=e.declarations.setCatalog;
 assert.equal(verifyNativeDeclarations(e.declarations,o,s,n),'VERIFIED_NATIVE_ACTIVE_SUBSET');
 for(const catalog of [{...n.setCatalog,specCount:1},{...n.setCatalog,skillSetIds:[7,1]},
  {...n.setCatalog,itemSetIds:[1]}]){
  assert.throws(()=>verifyNativeDeclarations(e.declarations,o,s,{...n,setCatalog:catalog}),err=>
   err.message==='POB2_IMPORT_STRUCTURE_MISMATCH'&&err.component==='SELECTION');
 }
 for(const bad of [multi.replace('activeSkillSet="7"','activeSkillSet="8"'),
  multi.replace('activeItemSet="9"','activeItemSet="8"'),multi.replace('<SkillSet id="7"','<SkillSet id="1"'),
  multi.replace('<ItemSet id="9"','<ItemSet id="1"'),multi.replace('itemId="1"','itemId="99"'),
  multi.replace('<WeaponSet2 nodes="4739"/>','<WeaponSet2 nodes="999"/>')]){
  assert.throws(()=>decodeNativeDeclarations(bad,'xml'),/POB2_NATIVE_STRUCTURE_UNSUPPORTED/);
 }
 assert.throws(()=>decodeNativeDeclarations(multi.replace('activeSpec="2"','activeSpec="3"'),'xml'),/INVALID_POB2_IMPORT/);
});

test('native attribute choices are explicit, scoped, unique and independently read back',()=>{
 const selected=xml.replace('strNodes=""','strNodes="54447"').replace('dexNodes=""','dexNodes="4739"');
 const e=decodeNativeDeclarations(selected,'xml').declarations;
 assert.deepEqual(e.attributeChoices,[[4739,'Dexterity'],[54447,'Strength']]);
 const observed={...native,attributeChoices:e.attributeChoices};
 assert.equal(verifyNativeDeclarations(e,observation,structure,observed),'VERIFIED_NATIVE_ACTIVE_SUBSET');
 for(const choices of [[],[[4739,'Strength'],[54447,'Strength']],[[4739,'Dexterity']]]){
  assert.throws(()=>verifyNativeDeclarations(e,observation,structure,{...observed,attributeChoices:choices}),
   err=>err.message==='POB2_IMPORT_STRUCTURE_MISMATCH'&&err.component==='TREE');
 }
 for(const bad of [selected.replace('intNodes=""','intNodes="4739"'),
  selected.replace('strNodes="54447"','strNodes="54447,54447"'),
  selected.replace('dexNodes="4739"','dexNodes="123456"'),
  selected.replace('intNodes=""','intNodes="bad"'),
  selected.replace('</Overrides>','<AttributeOverride strNodes="" dexNodes="" intNodes=""/></Overrides>')]){
  assert.throws(()=>decodeNativeDeclarations(bad,'xml'),/POB2_NATIVE_STRUCTURE_UNSUPPORTED/);
 }
});


test('ordinary tree jewel declarations need unique active allocated sockets and distinct inventory',()=>{
 const withJewel=xml.replace('54447,4739','54447,4739,55555').replace('<Sockets/>','<Sockets><Socket nodeId="55555" itemId="2"/></Sockets>');
 const e=decodeNativeDeclarations(withJewel,'xml').declarations;
 assert.deepEqual(e.treeJewels,[[55555,2]]);
 assert.deepEqual(decodeNativeDeclarations(deflateSync(withJewel).toString('base64url'),'code').declarations,e);
 for(const bad of [
  withJewel.replace('nodeId="55555"','nodeId="99999"'),
  withJewel.replace('itemId="2"/>','itemId="99"/>'),
  withJewel.replace('itemId="2"/>','itemId="0"/>'),
  withJewel.replace('itemId="2"/>','itemId="1"/>'),
  withJewel.replace('nodes="4739"','nodes="4739,55555"'),
  withJewel.replace('</Sockets>','<Socket nodeId="55555" itemId="2"/></Sockets>'),
  withJewel.replace('</Sockets>','<Socket nodeId="54447" itemId="2"/></Sockets>'),
  withJewel.replace('</Sockets>','</Sockets><Sockets/>'),
  withJewel.replace('<Socket nodeId="55555" itemId="2"/>','<Socket nodeId="55555" itemId="2"><Unexpected/></Socket>')
 ])assert.throws(()=>decodeNativeDeclarations(bad,'xml'),/POB2_NATIVE_STRUCTURE_UNSUPPORTED/);
 const s=structuredClone(structure);
 s.tree.allocatedNodes.push({nodeId:55555,mode:0,type:'Socket',free:false,granted:false});
 s.omittedOccupiedSlots=1;
 const n={...native,treeJewels:[[55555,2,'Sapphire','MAGIC']]};
 const marker='POB2_DECLARATIONS_V1\t';
 assert.deepEqual(readNativeIdentityRecord(marker+JSON.stringify([n.inventory,n.groups,[1,[1],[1]],[],n.treeJewels])),n);
 assert.equal(verifyNativeDeclarations(e,observation,s,n),'VERIFIED_NATIVE_ACTIVE_SUBSET');
 for(const change of [
  (s,n)=>delete n.treeJewels,(s,n)=>n.treeJewels[0][1]=1,
  (s,n)=>n.treeJewels[0][2]='Time-Lost Sapphire',(s,n)=>n.treeJewels[0][3]='UNIQUE',
  (s,n)=>s.tree.allocatedNodes.at(-1).type='Normal',
  (s,n)=>s.tree.allocatedNodes.at(-1).free=true,(s,n)=>s.omittedOccupiedSlots=2
 ]){
  const actual=structuredClone(s),observed=structuredClone(n);change(actual,observed);
  assert.throws(()=>verifyNativeDeclarations(e,observation,actual,observed),/POB2_IMPORT_STRUCTURE_MISMATCH/);
 }
 const item={itemId:2,base:'Sapphire',type:'Jewel',rarity:'MAGIC',quality:null,requirements:{}};
 const inv=[{...s.equipped[0]},item];delete inv[0].slot;
 assert.deepEqual(verifyInventory(inv,[1,2],s,n.treeJewels),inv);
 assert.throws(()=>verifyInventory([inv[0],{...item,type:'Amulet'}],[1,2],s,n.treeJewels),/R2_ITEM_READBACK/);
 for(const rows of [[],[[55555,2,'Sapphire','UNIQUE']],[[55555,2,'Sapphire','MAGIC'],[55556,2,'Ruby','RARE']]])
  assert.throws(()=>readNativeIdentityRecord(marker+JSON.stringify([n.inventory,n.groups,[1,[1],[1]],[],rows])),/POB2_IMPORT_STRUCTURE_MISMATCH/);
});

test('bounded Heart identity is distinct from ordinary and all other unique jewels',()=>{
 const marker='POB2_DECLARATIONS_V1\t';
 const heart=[55555,2,'Diamond','UNIQUE','HEART_OF_THE_WELL'];
 const wire=rows=>marker+JSON.stringify([native.inventory,native.groups,[1,[1],[1]],[],rows]);
 assert.deepEqual(readNativeIdentityRecord(wire([heart])).treeJewels,[heart]);
 for(const rows of [
  [[55555,2,'Diamond','UNIQUE']],[[55555,2,'Diamond','RARE','HEART_OF_THE_WELL']],
  [[55555,2,'Sapphire','UNIQUE','HEART_OF_THE_WELL']],[[55555,2,'Diamond','UNIQUE','OTHER']],
  [heart,[55556,3,'Diamond','UNIQUE','HEART_OF_THE_WELL']],
  [[55555,2,'Sapphire','MAGIC','HEART_OF_THE_WELL']]
 ])assert.throws(()=>readNativeIdentityRecord(wire(rows)),/POB2_IMPORT_STRUCTURE_MISMATCH/);
});

test('the Deadeye radius proof retains both node types and their weapon modes',()=>{
 const marker='POB2_DECLARATIONS_V1\t';
 const row=[32763,2,'Time-Lost Diamond','UNIQUE','AGAINST_THE_DARKNESS_SMALL',[[4739,1,'Normal'],[54447,0,'Notable']]];
 const wire=rows=>marker+JSON.stringify([native.inventory,native.groups,[1,[1],[1]],[],rows]);
 assert.deepEqual(readNativeIdentityRecord(wire([row])).treeJewels,[row]);
 for(const affected of [[[4739,1,'Normal']],[[4739,3,'Normal'],[54447,0,'Notable']],
  [[54447,0,'Notable'],[4739,1,'Normal']],[[4739,1,'Normal'],[4739,0,'Notable']],
  [[4739,1,'Normal'],[54447,0,'Keystone']]]){
  assert.throws(()=>readNativeIdentityRecord(wire([[...row.slice(0,5),affected]])),/POB2_IMPORT_STRUCTURE_MISMATCH/);
 }
 const allocatedNodes=[
  {nodeId:4739,mode:1,type:'Normal',free:false,granted:false},
  {nodeId:32763,mode:0,type:'Socket',free:false,granted:false},
  {nodeId:54447,mode:0,type:'Notable',free:false,granted:false},
 ];
 const layout={tree:{allocatedNodes}};
 const expected={primaryAscendancy:'Ranger1',inventory:[2],treeJewels:[[32763,2]]};
 assert.deepEqual(verifyNativeTreeJewels(expected,layout,[row]),[row]);
 const historicalDigest='9116a7fbfff5264e680ef723c6782b4fbea554cce017a3ca0f152cd7f863d706';
 const truncated=[32763,1,...row.slice(2)];
 assert.throws(()=>verifyNativeTreeJewels({...expected,inventory:[1],treeJewels:[[32763,1]]},layout,
  [truncated],historicalDigest),/POB2_IMPORT_STRUCTURE_MISMATCH/);
 assert.throws(()=>verifyNativeTreeJewels({...expected,primaryAscendancy:'Mercenary3'},layout,[row]),/POB2_IMPORT_STRUCTURE_MISMATCH/);
 for(const change of [n=>n.mode=2,n=>n.type='Notable',n=>n.granted=true]){
  const bad=structuredClone(layout);
  change(bad.tree.allocatedNodes[0]);
  assert.throws(()=>verifyNativeTreeJewels(expected,bad,[row]),/POB2_IMPORT_STRUCTURE_MISMATCH/);
 }
});

test('single radius jewel proof requires bounded sorted allocated common notables and exact numeric rolls',()=>{
 const marker='POB2_DECLARATIONS_V1\t';
 const radius=[55555,2,'Time-Lost Emerald','RARE','TIME_LOST_EMERALD_VERY_LARGE',[54447],[7,2,10,8]];
 const wire=rows=>marker+JSON.stringify([native.inventory,native.groups,[1,[1],[1]],[],rows]);
 assert.deepEqual(readNativeIdentityRecord(wire([radius])).treeJewels,[radius]);
 for(const alter of [
  row=>row[5]=[],row=>row[5]=[54447,54447],row=>row[5]=[54448,54447],row=>row[5]=[55555],
  row=>row[6]=[8,2,10,8],row=>row[6]=[7,2,10],row=>row[6]=[7,2,10,8.5],
  row=>row[3]='UNIQUE',row=>row[4]='UNKNOWN',row=>row[2]='Time-Lost Ruby',
 ]){const row=structuredClone(radius);alter(row);assert.throws(()=>readNativeIdentityRecord(wire([row])),/POB2_IMPORT_STRUCTURE_MISMATCH/);}
 assert.throws(()=>readNativeIdentityRecord(wire([radius,[55556,3,...radius.slice(2)]])),/POB2_IMPORT_STRUCTURE_MISMATCH/);
 const input=xml.replace('54447,4739','54447,4739,55555').replace('<Sockets/>','<Sockets><Socket nodeId="55555" itemId="2"/></Sockets>');
 const e=decodeNativeDeclarations(input,'xml').declarations;
 const s=structuredClone(structure);
 s.tree.allocatedNodes[1]={nodeId:54447,mode:0,type:'Notable',free:false,granted:false};
 s.tree.allocatedNodes.push({nodeId:55555,mode:0,type:'Socket',free:false,granted:false});
 s.omittedOccupiedSlots=1;
 const n={...native,treeJewels:[radius]};
 assert.equal(verifyNativeDeclarations(e,observation,s,n),'VERIFIED_NATIVE_ACTIVE_SUBSET');
 for(const alter of [x=>x.type='Normal',x=>x.mode=1,x=>x.granted=true,x=>x.free=true]){
  const bad=structuredClone(s);alter(bad.tree.allocatedNodes[1]);
  assert.throws(()=>verifyNativeDeclarations(e,observation,bad,n),/POB2_IMPORT_STRUCTURE_MISMATCH/);
 }
});

test('Oracle socket proof is specific to the original snapshot and both active sources',()=>{
 const digest='20763fa42c5a883ccb2692523c9a1f7a4c0a6a2edb1b270fd12ec91e2ed1fe7d';
 const sockets=[[[11184,23,4,null]],[21,20]];
 const treeJewels=[[11184,4,'Sapphire','RARE']];
 const wire=proof=>'POB2_DECLARATIONS_V1\t'+JSON.stringify([[4,20,21,23],native.groups,[1,[1],[1]],[],treeJewels,proof]);
 const evidence=readNativeIdentityRecord(wire(sockets));
 const expected={treeJewels:[[11184,4]],inventory:evidence.inventory,extraSockets:sockets};
 const actual={tree:{allocatedNodes:[{nodeId:11184,type:'Socket',mode:0,free:true,granted:true}]},
  equipped:[{slot:'Helmet',itemId:23,base:'Kamasan Tiara'},{slot:'Gloves',itemId:21,base:'Sirenscale Gloves'}]};
 assert.equal(verifyExtraSockets(expected,actual,evidence.extraSockets,digest),1);
 assert.deepEqual(verifyNativeTreeJewels(expected,actual,treeJewels,digest),treeJewels);
 assert.throws(()=>readNativeIdentityRecord(wire([[[11184,23,4,null]],[21,22]])),/POB2_IMPORT_STRUCTURE_MISMATCH/);
 assert.throws(()=>verifyExtraSockets(expected,actual,undefined,digest),/POB2_IMPORT_STRUCTURE_MISMATCH/);
 assert.throws(()=>verifyExtraSockets(expected,actual,sockets,'0'.repeat(64)),/POB2_IMPORT_STRUCTURE_MISMATCH/);
 assert.throws(()=>verifyExtraSockets(expected,{...actual,equipped:actual.equipped.slice(0,1)},sockets,digest),
  /POB2_IMPORT_STRUCTURE_MISMATCH/);
 assert.throws(()=>decodeNativeDeclarations(xml.replace('name="Amulet"','name="Gloves Jewel Socket 1"'),'xml'),
  /POB2_NATIVE_STRUCTURE_UNSUPPORTED/);
});

test('Varashta minion records survive the worker-to-host boundary only with exact bounded fields',()=>{
 const digest='d8e31782e8efb3dbff6af9c6b97748ffc3555c9e170742f0e93339ab1e82d85b';
 const navira={context:{skill:{status:'OBSERVED',value:'Navira, the Last Mirage'}}};
 const stats=verifyNativeMinion(navira,[12324,760934.853952,411761.28460606,0.54112554112554,38.88],digest);
 assert.deepEqual(verifyNativeMinion(navira,JSON.parse(JSON.stringify(stats)),digest),stats);
 for(const invalid of [undefined,{...stats,unvetted:1},{...stats,critChance:-1},{...stats,life:0}]){
  assert.throws(()=>verifyNativeMinion(navira,invalid,digest),/POB2_IMPORT_STRUCTURE_MISMATCH/);
 }
 assert.throws(()=>verifyNativeMinion(navira,stats,'0'.repeat(64)),/POB2_IMPORT_STRUCTURE_MISMATCH/);
});
