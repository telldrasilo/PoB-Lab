// SPDX-License-Identifier: GPL-3.0-only
// Strict, modern native active-build subset. Parse declarations independently
// of PoB's forgiving loader using the already bounded native XML scanner.
// This is not validation of every modifier, config, skill part or game rule.
import {GEMLING,GEMLING_RADIUS_MODES} from '../../src/public-endgame-ci-receipt.mjs';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {decodePob2Import} from './import-build.mjs';
const slots=new Set(['Weapon 1','Weapon 2','Weapon 1 Swap','Weapon 2 Swap','Helmet','Body Armour','Gloves','Boots','Amulet','Ring 1','Ring 2','Ring 3','Belt','Charm 1','Charm 2','Charm 3','Flask 1','Flask 2','Arm 1','Arm 2','Leg 1','Leg 2']);
const oracleWeekOneDigest='20763fa42c5a883ccb2692523c9a1f7a4c0a6a2edb1b270fd12ec91e2ed1fe7d';
const martialDigest='b41e9b8ba8011254a3fa6044a371ff61838bad49287438efe5f5fdd87ec9436d';
const deadeyeLatestDigest='4c06c3ad9e6a16e2a4446fe139ad0746b23c15e492d16caafd1072f7b4332f38';
const varashtaDigest='d8e31782e8efb3dbff6af9c6b97748ffc3555c9e170742f0e93339ab1e82d85b';
const oracleFinalDigest='0d1ecb72d8baf99d192cf8ffe48e4db21cefe6f72eda997d71ab86ce65e92898';
const infernalistFinalDigest='64b4561f882282f739c8399ebe30cc5c4dc7a2cbc2be4759d982359e98caf4a0';
const gloveSocket='Gloves Jewel Socket 1';
const socketProfiles=new Map([
 [oracleWeekOneDigest,{ascendancy:'Druid1',gloves:[21,20],base:'Sirenscale Gloves',helmet:'Kamasan Tiara',grants:[[11184,23,4,null]]}],
 ['9d5155db4451c65b5f8b03afd99169b643016386d8e43c1e8823f9e9e0a2e928',
  {ascendancy:'Witch1',gloves:[19,18],base:'Runeforged Secured Wraps',grants:null}],
 [martialDigest,{ascendancy:'Monk1',gloves:[11,10],base:'Fists of Stone',grants:null}],
 [deadeyeLatestDigest,{ascendancy:'Ranger1',gloves:null,helmet:'Ancestral Tiara',
  grants:[[11184,19,7,null],[26178,3,6,60735],[62152,3,1,60735]]}],
 [oracleFinalDigest,{ascendancy:'Druid1',gloves:[29,28],base:'Runeforged Sirenscale Gloves',helmet:'Ancestral Tiara',
  grants:[[11184,20,5,null],[26178,9,10,55190],[62152,9,12,55190]]}],
 [infernalistFinalDigest,{ascendancy:'Witch1',gloves:null,helmet:'Runemastered Armoured Cap',
  grants:[[11184,19,1,null],[26178,6,9,32763],[62152,6,4,32763]]}],
]);
const socketProof=profile=>[profile.grants,profile.gloves];
const unsupported=component=>{throw Object.assign(Error('POB2_NATIVE_STRUCTURE_UNSUPPORTED'),{component:component??'DECLARATION'});};
const mismatch=component=>{throw Object.assign(Error('POB2_IMPORT_STRUCTURE_MISMATCH'),{component:component??'RECORD'});};
const int=(s,min,max)=>{
 if(typeof s!=='string'||!/^(?:0|[1-9]\d*)$/.test(s)||!Number.isSafeInteger(Number(s))||
  Number(s)<min||Number(s)>max)unsupported();
 return Number(s);
};
const id=s=>int(s,1,2147483647);
const flag=(s,defaultValue)=>{
 if(s===undefined&&defaultValue!==undefined)return defaultValue;
 if(s!=='true'&&s!=='false')unsupported();
 return s==='true';
};
// CreateItemSet leaves useSecondWeaponSet unset; Save stringifies it.
// ItemsTab:Load treats only "true" as the second set. Accept only the
// native serialized nil/false/true spellings, not arbitrary strings.
// Later serializers use integer weaponSet and third-set declarations.
// The pinned observer cannot verify those semantics, including hybrids
// that also retain the legacy boolean selector.
const weaponSetId=a=>{
 if(a.weaponSet!==undefined)unsupported();
 const s=a.useSecondWeaponSet;
 return s==='nil'?1:flag(s)?2:1;
};
const token=s=>{
 if(typeof s!=='string'||!/^[A-Za-z0-9_./:-]{1,120}$/.test(s))unsupported();
 return s;
};
const optionalToken=s=>s===undefined?null:token(s);
const sorted=x=>[...x].sort((a,b)=>a-b);
function ids(s){
 if(typeof s!=='string')unsupported();
 if(s==='')return [];
 const parts=s.split(',');
 if(parts.length>4096)unsupported();
 const values=parts.map(id);
 if(new Set(values).size!==values.length)unsupported();
 return sorted(values);
}
function masteryPairs(s){
 if(s===undefined||s==='')return [];
 const matches=[...s.matchAll(/\{([1-9]\d*),([1-9]\d*)\}/g)];
 if(matches.length>128||matches.map(m=>m[0]).join(',')!==s)unsupported();
 const pairs=matches.map(m=>[id(m[1]),id(m[2])]).sort((a,b)=>a[0]-b[0]);
 if(new Set(pairs.map(p=>p[0])).size!==pairs.length)unsupported();
 return pairs;
}
export function decodeNativeDeclarations(input,format){
 let spec=null,skillSet=null,itemSet=null,mainGroup=null,skillSetId=null,itemSetId=null,weaponSet=null;
 let group=null,seenItems=false,gloveJewel=null;
 const inventory=new Set(),specs=[],skillSets=new Map(),itemSets=new Map();
 const MAX_SETS=30;
 let totalNodes=0,totalGroups=0,totalGems=0,totalSlots=0,totalJewels=0;
 function visit(stack,name,a){
  const path=stack.join('/');
  if(path==='PathOfBuilding2'){
   if(name==='Build'){
    if(a.mainSkillIndex!==undefined)unsupported(); // modern native spelling only
    mainGroup=int(a.mainSocketGroup,1,128);
   }else if(name==='Skills'){
    skillSetId=id(a.activeSkillSet);
   }else if(name==='Items'){
    if(seenItems)unsupported();seenItems=true;
    itemSetId=id(a.activeItemSet);
    weaponSet=weaponSetId(a);
   }
  }else if(path==='PathOfBuilding2/Tree'&&name==='Spec'){
   if(specs.length>=MAX_SETS)unsupported();
   // A new spec can have no initialized secondary class. Native Save
   // writes tostring(nil); the actual engine readback also checks none.
   if(typeof a.ascendancyInternalId!=='string'||a.ascendancyInternalId==='NONE'||
    (a.ascendancyInternalId!==''&&!/^[A-Za-z][A-Za-z0-9_]{0,79}$/.test(a.ascendancyInternalId))||
    !['0','nil'].includes(a.secondaryAscendClassId))unsupported();
   // Only the engine's actual class-local identity can establish membership.
   // Legacy numeric fallback is never authority for a mismatching modern ID.
   spec={primaryAscendancy:a.ascendancyInternalId||'NONE',nodes:ids(a.nodes),masteries:masteryPairs(a.masteryEffects),
    modes:new Map(),modeSections:new Set(),attributeChoices:new Map(),seenAttributeOverride:false,
    sockets:new Map(),socketItems:new Set(),seenSockets:false};
   totalNodes+=spec.nodes.length;
   if(totalNodes>16384)unsupported();
   specs.push(spec);
  }else if(path==='PathOfBuilding2/Tree/Spec'&&(name==='WeaponSet1'||name==='WeaponSet2')){
   if(!spec||spec.modeSections.has(name))unsupported();spec.modeSections.add(name);
   for(const n of ids(a.nodes)){
    if(spec.modes.has(n))unsupported();spec.modes.set(n,name==='WeaponSet1'?1:2);
   }
  }else if(path==='PathOfBuilding2/Tree/Spec'&&name==='WeaponSet3'){
   unsupported();
  }else if(path==='PathOfBuilding2/Tree/Spec'&&name==='Sockets'){
   if(!spec||spec.seenSockets||Object.keys(a).length!==0)unsupported('TREE');
   spec.seenSockets=true;
  }else if(path==='PathOfBuilding2/Tree/Spec/Sockets'){
   if(!spec||!spec.seenSockets||name!=='Socket'||Object.keys(a).length!==2)unsupported('TREE');
   const n=id(a.nodeId),itemId=id(a.itemId);
   if(spec.sockets.has(n)||spec.socketItems.has(itemId)||spec.sockets.size>=64||++totalJewels>64)unsupported('TREE');
   spec.sockets.set(n,itemId);spec.socketItems.add(itemId);
  }else if(path.startsWith('PathOfBuilding2/Tree/Spec/Sockets/')){
   unsupported('TREE');
  }else if(path==='PathOfBuilding2/Tree/Spec/Overrides'){
   if(!spec||name!=='AttributeOverride'||spec.seenAttributeOverride)unsupported();
   spec.seenAttributeOverride=true;
   for(const [key,choice] of [['strNodes','Strength'],['dexNodes','Dexterity'],['intNodes','Intelligence']]){
    for(const n of ids(a[key])){
     if(spec.attributeChoices.has(n)||spec.attributeChoices.size>=4096)unsupported();
     spec.attributeChoices.set(n,choice);
    }
   }
  }else if(path==='PathOfBuilding2/Skills'){
   if(name==='Skill')unsupported(); // old format
   if(name==='SkillSet'){
    const n=id(a.id);
    if(skillSets.size>=MAX_SETS||skillSets.has(n))unsupported();
    skillSet={id:n,groups:[]};skillSets.set(n,skillSet);group=null;
   }
  }else if(path==='PathOfBuilding2/Skills/SkillSet'&&name==='Skill'){
   if(!skillSet||skillSet.groups.length>=128||++totalGroups>512||a.active!==undefined||a.set3!==undefined)unsupported();
   const slot=a.slot??null;
   if(slot!==null&&!slots.has(slot))unsupported();
   group={enabled:flag(a.enabled),selector:a.mainActiveSkill===undefined||a.mainActiveSkill==='nil'?1:int(a.mainActiveSkill,1,1024),
    slot,provided:a.source!==undefined,gems:[]};skillSet.groups.push(group);
  }else if(path==='PathOfBuilding2/Skills/SkillSet/Skill'&&name==='Gem'){
   if(!group||group.gems.length>=32||++totalGems>4096)unsupported();
   const gameId=optionalToken(a.gemId),variantId=optionalToken(a.variantId);
   if((gameId===null)!==(variantId===null))unsupported();
   if(gameId===null&&!group.provided)unsupported(); // no name-only fallback
   group.gems.push({effectId:token(a.skillId),gameId,variantId,level:int(a.level,1,100),
    quality:int(a.quality,0,100),enabled:flag(a.enabled,true)});
  }else if(path==='PathOfBuilding2/Items'){
   if(name==='Item'){
    const n=id(a.id);if(inventory.size>=4096||inventory.has(n))unsupported();inventory.add(n);
   }else if(name==='Slot')unsupported();
   else if(name==='ItemSet'){
    const n=id(a.id);
    if(itemSets.size>=MAX_SETS||itemSets.has(n))unsupported();
    itemSet={id:n,weaponSet:weaponSetId(a),equipped:new Map(),seenSlots:new Set()};
    itemSets.set(n,itemSet);
   }
  }else if(path==='PathOfBuilding2/Items/ItemSet'&&name==='Slot'){
   const n=int(a.itemId,0,2147483647);
   if(!itemSet||typeof a.name!=='string'||itemSet.seenSlots.has(a.name)||itemSet.seenSlots.size>=4096||++totalSlots>16384)unsupported();
   if(a.name==='Weapon 1 Set 3'||a.name==='Weapon 2 Set 3')unsupported();
   itemSet.seenSlots.add(a.name);
   if(n!==0){
    if(a.name===gloveSocket){
     if(gloveJewel)unsupported();
     gloveJewel={set:itemSet.id,itemId:n};
    }else{
     if(!slots.has(a.name))unsupported();
     itemSet.equipped.set(a.name,n);
    }
   }
  }
 }
 const decoded=decodePob2Import(input,format,(stack,name,a)=>{
  try{visit(stack,name,a);}
  catch(e){
   if(e?.message==='POB2_NATIVE_STRUCTURE_UNSUPPORTED'){
    const section=stack.length===1?name:stack[1];
    e.component=section==='Tree'?'TREE':section==='Skills'?'GEM':section==='Items'?'ITEM':'SELECTION';
   }
   throw e;
  }
 });
 // Native tree selection is an ordinal; skill/item selections are IDs.
 // Parse and bound all declarations, but claim semantic parity only for the
 // active spec, active skill/item sets and the exact loaded set catalog.
 spec=specs[decoded.expected.activeSpec-1];
 itemSet=itemSets.get(itemSetId);skillSet=skillSets.get(skillSetId);
 if(!spec)unsupported('TREE');
 if(!seenItems||!itemSet||itemSet.weaponSet!==weaponSet)unsupported('ITEM');
 const sockets=socketProfiles.get(createHash('sha256').update(decoded.xml,'utf8').digest('hex'));
 if(Boolean(gloveJewel)!==Boolean(sockets?.gloves)||sockets&&spec.primaryAscendancy!==sockets.ascendancy)unsupported('ITEM');
 if(gloveJewel&&(gloveJewel.set!==itemSet.id||gloveJewel.itemId!==sockets.gloves[1]||
  itemSet.equipped.get('Gloves')!==sockets.gloves[0]||!inventory.has(gloveJewel.itemId)))unsupported('ITEM');
 const granted=sockets?.grants??[];
 for(const [node,source,jewel,sourceNode] of granted){
  if((sourceNode===null?itemSet.equipped.get('Helmet'):spec.sockets.get(sourceNode))!==source||
   spec.nodes.includes(node)||spec.sockets.get(node)!==jewel)unsupported('TREE');
 }
 const groups=skillSet?.groups;
 if(!groups||!mainGroup||!groups[mainGroup-1]?.gems.length)unsupported('GEM');
 for(const s of specs){
  const allocated=new Set(s.nodes);
  if([...s.modes.keys()].some(n=>!allocated.has(n))||
   s.masteries.some(([n])=>!allocated.has(n))||[...s.attributeChoices.keys()].some(n=>!allocated.has(n))||
   [...s.sockets.keys()].some(n=>(!allocated.has(n)&&!(s===spec&&granted.some(([node])=>n===node)))||
    (s.modes.get(n)??0)!==0))unsupported('TREE');
  if([...s.sockets.values()].some(n=>!inventory.has(n)))unsupported('ITEM');
 }
 for(const s of itemSets.values())if([...s.equipped.values()].some(n=>!inventory.has(n)))unsupported('ITEM');
 // First jewel profile is single-spec/single-set, read-only. The XML
 // mapping alone is not proof of a real, allocated or effective socket.
 if(totalJewels&&(specs.length!==1||skillSets.size!==1||itemSets.size!==1||
  [...itemSet.equipped.values()].some(n=>spec.socketItems.has(n))))unsupported('ITEM');
 const treeJewels=[...spec.sockets].sort((a,b)=>a[0]-b[0]);
 const setCatalog={specCount:specs.length,skillSetIds:[...skillSets.keys()],itemSetIds:[...itemSets.keys()]};
 return {...decoded,declarations:{mainGroup,skillSet:skillSetId,itemSet:itemSetId,weaponSet,setCatalog,
  primaryAscendancy:spec.primaryAscendancy,nodes:spec.nodes.map(n=>[n,spec.modes.get(n)??0]),masteries:spec.masteries,groups,
  attributeChoices:[...spec.attributeChoices].sort((a,b)=>a[0]-b[0]),
  inventory:sorted(inventory),equipped:Object.fromEntries([...itemSet.equipped].sort((a,b)=>a[0].localeCompare(b[0]))),
  ...(treeJewels.length?{treeJewels}:{}),...(sockets?{extraSockets:structuredClone(socketProof(sockets))}:{})}};
}
// Internal additional native proof; no raw item text or affix names.
// Preserve older wire shapes; admit one fixed unique and one radius profile.
function checkedJewelRows(rows){
 if(!Array.isArray(rows)||rows.length>64)mismatch('TREE');
 let previous=0,hearts=0,radii=0;const items=new Set();
 for(const row of rows){
  if(!Array.isArray(row)||!Number.isSafeInteger(row[0])||row[0]<=previous||row[0]>2147483647||
   !Number.isSafeInteger(row[1])||row[1]<1||row[1]>2147483647||items.has(row[1]))mismatch('TREE');
  const ordinary=row.length===4&&['Ruby','Emerald','Sapphire'].includes(row[2])&&['MAGIC','RARE'].includes(row[3]);
  const heart=row.length===5&&row[2]==='Diamond'&&row[3]==='UNIQUE'&&row[4]==='HEART_OF_THE_WELL';
  const scopedMinion=row.length===5&&row[2]==='Sapphire'&&row[3]==='RARE'&&row[4]==='SCOPED_SAPPHIRE_MINION_MODIFIERS';
  const unresolvedPrefix=row.length===5&&row[2]==='Sapphire'&&row[3]==='RARE'&&row[4]==='PREFIX_EFFECT_UNMODELED';
  const radius=row.length===7&&row[2]==='Time-Lost Emerald'&&row[3]==='RARE'&&row[4]==='TIME_LOST_EMERALD_VERY_LARGE';
  const darkness=row.length===6&&row[2]==='Time-Lost Diamond'&&row[3]==='UNIQUE'&&row[4]==='AGAINST_THE_DARKNESS_SMALL';
  const finalDarkness=row.length===6&&row[2]==='Time-Lost Diamond'&&row[3]==='UNIQUE'&&row[4]==='AGAINST_THE_DARKNESS_DEADEYE';
  const voices=row.length===5&&row[2]==='Sapphire'&&row[3]==='UNIQUE'&&row[4]==='CORRUPTED_VOICES_TWO_SOCKETS';
  const corruptedSapphire=row.length===5&&row[2]==='Sapphire'&&row[3]==='RARE'&&row[4]==='CORRUPTED_SAPPHIRE_CRITICAL_AILMENTS';
  const sapphire=row.length===6&&row[2]==='Time-Lost Sapphire'&&row[3]==='RARE'&&row[4]==='TIME_LOST_SAPPHIRE_MARTIAL';
  const varashtaSapphire=row.length===6&&row[2]==='Time-Lost Sapphire'&&row[3]==='RARE'&&row[4]==='TIME_LOST_SAPPHIRE_VARASHTA';
  const fromNothing=row.length===6&&row[2]==='Diamond'&&row[3]==='UNIQUE'&&row[4]==='FROM_NOTHING_VARASHTA';
  const oracleFinal=row.length===5&&['Sapphire','Diamond'].includes(row[2])&&['RARE','UNIQUE'].includes(row[3])&&row[4]==='ORACLE_FINAL_JEWEL';
  const oracleRadius=row.length===6&&row[2]==='Time-Lost Sapphire'&&row[3]==='RARE'&&row[4]==='ORACLE_ADORNED_RADIUS';
  const infernalistFinal=row.length===5&&['Sapphire','Diamond'].includes(row[2])&&['RARE','UNIQUE'].includes(row[3])&&
   row[4]==='INFERNALIST_FINAL_JEWEL';
  const infernalistRadius=row.length===6&&((row[2]==='Time-Lost Sapphire'&&row[3]==='RARE'&&row[4]==='TIME_LOST_SAPPHIRE_INFERNALIST')||
   (row[2]==='Diamond'&&row[3]==='UNIQUE'&&['FROM_NOTHING_INFERNALIST','CONTROLLED_METAMORPHOSIS_INFERNALIST'].includes(row[4])));
  if((!ordinary&&!heart&&!radius&&!scopedMinion&&!unresolvedPrefix&&!darkness&&!finalDarkness&&!voices&&
   !corruptedSapphire&&!sapphire&&!varashtaSapphire&&!fromNothing&&!oracleFinal&&!oracleRadius&&!infernalistFinal&&!infernalistRadius)||
    (heart&&++hearts>1)||((radius||darkness||finalDarkness||sapphire)&&++radii>1))mismatch('TREE');
  if(darkness||finalDarkness||sapphire||varashtaSapphire||fromNothing||oracleRadius||infernalistRadius){
   const affected=row[5];
   if(!Array.isArray(affected)||affected.length<2||affected.length>128||
    affected.some((r,j)=>!Array.isArray(r)||r.length!==3||!Number.isSafeInteger(r[0])||
      r[0]<1||r[0]>2147483647||r[0]===row[0]||(j>0&&r[0]<=affected[j-1][0])||
      ![0,1,2].includes(r[1])||!['Normal','Notable'].includes(r[2]))||
    ((darkness||sapphire)&&!affected.some(r=>r[2]==='Normal'))||!affected.some(r=>r[2]==='Notable'))mismatch('TREE');
  }
  if(radius){
   const ids=row[5],rolls=row[6],ranges=[[3,7],[2,3],[5,10],[5,10]];
   if(!Array.isArray(ids)||ids.length<1||ids.length>128||
    ids.some((n,j)=>!Number.isSafeInteger(n)||n<1||n>2147483647||n===row[0]||(j>0&&n<=ids[j-1]))||
    !Array.isArray(rolls)||rolls.length!==4||
    rolls.some((n,j)=>!Number.isSafeInteger(n)||n<ranges[j][0]||n>ranges[j][1]))mismatch('TREE');
  }
  previous=row[0];items.add(row[1]);
 }
 return rows;
}
// Auxiliary native identities only, not user-supplied labels or raw item text.
export function readNativeIdentityRecord(stdout,kind='actual'){
 if(typeof stdout!=='string'||Buffer.byteLength(stdout)>1024*1024)throw Error('SMOKE_OUTPUT_LIMIT');
 const prefix=kind==='actual'?'POB2_DECLARATIONS_V1':kind==='expected'?'POB2_DECLARATIONS_BEFORE_V1':null;
 if(!prefix)mismatch();
 const marker=prefix+'\t';
 const rows=stdout.split(/\r?\n/).filter(x=>x.startsWith(prefix));
 if(rows.length!==1||!rows[0].startsWith(marker)||Buffer.byteLength(rows[0])>256*1024)mismatch();
 let wire;
 try{wire=JSON.parse(rows[0].slice(marker.length));}catch{mismatch();}
 if(!Array.isArray(wire)||![4,5,6,7].includes(wire.length)||!Array.isArray(wire[0])||wire[0].length>4096||
  !Array.isArray(wire[1])||wire[1].length>128)mismatch();
 const nativeId=x=>x===null||(typeof x==='string'&&/^[A-Za-z0-9_./:-]{1,120}$/.test(x));
 let previous=0;
 for(const n of wire[0]){
  if(!Number.isInteger(n)||n<=previous||n>2147483647)mismatch();previous=n;
 }
 for(const g of wire[1]){
  if(!Array.isArray(g)||g.length!==2||typeof g[0]!=='boolean'||!Array.isArray(g[1])||g[1].length>32)mismatch();
  for(const pair of g[1])if(!Array.isArray(pair)||pair.length!==2||!pair.every(nativeId))mismatch();
 }
 const catalog=wire[2];
 const validList=values=>Array.isArray(values)&&values.length>=1&&values.length<=30&&
  values.every(n=>Number.isSafeInteger(n)&&n>=1&&n<=2147483647)&&new Set(values).size===values.length;
 if(!Array.isArray(catalog)||catalog.length!==3||!Number.isInteger(catalog[0])||
  catalog[0]<1||catalog[0]>30||!validList(catalog[1])||!validList(catalog[2]))mismatch('SELECTION');
 const attributes=wire[3];
 if(!Array.isArray(attributes)||attributes.length>4096)mismatch('TREE');
 previous=0;
 for(const row of attributes){
  if(!Array.isArray(row)||row.length!==2||!Number.isInteger(row[0])||row[0]<=previous||row[0]>2147483647||
   !['Strength','Dexterity','Intelligence'].includes(row[1]))mismatch('TREE');
  previous=row[0];
 }
 const treeJewels=wire.length>=5?checkedJewelRows(wire[4]):[];
 if(wire.length>=5&&!treeJewels.length)mismatch('TREE');
 const extraSockets=wire[5];
 if(wire.length===6&&![...socketProfiles.values()].some(profile=>isDeepStrictEqual(extraSockets,socketProof(profile))))mismatch('ITEM');
 const minion=wire[6];
 if(wire.length===7&&(extraSockets!==null||!Array.isArray(minion)||minion.length!==5||
  minion.some(n=>typeof n!=='number'||!Number.isFinite(n)||n<0)))mismatch('RECORD');
 return {inventory:wire[0],groups:wire[1],setCatalog:{specCount:catalog[0],skillSetIds:catalog[1],itemSetIds:catalog[2]},attributeChoices:attributes,
  ...(treeJewels.length?{treeJewels}:{}),...(extraSockets?{extraSockets}:{}),...(minion?{minion}:{})};
}
export function verifyNativeMinion(observation,metrics,sourceSha256){
 if(sourceSha256!==varashtaDigest){
  if(metrics!==undefined)mismatch('RECORD');
  return;
 }
 const fields=['life','averageDamage','totalDPS','speed','critChance'];
 const values=Array.isArray(metrics)?metrics:
  metrics&&typeof metrics==='object'&&Object.keys(metrics).length===fields.length&&fields.every(k=>Object.hasOwn(metrics,k))?
   fields.map(k=>metrics[k]):null;
 if(observation?.context?.skill?.value!=='Navira, the Last Mirage'||values?.length!==fields.length||
  values.some(n=>typeof n!=='number'||!Number.isFinite(n)||n<0)||!(values[0]>0))mismatch('RECORD');
 return Object.fromEntries(fields.map((key,index)=>[key,values[index]]));
}
const deadeyeWeekOneDigest='9116a7fbfff5264e680ef723c6782b4fbea554cce017a3ca0f152cd7f863d706';
const deadeyeWeekOneRadius=[
 [2936,0,'Normal'],[13407,0,'Notable'],[21945,0,'Normal'],[26572,0,'Normal'],[38342,0,'Notable'],
 [38493,0,'Normal'],[38537,0,'Notable'],[39369,0,'Notable'],[47514,0,'Notable'],[52800,1,'Normal'],
 [54983,0,'Normal'],[55621,0,'Normal'],[61718,0,'Normal'],
];
const deadeyeLatestRadius=[13407,38342,38537,39369,47514].map(id=>[id,0,'Notable']);
const varashtaSockets=[
 [7960,2,'TIME_LOST_SAPPHIRE_VARASHTA',[8957,14265,27626,31925,33852,38535,62210]],
 [21984,1,'FROM_NOTHING_VARASHTA',[4931,7777,14265,18959,20032,27626,31925,33852,38535]],
 [61419,3,'TIME_LOST_SAPPHIRE_VARASHTA',[14258,29800,50715,61354]],
];
const oracleRadiusNodes=new Map([
 [21984,[[1506,0,'Notable'],[2335,0,'Notable'],[8831,0,'Notable'],[11838,0,'Notable'],[16466,0,'Notable'],
  [24721,0,'Notable'],[26135,0,'Normal'],[35564,0,'Notable'],[41394,0,'Notable'],[43633,0,'Notable'],
  [45319,0,'Normal'],[50498,0,'Notable'],[55041,0,'Normal'],[63400,0,'Notable']]],
 [61834,[5009,17254,20677,24062,25971,26107,28441,32721,42760,43944,49984,51871,56453,60138,61601]
  .map(id=>[id,0,'Notable'])],
]);
const infernalistRadiusNodes=[
 [21984,8,'TIME_LOST_SAPPHIRE_INFERNALIST',
  [1506,2335,4810,7782,8831,11838,16466,24721,26563,35564,40399,41394,43633,50498,51934,63400].map(id=>[id,0,'Notable'])],
 [55190,7,'FROM_NOTHING_INFERNALIST',[1506,8831,11838,16466,24721,41394,43633,50498,63400].map(id=>[id,0,'Notable'])],
 [61419,5,'CONTROLLED_METAMORPHOSIS_INFERNALIST',[[8483,1],[19125,1],[40345,2],[48699,0],[59387,0]]
  .map(([id,mode])=>[id,mode,'Notable'])],
];
const martialRadius=[
 [3640,1,'Normal'],[7847,0,'Notable'],[13407,0,'Notable'],[17101,1,'Normal'],[17724,1,'Normal'],
 [19027,0,'Normal'],[21156,0,'Normal'],[21945,0,'Normal'],[23040,0,'Normal'],[25362,1,'Notable'],
 [26572,0,'Normal'],[34623,0,'Normal'],[38342,0,'Notable'],[38493,0,'Normal'],[38537,0,'Notable'],
 [39369,0,'Notable'],[47514,0,'Notable'],[54983,0,'Normal'],[55621,0,'Normal'],[61718,0,'Normal'],
];
export function verifyExtraSockets(expected,structure,proof,sourceSha256){
 const profile=socketProfiles.get(sourceSha256);
 if(!profile){
  if(proof!==undefined||expected.extraSockets!==undefined)mismatch('ITEM');
  return 0;
 }
 const equipped=(slot,itemId,base)=>structure.equipped.some(row=>row.slot===slot&&row.itemId===itemId&&row.base===base);
 if(!isDeepStrictEqual(proof,socketProof(profile))||!isDeepStrictEqual(expected.extraSockets,socketProof(profile)))mismatch('ITEM');
 if(profile.gloves&&(!equipped('Gloves',profile.gloves[0],profile.base)||!expected.inventory.includes(profile.gloves[1])))mismatch('ITEM');
 for(const [nodeId,sourceId,treeJewelId,sourceNode] of profile.grants??[]){
  if(!(sourceNode===null?equipped('Helmet',sourceId,profile.helmet):expected.treeJewels?.some(([n,i])=>n===sourceNode&&i===sourceId))||
   !expected.treeJewels?.some(([n,i])=>n===nodeId&&i===treeJewelId)||
   !structure.tree.allocatedNodes.some(n=>n.nodeId===nodeId&&n.type==='Socket'&&n.mode===0&&n.free&&n.granted))mismatch('TREE');
 }
 return profile.gloves?1:0;
}
export function verifyNativeTreeJewels(expected,structure,rows,sourceSha256){
 const treeJewels=checkedJewelRows(rows??[]);
 const declaredJewels=expected.treeJewels??[];
 const granted=socketProfiles.get(sourceSha256)?.grants??[];
 if(!isDeepStrictEqual(treeJewels.map(r=>r.slice(0,2)),declaredJewels)||
  treeJewels.some(([n,i])=>!expected.inventory.includes(i)||!structure.tree.allocatedNodes.some(x=>x.nodeId===n&&x.type==='Socket'&&x.mode===0&&
   (granted.some(([node,,item])=>n===node&&i===item)?
    x.free&&x.granted:!x.free&&!x.granted))))mismatch('TREE');
 if(sourceSha256===deadeyeWeekOneDigest&&!treeJewels.some(row=>row[0]===32763&&row[1]===1&&
  row[4]==='AGAINST_THE_DARKNESS_SMALL'&&isDeepStrictEqual(row[5],deadeyeWeekOneRadius)))mismatch('TREE');
 if(sourceSha256===martialDigest&&!treeJewels.some(row=>row[4]==='TIME_LOST_SAPPHIRE_MARTIAL'))mismatch('TREE');
 const finalDarkness=treeJewels.filter(row=>row[4]==='AGAINST_THE_DARKNESS_DEADEYE');
 const voices=treeJewels.filter(row=>row[4]==='CORRUPTED_VOICES_TWO_SOCKETS');
 const corruptedSapphire=treeJewels.filter(row=>row[4]==='CORRUPTED_SAPPHIRE_CRITICAL_AILMENTS');
 const varashta=treeJewels.filter(row=>['TIME_LOST_SAPPHIRE_VARASHTA','FROM_NOTHING_VARASHTA'].includes(row[4]));
 if(sourceSha256===deadeyeLatestDigest){
  if(finalDarkness.length!==1||finalDarkness[0][0]!==32763||finalDarkness[0][1]!==5||
   !isDeepStrictEqual(finalDarkness[0][5],deadeyeLatestRadius)||voices.length!==1||voices[0][0]!==60735||
   voices[0][1]!==3||expected.weaponSet!==1||corruptedSapphire.length!==1||corruptedSapphire[0][0]!==62152||
   corruptedSapphire[0][1]!==1)mismatch('TREE');
 }else if(finalDarkness.length||voices.length||corruptedSapphire.length)mismatch('TREE');
 if(sourceSha256===varashtaDigest){
  if(treeJewels.length!==3||expected.primaryAscendancy!=='Sorceress3'||expected.weaponSet!==1||
   !isDeepStrictEqual(varashta.map(row=>[row[0],row[1],row[4],row[5]]),varashtaSockets.map(([node,item,kind,ids])=>
    [node,item,kind,ids.map(n=>[n,0,'Notable'])]))||
   varashta.some(row=>row[5].some(([id,mode,type])=>!structure.tree.allocatedNodes.some(node=>
    node.nodeId===id&&node.mode===mode&&node.type===type&&!node.free&&!node.granted))))mismatch('TREE');
 }else if(varashta.length)mismatch('TREE');
 const oracleFinal=treeJewels.filter(row=>row[4]==='ORACLE_FINAL_JEWEL'||row[4]==='ORACLE_ADORNED_RADIUS');
 if(sourceSha256===oracleFinalDigest){
  const radii=oracleFinal.filter(row=>row[4]==='ORACLE_ADORNED_RADIUS');
  if(oracleFinal.length!==12||radii.length!==2||expected.primaryAscendancy!=='Druid1'||expected.weaponSet!==1||
   radii.some(row=>!isDeepStrictEqual(row[5],oracleRadiusNodes.get(row[0]))||row[5].some(([id,mode,type])=>
    !structure.tree.allocatedNodes.some(node=>node.nodeId===id&&node.mode===mode&&node.type===type))))mismatch('TREE');
 }else if(oracleFinal.length)mismatch('TREE');
 const infernalistFinal=treeJewels.filter(row=>['INFERNALIST_FINAL_JEWEL','TIME_LOST_SAPPHIRE_INFERNALIST',
  'FROM_NOTHING_INFERNALIST','CONTROLLED_METAMORPHOSIS_INFERNALIST'].includes(row[4]));
 if(sourceSha256===infernalistFinalDigest){
  const radii=infernalistFinal.filter(row=>row.length===6);
  if(infernalistFinal.length!==10||expected.primaryAscendancy!=='Witch1'||expected.weaponSet!==1||
   !isDeepStrictEqual(radii.map(row=>[row[0],row[1],row[4],row[5]]),infernalistRadiusNodes)||
   radii.some(row=>row[5].some(([id,mode,type])=>!structure.tree.allocatedNodes.some(node=>
    node.nodeId===id&&node.mode===mode&&node.type===type&&!node.free&&!node.granted))))mismatch('TREE');
 }else if(infernalistFinal.length)mismatch('TREE');
 const unmodeled=treeJewels.filter(row=>row[4]==='PREFIX_EFFECT_UNMODELED');
 if(sourceSha256===martialDigest){
  if(unmodeled.length!==1||unmodeled[0][0]!==61419||unmodeled[0][1]!==1)mismatch('TREE');
 }else if(unmodeled.length)mismatch('TREE');
 const fixedGemling=sourceSha256===GEMLING.xmlSha256;
 for(const row of treeJewels){
  if(row[4]==='TIME_LOST_SAPPHIRE_MARTIAL'&&(sourceSha256!==martialDigest||row[0]!==32763||row[1]!==3||
    expected.primaryAscendancy!=='Monk1'||expected.weaponSet!==1||!isDeepStrictEqual(row[5],martialRadius)||
    row[5].some(([id,mode,type])=>!structure.tree.allocatedNodes.some(node=>node.nodeId===id&&node.mode===mode&&
     node.type===type&&!node.free&&!node.granted))))mismatch('TREE');
  if(['AGAINST_THE_DARKNESS_SMALL','AGAINST_THE_DARKNESS_DEADEYE'].includes(row[4])&&(row[0]!==32763||expected.primaryAscendancy!=='Ranger1'||
    row[5].some(([id,mode,type])=>!structure.tree.allocatedNodes.some(node=>node.nodeId===id&&node.mode===mode&&
      node.type===type&&!node.free&&!node.granted))))mismatch('TREE');
  if(row[4]!=='TIME_LOST_EMERALD_VERY_LARGE')continue;
  const fixedModes=fixedGemling?GEMLING_RADIUS_MODES:null;
  if(fixedModes&&(row[0]!==32763||row[1]!==3||expected.primaryAscendancy!=='Mercenary3'||
   expected.weaponSet!==2||!isDeepStrictEqual(row[5],fixedModes.map(([id])=>id))||
   fixedModes.some(pair=>!expected.nodes.some(n=>isDeepStrictEqual(n,pair)))))mismatch('TREE');
  if(row[5].some(n=>!structure.tree.allocatedNodes.some(x=>x.nodeId===n&&x.type==='Notable'&&
   x.mode===(fixedModes?fixedModes.find(([id])=>id===n)?.[1]:0)&&!x.free&&!x.granted)))mismatch('TREE');
 }
 return treeJewels;
}
export function verifyNativeDeclarations(expected,observation,structure,native,sourceSha256){
 const treeJewels=verifyNativeTreeJewels(expected,structure,native.treeJewels,sourceSha256);
 const itemSocketCount=verifyExtraSockets(expected,structure,native.extraSockets,sourceSha256);
 verifyNativeMinion(observation,native.minion,sourceSha256);
 const c=observation?.context;
 const value=k=>c?.[k]?.status==='OBSERVED'?c[k].value:null;
 if(value('mainGroup')!==expected.mainGroup||value('itemSet')!==expected.itemSet||
  value('weaponSet')!==expected.weaponSet||structure.activeSkillSet!==expected.skillSet||
  structure.omittedOccupiedSlots!==treeJewels.length+itemSocketCount||!isDeepStrictEqual(native.setCatalog,expected.setCatalog))mismatch('SELECTION');
 // Native Save omits separately proven sockets granted by equipped items.
 const granted=new Set((expected.extraSockets?.[0]??[]).map(([node])=>node));
 const paidNodes=structure.tree.allocatedNodes.filter(n=>!granted.has(n.nodeId));
 if(value('primaryAscendancy')!==expected.primaryAscendancy||!isDeepStrictEqual(native.attributeChoices,expected.attributeChoices)||
  paidNodes.some(n=>n.free||n.granted)||
  !isDeepStrictEqual(paidNodes.map(n=>[n.nodeId,n.mode]),expected.nodes)||
  !isDeepStrictEqual(structure.tree.masterySelections.map(n=>[n.nodeId,n.effectId]),expected.masteries))mismatch('TREE');
 if(!isDeepStrictEqual(native.inventory,expected.inventory)||
  !isDeepStrictEqual(Object.fromEntries(structure.equipped.map(e=>[e.slot,e.itemId])),expected.equipped)||
  structure.equipped.some(e=>!e.base||!e.type))mismatch('ITEM');
 if(structure.skillGroups.length!==expected.groups.length||native.groups.length!==expected.groups.length)mismatch('GEM');
 for(let i=0;i<expected.groups.length;i++){
  const g=expected.groups[i],a=structure.skillGroups[i],n=native.groups[i];
  if(a.enabled!==g.enabled||a.mainActiveSkill!==g.selector||a.slot!==g.slot||
   a.slotKind!==(g.slot===null?'UNBOUND':'CORE')||n[0]!==g.provided||
   a.gems.length!==g.gems.length||n[1].length!==g.gems.length)mismatch('GEM');
  for(let j=0;j<g.gems.length;j++){
   const e=g.gems[j],gem=a.gems[j],ids=n[1][j];
   if(gem.effectId!==e.effectId||!gem.name||gem.level!==e.level||gem.quality!==e.quality||
    gem.enabled!==e.enabled||ids[0]!==e.gameId||ids[1]!==e.variantId)mismatch('GEM');
  }
 }
 return 'VERIFIED_NATIVE_ACTIVE_SUBSET';
}
