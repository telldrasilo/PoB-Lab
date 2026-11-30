import test from 'node:test';
import assert from 'node:assert/strict';
import {parsePoeViewRawCsv,STASH_LIMITS} from '../src/stash-import.mjs';

const header='Tab;InventoryId;X;Y;Name;Rarity;TypeLine;BaseType;Category;ItemLevel;Level;Quality;StackSize;ReqLevel;ReqStr;ReqDex;ReqInt;Sockets;Links;Identified;Corrupted;Mirrored;Fractured;Synthesised;Veiled;Replica;Searing;Tangled;Influences;Properties;ImplicitMods;ExplicitMods;CraftedMods;EnchantMods;FracturedMods;VeiledMods;UtilityMods;Note;ValueChaos;ItemId;RawJSON';
const cols=header.split(';'), meta={league:'Standard',platform:'pc',observed_at:null};
const rare={id:'synthetic-1',name:'Synthetic Amulet',baseType:'Jade Amulet',typeLine:'Jade Amulet',frameType:2,inventoryId:'Stash1',x:0,y:2,ilvl:85,identified:true,corrupted:false,fractured:true,explicitMods:['+30% to Fire Resistance','line; with "quote"\nand newline'],fracturedMods:['+50 to Strength'],craftedMods:[],sockets:[{group:0,sColour:'R'},{group:0,sColour:'G'},{group:1,sColour:'B'}],influences:{shaper:true,elder:false},note:'SECRET-NOTE',icon:'https://example.invalid/private',socketedItems:[{id:'nested'}]};
const csvField=v=>'"'+String(v??'').replaceAll('"','""')+'"';
function row(raw,overrides={}){
 const fields={Tab:'Rares; selected',InventoryId:raw.inventoryId,X:raw.x,Y:raw.y,TypeLine:raw.typeLine,BaseType:raw.baseType,ItemLevel:raw.ilvl||'',StackSize:raw.stackSize,ItemId:raw.id,RawJSON:JSON.stringify(raw),Note:'=FORMULA()',...overrides};
 return cols.map(k=>csvField(fields[k])).join(';');
}
const csv=(...rows)=>'\uFEFF'+header+'\r\n'+rows.join('\r\n')+(rows.length?'\r\n':'');
test('raw export: exact provenance, groups, quoted values, omission of unrelated data',()=>{
 const input=csv(row(rare));const a=parsePoeViewRawCsv(input,meta),i=a.items[0];
 assert.equal(a.observations,1);assert.equal(a.provenance.completeness,'unknown');
 assert.equal(a.provenance.observed_at,null);assert.equal(i.tab_label,'Rares; selected');assert.equal(i.x,0);
 assert.equal(i.item_level,85);assert.equal(i.flags.fractured,true);assert.equal(i.flags.duplicated,null);
 assert.equal(i.mods.explicitMods[1],rare.explicitMods[1]);assert.deepEqual(i.mods.fracturedMods,['+50 to Strength']);
 assert.deepEqual(i.mods.craftedMods,[]);assert.equal(i.mods.utilityMods,null);
 assert.equal(i.max_links,2);assert.equal(i.nested_items_not_indexed,1);
 assert.deepEqual(i.influences,['shaper']);assert.equal(i.affix_identity,'unresolved');assert.equal(i.stack_quantity,null);
 assert.ok(!JSON.stringify(a).includes('SECRET-NOTE'));assert.ok(!JSON.stringify(a).includes('example.invalid'));
 assert.ok(!JSON.stringify(a).includes('FORMULA'));assert.deepEqual(a,parsePoeViewRawCsv(input,meta));
 assert.notEqual(a.snapshot_id,parsePoeViewRawCsv(input,{...meta,league:'SSF'}).snapshot_id);
});
test('unknown identity is explicit; duplicate known IDs rejected atomically',()=>{
 const a=parsePoeViewRawCsv(csv(row({...rare,id:null})),meta);
 assert.equal(a.unknown_identity_count,1);assert.equal(a.items[0].identity,'unknown');
 assert.throws(()=>parsePoeViewRawCsv(csv(row(rare),row(rare)),meta),/STASH_DUPLICATE_ITEM_ID/);
 assert.equal(parsePoeViewRawCsv(csv(),meta).observations,0);
});
test('flat/raw conflict, header mismatch, malformed syntax, malformed JSON and metadata rejected',()=>{
 for(const bad of [{ItemId:'other'},{X:'5'},{BaseType:'Other'},{ItemLevel:'86'},{StackSize:'3'}])
  assert.throws(()=>parsePoeViewRawCsv(csv(row(rare,bad)),meta),/STASH_EXPORT_CONFLICT/);
 assert.throws(()=>parsePoeViewRawCsv(csv(row(rare)).replace('RawJSON','Other'),meta),/STASH_UNSUPPORTED_HEADER/);
 assert.throws(()=>parsePoeViewRawCsv(header+'\n"unfinished',meta),/STASH_CSV_SYNTAX/);
 assert.throws(()=>parsePoeViewRawCsv(csv(row(rare,{RawJSON:'[]'})),meta),/STASH_INVALID_JSON/);
 assert.throws(()=>parsePoeViewRawCsv(csv(row(rare)),{...meta,observed_at:'2026-02-31T12:00:00.000Z'}),/STASH_INVALID_METADATA/);
 assert.throws(()=>parsePoeViewRawCsv(csv(row(rare)),{...meta,token:'never'}),/STASH_INVALID_METADATA/);
});
test('strict field types, bounded bytes, field, rows and JSON nesting',()=>{
 assert.throws(()=>parsePoeViewRawCsv(csv(row({...rare,fractured:'false'})),meta),/STASH_INVALID_FIELD/);
 assert.throws(()=>parsePoeViewRawCsv(csv(row({...rare,craftedMods:[{description:'unknown'}]})),meta),/STASH_INVALID_FIELD/);
 assert.throws(()=>parsePoeViewRawCsv(csv(row({...rare,sockets:[{group:-1,sColour:'R'}]})),meta),/STASH_INVALID_FIELD/);
 assert.throws(()=>parsePoeViewRawCsv('x'.repeat(STASH_LIMITS.bytes+1),meta),/STASH_INPUT_LIMIT/);
 assert.throws(()=>parsePoeViewRawCsv(csv(row(rare,{Note:'x'.repeat(STASH_LIMITS.fieldChars+1)})),meta),/STASH_FIELD_LIMIT/);
 assert.throws(()=>parsePoeViewRawCsv(csv(...Array.from({length:STASH_LIMITS.rows+1},(_,i)=>row({id:String(i)}))),meta),/STASH_ROW_LIMIT/);
 let deep={};for(let i=0;i<STASH_LIMITS.jsonDepth+1;i++)deep={deep};
 assert.throws(()=>parsePoeViewRawCsv(csv(row({...rare,extra:deep})),meta),/STASH_JSON_LIMIT/);
});

test('duplicate JSON members cannot be silently overwritten, even under escaped aliases',()=>{
 const raw=JSON.stringify(rare);
 for(const prefix of ['"id":"other",','"id":"synthetic-1",','"\\u0069d":"other",','"corrupted":true,','"explicitMods":[],']){
  assert.throws(()=>parsePoeViewRawCsv(csv(row(rare,{RawJSON:'{'+prefix+raw.slice(1)})),meta),/STASH_DUPLICATE_JSON_MEMBER/);
 }
 const nested=raw.slice(0,-1)+',"extra":{"a":1,"\\u0061":2}}';
 assert.throws(()=>parsePoeViewRawCsv(csv(row(rare,{RawJSON:nested})),meta),/STASH_DUPLICATE_JSON_MEMBER/);
 const array=raw.slice(0,-1)+',"extra":[{"a":1,"a":2}]}';
 assert.throws(()=>parsePoeViewRawCsv(csv(row(rare,{RawJSON:array})),meta),/STASH_DUPLICATE_JSON_MEMBER/);
 const allowed={...rare,extra:[{a:1},{a:2}],note:'{"id":"a","id":"b"} \\" \\u0061'};
 assert.equal(parsePoeViewRawCsv(csv(row(allowed)),meta).items[0].item_id,rare.id);
 const proto=raw.slice(0,-1)+',"extra":{"__proto__":1,"__proto__":2}}';
 assert.throws(()=>parsePoeViewRawCsv(csv(row(rare,{RawJSON:proto})),meta),/STASH_DUPLICATE_JSON_MEMBER/);
 const many=raw.slice(0,-1)+',"extra":['+Array.from({length:STASH_LIMITS.jsonNodes},()=>0).join(',')+']}';
 assert.throws(()=>parsePoeViewRawCsv(csv(row(rare,{RawJSON:many})),meta),/STASH_JSON_LIMIT/);
});
