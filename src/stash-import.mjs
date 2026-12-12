// Offline PoE-VIEW2 CSV + RawJSON adapter. No filesystem/network/engine access.
// The export is an observation, not an authenticated or complete stash.
import {createHash} from 'node:crypto';

export const STASH_LIMITS=Object.freeze({bytes:2*1024*1024,rows:500,fieldChars:128*1024,jsonDepth:16,jsonNodes:20000});
const columns=['Tab','InventoryId','X','Y','Name','Rarity','TypeLine','BaseType','Category','ItemLevel','Level','Quality','StackSize','ReqLevel','ReqStr','ReqDex','ReqInt','Sockets','Links','Identified','Corrupted','Mirrored','Fractured','Synthesised','Veiled','Replica','Searing','Tangled','Influences','Properties','ImplicitMods','ExplicitMods','CraftedMods','EnchantMods','FracturedMods','VeiledMods','UtilityMods','Note','ValueChaos','ItemId','RawJSON'];
const modFields=['implicitMods','explicitMods','craftedMods','enchantMods','fracturedMods','veiledMods','utilityMods'];
const flagFields=['identified','corrupted','duplicated','fractured','synthesised','veiled','replica','searing','tangled'];
const fail=code=>{throw Error(code);};
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const digest=x=>createHash('sha256').update(x,'utf8').digest('hex');
const own=(o,k)=>Object.hasOwn(o,k)?o[k]:undefined;
const invalidText=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffd]/u;
function stringValue(x,max=512){
 if(x===undefined||x===null||x==='')return null;
 if(typeof x!=='string'||x.length>max||invalidText.test(x))fail('STASH_INVALID_FIELD');
 return x;
}
function integer(x,min,max){
 if(x===undefined||x===null)return null;
 if(!Number.isSafeInteger(x)||x<min||x>max)fail('STASH_INVALID_FIELD');
 return x;
}
function bool(x){
 if(x===undefined||x===null)return null;
 if(typeof x!=='boolean')fail('STASH_INVALID_FIELD');
 return x;
}
// RFC-style doubled quotes, semicolon delimiter, CRLF or LF. Fail closed
// on malformed quoting; never interpret formula-like text or open any path.
function parseRows(input){
 if(typeof input!=='string'||Buffer.byteLength(input,'utf8')>STASH_LIMITS.bytes||invalidText.test(input))fail('STASH_INPUT_LIMIT_OR_ENCODING');
 const raw=input.startsWith('\uFEFF')?input.slice(1):input;
 const rows=[];let row=[],field='',state='start';
 const addChar=c=>{field+=c;if(field.length>STASH_LIMITS.fieldChars)fail('STASH_FIELD_LIMIT');};
 const addField=()=>{row.push(field);field='';state='start';if(row.length>columns.length)fail('STASH_CSV_COLUMNS');};
 const addRow=()=>{addField();if(row.length!==columns.length)fail('STASH_CSV_COLUMNS');rows.push(row);row=[];if(rows.length>STASH_LIMITS.rows+1)fail('STASH_ROW_LIMIT');};
 for(let i=0;i<raw.length;i++){
  const c=raw[i];
  if(state==='quoted'){
   if(c==='"'){if(raw[i+1]==='"'){addChar('"');i++;}else state='closed';}
   else addChar(c);
   continue;
  }
  if(c===';'){addField();continue;}
  if(c==='\r'||c==='\n'){
   if(c==='\r'){if(raw[i+1]!=='\n')fail('STASH_CSV_SYNTAX');i++;}
   addRow();continue;
  }
  if(state==='closed')fail('STASH_CSV_SYNTAX');
  if(c==='"'){if(state!=='start')fail('STASH_CSV_SYNTAX');state='quoted';continue;}
  state='plain';addChar(c);
 }
 if(state==='quoted')fail('STASH_CSV_SYNTAX');
 if(row.length||field.length||state!=='start')addRow();
 if(!rows.length||rows[0].some((x,i)=>x!==columns[i]))fail('STASH_UNSUPPORTED_HEADER');
 return rows.slice(1);
}
// JSON.parse validates syntax but silently keeps the last duplicate member.
// Scan the same valid JSON text, counting every value before projecting it.
// Decode keys with JSON.parse so escape aliases cannot conceal duplicates.
function assertUniqueJsonMembers(text){
 let pos=0,nodes=0;
 const ws=()=>{while(pos<text.length&&/[\x20\t\r\n]/.test(text[pos]))pos++;};
 const stringToken=()=>{
  const start=pos++;
  while(pos<text.length){
   const c=text[pos++];
   if(c==='\\'){pos++;continue;}
   if(c==='"')return text.slice(start,pos);
  }
  fail('STASH_INVALID_JSON');
 };
 function value(depth){
  if(++nodes>STASH_LIMITS.jsonNodes||depth>STASH_LIMITS.jsonDepth)fail('STASH_JSON_LIMIT');
  ws();const c=text[pos];
  if(c==='{'){
   pos++;ws();const keys=new Set();
   if(text[pos]==='}'){pos++;return;}
   while(pos<text.length){
    if(text[pos]!=='"')fail('STASH_INVALID_JSON');
    const key=JSON.parse(stringToken());
    if(keys.has(key))fail('STASH_DUPLICATE_JSON_MEMBER');
    keys.add(key);ws();
    if(text[pos++]!==':')fail('STASH_INVALID_JSON');
    value(depth+1);ws();
    const next=text[pos++];
    if(next==='}')return;
    if(next!==',')fail('STASH_INVALID_JSON');
    ws();
   }
   fail('STASH_INVALID_JSON');
  }
  if(c==='['){
   pos++;ws();
   if(text[pos]===']'){pos++;return;}
   while(pos<text.length){
    value(depth+1);ws();
    const next=text[pos++];
    if(next===']')return;
    if(next!==',')fail('STASH_INVALID_JSON');
   }
   fail('STASH_INVALID_JSON');
  }
  if(c==='"'){stringToken();return;}
  const start=pos;
  while(pos<text.length&&!/[\x20\t\r\n,\]}]/.test(text[pos]))pos++;
  if(pos===start)fail('STASH_INVALID_JSON');
 }
 value(0);ws();
 if(pos!==text.length)fail('STASH_INVALID_JSON');
}
function parseJson(text){
 let obj;try{obj=JSON.parse(text);}catch{fail('STASH_INVALID_JSON');}
 if(!object(obj))fail('STASH_INVALID_JSON');
 assertUniqueJsonMembers(text);
 return obj;
}
function metadata(m){
 if(!object(m)||Object.keys(m).sort().join(',')!=='league,observed_at,platform')fail('STASH_INVALID_METADATA');
 const league=stringValue(m.league,120);
 if(!league||!['pc','xbox','sony'].includes(m.platform))fail('STASH_INVALID_METADATA');
 const observed_at=m.observed_at;
 if(observed_at!==null){
  if(typeof observed_at!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(observed_at))fail('STASH_INVALID_METADATA');
  const date=new Date(observed_at);
  if(!Number.isFinite(date.getTime())||date.toISOString()!==observed_at)fail('STASH_INVALID_METADATA');
 }
 return {league,platform:m.platform,observed_at,scope:'exported_rows',completeness:'unknown'};
}
function mods(raw,key){
 const v=own(raw,key);
 if(v===undefined||v===null)return null;
 if(!Array.isArray(v)||v.length>100)fail('STASH_INVALID_MOD_LIST');
 // No coercion of nested descriptions into affix text.
 return v.map(t=>{const s=stringValue(t,2048);if(s===null)fail('STASH_INVALID_MOD_LIST');return s;});
}
function sockets(raw){
 const v=own(raw,'sockets');
 if(v===undefined||v===null)return null;
 if(!Array.isArray(v)||v.length>16)fail('STASH_INVALID_SOCKETS');
 return v.map(s=>{
  if(!object(s))fail('STASH_INVALID_SOCKETS');
  const group=integer(own(s,'group'),0,31),colour=stringValue(own(s,'sColour'),8);
  if(group===null||colour===null)fail('STASH_INVALID_SOCKETS');
  return {group,colour};
 });
}
function item(row,ordinal){
 const f=Object.fromEntries(columns.map((k,i)=>[k,row[i]])),raw=parseJson(f.RawJSON);
 const id=stringValue(own(raw,'id'),128),inventory=stringValue(own(raw,'inventoryId'),128);
 const x=integer(own(raw,'x'),0,65535),y=integer(own(raw,'y'),0,65535);
 const base=stringValue(own(raw,'baseType')),type=stringValue(own(raw,'typeLine'));
 const ilvl=integer(own(raw,'ilvl'),0,100),quantity=integer(own(raw,'stackSize'),1,1000000000);
 const tab=stringValue(f.Tab,256);
 if(!tab)fail('STASH_INVALID_FIELD');
 // Exact exporter encodes absent fields as blank; ilvl=0 likewise blank.
 for(const [flat,value] of [[f.ItemId,id],[f.InventoryId,inventory],[f.X,x],[f.Y,y],[f.BaseType,base],[f.TypeLine,type],[f.ItemLevel,ilvl||null],[f.StackSize,quantity]])
  if(flat!==(value===null?'':String(value)))fail('STASH_EXPORT_CONFLICT');
 const influence=own(raw,'influences');
 if(influence!==undefined&&influence!==null&&(!object(influence)||Object.keys(influence).length>32||Object.values(influence).some(v=>typeof v!=='boolean')))fail('STASH_INVALID_FIELD');
 const flags=Object.fromEntries(flagFields.map(k=>[k,bool(own(raw,k))]));
 const flagColumns=['Identified','Corrupted','Mirrored','Fractured','Synthesised','Veiled','Replica','Searing','Tangled'];
 for(const [i,key] of flagFields.entries()){
  const v=flags[key],expected=v===true?'yes':key==='identified'&&v===false?'no':'';
  if(f[flagColumns[i]]!==expected)fail('STASH_EXPORT_CONFLICT');
 }
 const influences=influence==null?null:Object.keys(influence).filter(k=>influence[k]).sort().map(k=>stringValue(k,80));
 if(f.Influences!==(influences??[]).join(' | '))fail('STASH_EXPORT_CONFLICT');
 const links=sockets(raw),groups=new Map();
 for(const socket of links??[]){
  if(!groups.has(socket.group))groups.set(socket.group,[]);
  groups.get(socket.group).push(socket.colour);
 }
 const maxLinks=links===null?null:Math.max(0,...Array.from(groups.values(),g=>g.length));
 const socketString=[...groups.entries()].sort(([a],[b])=>a-b).map(([,colours])=>colours.join('-')).join(' ');
 if(f.Sockets!==socketString||f.Links!==(maxLinks?String(maxLinks):''))fail('STASH_EXPORT_CONFLICT');
 const nested=own(raw,'socketedItems');
 if(nested!==undefined&&nested!==null&&!Array.isArray(nested))fail('STASH_INVALID_FIELD');
 return {ordinal,item_id:id,identity:id===null?'unknown':'exported_id',tab_label:tab,inventory_id:inventory,x,y,
  name:stringValue(own(raw,'name')),base_type:base,type_line:type,frame_type:integer(own(raw,'frameType'),0,100),
  item_level:ilvl,stack_quantity:quantity,flags,
  influences,
  sockets:links,max_links:maxLinks,nested_items_not_indexed:nested==null?null:nested.length,
  mods:Object.fromEntries(modFields.map(k=>[k,mods(raw,k)])),affix_identity:'unresolved'};
}
export function parsePoeViewRawCsv(input,meta){
 const provenance=metadata(meta),rows=parseRows(input),seen=new Set();
 const items=rows.map((row,i)=>{
  const v=item(row,i+1);
  if(v.item_id!==null){if(seen.has(v.item_id))fail('STASH_DUPLICATE_ITEM_ID');seen.add(v.item_id);}
  return v;
 });
 const source_sha256=digest(input);
 const snapshot_id=digest(JSON.stringify({schema:1,source_sha256,provenance}));
 return {schema:1,source:'poe-view2-csv-rawjson',adapter_reference_revision:'281abbd84b1c093adb9c8ac37c3280efabfbb4e9',
  source_sha256,snapshot_id,provenance,observations:items.length,unknown_identity_count:items.filter(i=>i.item_id===null).length,items,
  limitations:['exporter-model-not-raw-api-attestation','tab-label-not-stable-id','nested-items-not-indexed','no-affix-resolution','no-resource-total-or-availability-claim']};
}
