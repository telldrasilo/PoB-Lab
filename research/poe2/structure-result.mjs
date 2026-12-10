// SPDX-License-Identifier: GPL-3.0-only
// Fixed wire arrays avoid ambiguous object keys; convert to typed private result.
import {isDeepStrictEqual} from 'node:util';
const slots=['Weapon 1','Weapon 2','Weapon 1 Swap','Weapon 2 Swap','Helmet','Body Armour','Gloves','Boots','Amulet','Ring 1','Ring 2','Ring 3','Belt','Charm 1','Charm 2','Charm 3','Flask 1','Flask 2','Arm 1','Arm 2','Leg 1','Leg 2'];
const fail=()=>{throw Error('SMOKE_RECORD_INVALID');};
const exact=(v,n)=>Array.isArray(v)&&v.length===n;
const integer=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
const id=v=>integer(v,1,2147483647);
const number=v=>v===null||(typeof v==='number'&&Number.isFinite(v));
const flag=v=>v===null||typeof v==='boolean';
const text=v=>v===null||(typeof v==='string'&&v.length>0&&Buffer.byteLength(v)<=120&&!/[\x00-\x1f\x7f]/.test(v));
const bounded=(v,max)=>Array.isArray(v)&&v.length<=max;
function itemIdentity(row){
 if(!exact(row,9)||!id(row[0])||!text(row[1])||!text(row[2])||!text(row[3])||
  !row.slice(4).every(number))fail();
 return {itemId:row[0],base:row[1],type:row[2],rarity:row[3],quality:row[4],
  requirements:{level:row[5],str:row[6],dex:row[7],int:row[8]}};
}
export function readInventoryRecord(stdout,kind='actual'){
 if(typeof stdout!=='string'||Buffer.byteLength(stdout)>1024*1024)throw Error('SMOKE_OUTPUT_LIMIT');
 const marker=kind==='actual'?'POB2_INVENTORY_V1':kind==='expected'?'POB2_INVENTORY_BEFORE_V1':null;
 if(!marker)fail();
 const rows=stdout.split(/\r?\n/).filter(s=>s.startsWith(marker));
 if(rows.length!==1)throw Error('SMOKE_MARKER_COUNT');
 if(!rows[0].startsWith(marker+'\t')||Buffer.byteLength(rows[0])>256*1024+marker.length+1)fail();
 let wire;try{wire=JSON.parse(rows[0].slice(marker.length+1));}catch{fail();}
 if(!bounded(wire,4096))fail();
 let previous=0;
 return wire.map(row=>{
  const item=itemIdentity(row);
  if(item.itemId<=previous||!item.base||!item.type)fail();
  previous=item.itemId;return item;
 });
}
export function verifyInventory(inventory,expectedIds,structure,treeJewels=[]){
 if(!isDeepStrictEqual(inventory.map(x=>x.itemId),expectedIds))throw Error('R2_ITEM_READBACK');
 const byId=new Map(inventory.map(x=>[x.itemId,x]));
 for(const {slot,...item} of structure.equipped){
  if(!isDeepStrictEqual(byId.get(item.itemId),item))throw Error('R2_ITEM_READBACK');
 }
 for(const [,itemId,base,rarity] of treeJewels){
  const item=byId.get(itemId);
  if(!item||item.type!=='Jewel'||item.base!==base||item.rarity!==rarity||
   structure.equipped.some(e=>e.itemId===itemId))throw Error('R2_ITEM_READBACK');
 }
 return inventory;
}
export function readStructureRecord(stdout,kind='actual'){
 if(typeof stdout!=='string'||Buffer.byteLength(stdout)>1024*1024)throw Error('SMOKE_OUTPUT_LIMIT');
 const marker=kind==='actual'?'POB2_STRUCTURE_V1':kind==='expected'?'POB2_STRUCTURE_EXPECTED_V1':null;
 if(!marker)fail();
 const rows=stdout.split(/\r?\n/).filter(s=>s.startsWith(marker));
 if(rows.length!==1)throw Error('SMOKE_MARKER_COUNT');
 if(!rows[0].startsWith(marker+'\t')||Buffer.byteLength(rows[0])>256*1024+marker.length+1)fail();
 let wire;
 try{wire=JSON.parse(rows[0].slice(marker.length+1));}catch{fail();}
 return decodeStructureWire(wire);
}
function decodeStructureWire(wire){
 if(!exact(wire,8))fail();
 const [version,skillSet,counts,nodes,masteries,groups,equipment,omitted]=wire;
 if(version!==1||!id(skillSet)||!exact(counts,6)||!counts.every(v=>integer(v,0,4096))||
  !bounded(nodes,4096)||!bounded(masteries,128)||!bounded(groups,128)||!bounded(equipment,slots.length)||!integer(omitted,0,4096))fail();
 let previous=0,ws1=0,ws2=0;
 const allocatedNodes=nodes.map(row=>{
  if(!exact(row,5)||!id(row[0])||row[0]<=previous||!integer(row[1],0,2)||
   !text(row[2])||typeof row[3]!=='boolean'||typeof row[4]!=='boolean')fail();
  const [nodeId,mode,type,free,granted]=row;
  previous=nodeId;if(mode===1)ws1++;if(mode===2)ws2++;
  return {nodeId,mode,type,free,granted};
 });
 if(ws1!==counts[4]||ws2!==counts[5])fail();
 previous=0;
 const masterySelections=masteries.map(row=>{
  if(!exact(row,2)||!id(row[0])||row[0]<=previous||!id(row[1]))fail();
  previous=row[0];return {nodeId:row[0],effectId:row[1]};
 });
 const skillGroups=groups.map((row,i)=>{
  if(!exact(row,6)||row[0]!==i+1||!flag(row[1])||!number(row[2])||
   !['UNBOUND','CORE','OTHER'].includes(row[4])||
   (row[4]==='CORE'?!slots.includes(row[3]):row[3]!==null)||!bounded(row[5],32))fail();
  const gems=row[5].map((g,j)=>{
   if(!exact(g,8)||g[0]!==j+1||!text(g[1])||!text(g[2])||!number(g[3])||
    !number(g[4])||!flag(g[5])||!['GEM','ITEM','TREE','UNKNOWN'].includes(g[6])||!flag(g[7]))fail();
   return {index:g[0],name:g[1],effectId:g[2],level:g[3],quality:g[4],enabled:g[5],origin:g[6],support:g[7]};
  });
  return {index:row[0],enabled:row[1],mainActiveSkill:row[2],slot:row[3],slotKind:row[4],gems};
 });
 previous=-1;
 const equipped=equipment.map(row=>{
  if(!exact(row,10))fail();
  const index=slots.indexOf(row[0]);
  if(index<=previous)fail();
  previous=index;
  return {slot:row[0],...itemIdentity(row.slice(1))};
 });
 return {schemaVersion:1,activeSkillSet:skillSet,tree:{
  counts:{ordinary:counts[0],ascendancy:counts[1],secondaryAscendancy:counts[2],sockets:counts[3],weaponSet1:counts[4],weaponSet2:counts[5]},
  allocatedNodes,masterySelections},skillGroups,equipped,omittedOccupiedSlots:omitted,
  coverage:'ACTIVE_STRUCTURE_CORE_SLOTS_ONLY'};
}
// Reuse the exact native structural validator for the bounded MCP projection.
// Select only the known fields; never return arbitrary supervisor properties.
export function projectActiveStructure(s){
 if(s?.schemaVersion!==1||s.coverage!=='ACTIVE_STRUCTURE_CORE_SLOTS_ONLY'||
  !bounded(s.tree?.allocatedNodes,4096)||!bounded(s.tree?.masterySelections,128)||
  !bounded(s.skillGroups,128)||!bounded(s.equipped,slots.length))fail();
 const c=s.tree.counts;
 if(!c)fail();
 const wire=[1,s.activeSkillSet,[c.ordinary,c.ascendancy,c.secondaryAscendancy,c.sockets,c.weaponSet1,c.weaponSet2],
  s.tree.allocatedNodes.map(n=>[n.nodeId,n.mode,n.type,n.free,n.granted]),
  s.tree.masterySelections.map(n=>[n.nodeId,n.effectId]),
  s.skillGroups.map(g=>{
   if(!bounded(g.gems,32))fail();
   return [g.index,g.enabled,g.mainActiveSkill,g.slot,g.slotKind,g.gems.map(x=>[x.index,x.name,x.effectId,x.level,x.quality,x.enabled,x.origin,x.support])];
  }),
  s.equipped.map(e=>[e.slot,e.itemId,e.base,e.type,e.rarity,e.quality,e.requirements?.level,e.requirements?.str,e.requirements?.dex,e.requirements?.int]),
  s.omittedOccupiedSlots];
 const result=decodeStructureWire(wire);
 if(Buffer.byteLength(JSON.stringify(wire))>256*1024)fail();
 return result;
}
export function verifySyntheticStructure(expectedOutput,actualOutput){
 return verifySyntheticStructureValue(readStructureRecord(expectedOutput,'expected'),readStructureRecord(actualOutput));
}
export function verifySyntheticStructureValue(a,b){
 if(!isDeepStrictEqual(a,b))throw Error('SMOKE_REPEAT_MISMATCH');
 // Fixed R2 fixture: positive proof of actual node, gem and equipped item.
 if(b.tree.counts.ordinary!==1||!b.tree.allocatedNodes.some(n=>n.nodeId===4739&&n.mode===0)||
  !b.skillGroups.some(g=>g.gems.some(x=>x.name==='Spark'&&x.level===2&&x.enabled===true))||
  !b.equipped.some(e=>e.slot==='Amulet'&&e.base==='Bloodstone Amulet')||
  b.omittedOccupiedSlots!==0)throw Error('SMOKE_REPEAT_MISMATCH');
 return b;
}
