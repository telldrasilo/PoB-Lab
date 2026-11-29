// In-memory search over the bounded normalized stash observation.
// This is not an affix resolver, resource ledger or public MCP tool.
import {STASH_LIMITS} from './stash-import.mjs';
const groups=['implicitMods','explicitMods','craftedMods','enchantMods','fracturedMods','veiledMods','utilityMods'];
const flags=['identified','corrupted','duplicated','fractured','synthesised','veiled','replica','searing','tangled'];
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const exact=(x,allowed)=>object(x)&&Object.keys(x).every(k=>allowed.includes(k));
const validText=(x,max)=>typeof x==='string'&&x.length>0&&x.length<=max&&x.trim()===x&&!/[\x00-\x1f\x7f\ufffd]/u.test(x);
const int=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
const fail=()=>{throw Error('STASH_INVALID_SEARCH');};

export function searchStash(snapshot,query={}){
 if(!object(snapshot)||snapshot.schema!==1||snapshot.source!=='poe-view2-csv-rawjson'||
    !/^[a-f0-9]{64}$/.test(snapshot.snapshot_id??'')||!Array.isArray(snapshot.items)||
    snapshot.items.length>STASH_LIMITS.rows||snapshot.observations!==snapshot.items.length||
    snapshot.provenance?.scope!=='exported_rows'||snapshot.provenance?.completeness!=='unknown')
  throw Error('STASH_INVALID_SNAPSHOT');
 if(!exact(query,['tab_label','base_type','min_item_level','max_item_level','flags','mods','known_identity_only','offset','limit']))fail();
 for(const k of ['tab_label','base_type'])if(Object.hasOwn(query,k)&&!validText(query[k],256))fail();
 for(const k of ['min_item_level','max_item_level'])if(Object.hasOwn(query,k)&&!int(query[k],0,100))fail();
 if(query.min_item_level!==undefined&&query.max_item_level!==undefined&&query.min_item_level>query.max_item_level)fail();
 if(Object.hasOwn(query,'flags')&&(!exact(query.flags,flags)||Object.values(query.flags).some(x=>typeof x!=='boolean')))fail();
 if(Object.hasOwn(query,'known_identity_only')&&typeof query.known_identity_only!=='boolean')fail();
 const clauses=Object.hasOwn(query,'mods')?query.mods:[];
 if(!Array.isArray(clauses)||clauses.length>4)fail();
 const seen=new Set(),normalized=[];
 for(const clause of clauses){
  if(!exact(clause,['group','text'])||Object.keys(clause).length!==2||!groups.includes(clause.group)||!validText(clause.text,160))fail();
  const text=clause.text.toLowerCase(),key=JSON.stringify([clause.group,text]);
  if(seen.has(key))fail();seen.add(key);normalized.push({group:clause.group,text});
 }
 const offset=Object.hasOwn(query,'offset')?query.offset:0,limit=Object.hasOwn(query,'limit')?query.limit:25;
 if(!int(offset,0,STASH_LIMITS.rows)||!int(limit,1,50))fail();
 // A negative filter requires an observed false, never unknown/null.
 const matches=[];
 for(const i of snapshot.items){
  if(!object(i)||!int(i.ordinal,1,STASH_LIMITS.rows)||!object(i.flags)||!object(i.mods))
   throw Error('STASH_INVALID_SNAPSHOT');
  if(query.tab_label!==undefined&&i.tab_label!==query.tab_label||
     query.base_type!==undefined&&i.base_type!==query.base_type||
     query.known_identity_only===true&&i.identity!=='exported_id'||
     query.min_item_level!==undefined&&(!int(i.item_level,0,100)||i.item_level<query.min_item_level)||
     query.max_item_level!==undefined&&(!int(i.item_level,0,100)||i.item_level>query.max_item_level)||
     Object.entries(query.flags??{}).some(([k,v])=>i.flags[k]!==v))continue;
  if(!normalized.every(c=>Array.isArray(i.mods[c.group])&&i.mods[c.group].some(t=>typeof t==='string'&&t.toLowerCase().includes(c.text))))continue;
  // Return only references, no raw payload or unrelated item metadata.
  matches.push({ordinal:i.ordinal,item_id:i.item_id,identity:i.identity,tab_label:i.tab_label,
   inventory_id:i.inventory_id,x:i.x,y:i.y,base_type:i.base_type,item_level:i.item_level,
   matched_mods:normalized.map(c=>({group:c.group,lines:i.mods[c.group].filter(t=>typeof t==='string'&&t.toLowerCase().includes(c.text))}))});
 }
 const page=matches.slice(offset,offset+limit);
 return {snapshot_id:snapshot.snapshot_id,scope:'exported_rows',completeness:'unknown',match_count:matches.length,
  offset,limit,next_offset:offset+page.length<matches.length?offset+page.length:null,
  rows:page,limitations:['text-substring-not-affix-id-or-tier','no-cross-snapshot-availability-or-craft-eligibility']};
}
