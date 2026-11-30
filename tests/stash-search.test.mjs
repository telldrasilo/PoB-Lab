import test from 'node:test';
import assert from 'node:assert/strict';
import {parsePoeViewRawCsv} from '../src/stash-import.mjs';
import {searchStash} from '../src/stash-search.mjs';
const header='Tab;InventoryId;X;Y;Name;Rarity;TypeLine;BaseType;Category;ItemLevel;Level;Quality;StackSize;ReqLevel;ReqStr;ReqDex;ReqInt;Sockets;Links;Identified;Corrupted;Mirrored;Fractured;Synthesised;Veiled;Replica;Searing;Tangled;Influences;Properties;ImplicitMods;ExplicitMods;CraftedMods;EnchantMods;FracturedMods;VeiledMods;UtilityMods;Note;ValueChaos;ItemId;RawJSON';
function row(id,tab,base,ilvl,fields={}){
 const raw={id,inventoryId:'Stash',baseType:base,typeLine:base,ilvl,x:0,y:0,...fields};
 const data={Tab:tab,InventoryId:'Stash',X:0,Y:0,TypeLine:base,BaseType:base,ItemLevel:ilvl,ItemId:id,RawJSON:JSON.stringify(raw),Identified:raw.identified===true?'yes':raw.identified===false?'no':'',Corrupted:raw.corrupted===true?'yes':'',Fractured:raw.fractured===true?'yes':''};
 return header.split(';').map(k=>'"'+String(data[k]??'').replaceAll('"','""')+'"').join(';');
}
const snapshot=parsePoeViewRawCsv(header+'\n'+[
 row('a','Donors','Jade Amulet',85,{fractured:true,corrupted:false,fracturedMods:['+55 to Strength'],explicitMods:['+38% to Global Critical Strike Multiplier']}),
 row('b','Donors','Jade Amulet',83,{fractured:false,corrupted:false,explicitMods:['+50 to Strength']}),
 row('c','Other','Jade Amulet',85,{fractured:true,fracturedMods:['+50 to Strength']}),
 row(null,'Donors','Jade Amulet',85,{fractured:true,corrupted:false,fracturedMods:['+50 to Strength']}),
 row('d','Donors','Amber Amulet',null,{fractured:true,corrupted:false,fracturedMods:['+50 to Strength']})
].join('\n'),{league:'Standard',platform:'pc',observed_at:null});
test('combined exact filters and grouped case-insensitive mod search; missing identity excluded when requested',()=>{
 const q={tab_label:'Donors',base_type:'Jade Amulet',min_item_level:85,flags:{fractured:true,corrupted:false},
  known_identity_only:true,mods:[{group:'fracturedMods',text:'STRENGTH'},{group:'explicitMods',text:'critical strike multiplier'}]};
 const a=searchStash(snapshot,q);
 assert.equal(a.match_count,1);assert.equal(a.rows[0].item_id,'a');assert.equal(a.rows[0].ordinal,1);
 assert.deepEqual(a.rows[0].matched_mods[0].lines,['+55 to Strength']);
 assert.equal(a.snapshot_id,snapshot.snapshot_id);assert.equal(a.completeness,'unknown');
 assert.equal(a.next_offset,null);assert.ok(!JSON.stringify(a).includes('affix_identity'));
});
test('unknown is not false or zero; exact groups not interchangeable',()=>{
 assert.deepEqual(searchStash(snapshot,{flags:{corrupted:false}}).rows.map(i=>i.item_id),['a','b',null,'d']);
 assert.deepEqual(searchStash(snapshot,{min_item_level:0}).rows.map(i=>i.item_id),['a','b','c',null]);
 assert.deepEqual(searchStash(snapshot,{mods:[{group:'explicitMods',text:'strength'}]}).rows.map(i=>i.item_id),['b']);
 assert.equal(searchStash(snapshot,{known_identity_only:true}).match_count,4);
});
test('stable bounded pagination and empty page',()=>{
 const first=searchStash(snapshot,{limit:2});assert.equal(first.match_count,5);assert.equal(first.next_offset,2);
 const second=searchStash(snapshot,{limit:2,offset:first.next_offset});assert.deepEqual(second.rows.map(i=>i.ordinal),[3,4]);assert.equal(second.next_offset,4);
 assert.equal(searchStash(snapshot,{offset:5}).rows.length,0);assert.equal(searchStash(snapshot,{offset:5}).next_offset,null);
});
test('reject unsupported filters and invalid query ranges',()=>{
 for(const bad of [{tier:1},{limit:51},{offset:-1},{base_type:' '},{min_item_level:90,max_item_level:80},{flags:{corrupted:null}},
  {flags:{secret:true}},{known_identity_only:1},{mods:[{group:'any',text:'Life'}]},
  {mods:[{group:'explicitMods',text:'Life'},{group:'explicitMods',text:'life'}]},
  {mods:null},{limit:null}])assert.throws(()=>searchStash(snapshot,bad),/STASH_INVALID_SEARCH/);
 assert.throws(()=>searchStash({...snapshot,observations:0}),/STASH_INVALID_SNAPSHOT/);
});
