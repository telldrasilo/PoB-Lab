// SPDX-License-Identifier: GPL-3.0-only
// Project one explicitly linked Level N loadout into a disposable native import.
// Build.level is global in this PoB, so changing only activeSpec gives a false baseline.
import {createHash} from 'node:crypto';
import {deflateSync} from 'node:zlib';
import {KNIGHT,knightStages} from './knight-profile.mjs';
import {decodePob2ImportForIdentity} from './import-build.mjs';
import {decodeMigrationDeclarations} from './migration-1_0-profile.mjs';
import {createKnightImportAdapter} from './migration-1_0-gem.mjs';

function requireLink(ok){if(!ok)throw Error('POB2_MIGRATION_SELECTION');}
// Display names from the common pinned tree. Class-specific IDs never select an engine.
const ascendancies={Druid1:'Oracle',Druid2:'Shaman',Duelist1:'Master at Arms',Duelist2:'Knight',Huntress1:'Amazon',Huntress2:'Spirit Walker',Huntress3:'Ritualist',Mercenary1:'Tactician',Mercenary2:'Witchhunter',Mercenary3:'Gemling Legionnaire',Monk1:'Martial Artist',Monk2:'Invoker',Monk3:'Acolyte of Chayula',Ranger1:'Deadeye',Ranger3:'Pathfinder',Shadow1:'Assassin',Shadow2:'Infiltrator',Sorceress1:'Stormweaver',Sorceress2:'Chronomancer',Sorceress3:'Disciple of Varashta',Warrior1:'Titan',Warrior2:'Warbringer',Warrior3:'Smith of Kitava',Witch1:'Infernalist',Witch2:'Blood Mage',Witch3:'Lich',Witch3b:'Abyssal Lich'};
const sections={Tree:['Spec','activeSpec'],Items:['ItemSet','activeItemSet'],
 Skills:['SkillSet','activeSkillSet'],Config:['ConfigSet','activeConfigSet']};

export function projectKnightStage(input,format,level,primary=false){
 requireLink(primary?Number.isInteger(level)&&level>=1&&level<=100:knightStages.includes(level));
 const original=decodeMigrationDeclarations(input,format,true);
 const sets=new Map(), edits=[];
 let build,ascendancy;
 const title='Level '+level;
 function enter(stack,name,a,start,end){
  if(stack.length===1){
   if(name==='Build')build={start,end,a};
   if(Object.hasOwn(sections,name)){
    requireLink(!sets.has(name));
    sets.set(name,{start,end,a,rows:new Map(),ids:new Set()});
   }
  }
  if(stack.length===2&&sets.has(stack[1])&&name===sections[stack[1]][0]){
   const {rows,ids}=sets.get(stack[1]);
   if(name!=='Spec'){
    requireLink(/^[1-9]\d{0,9}$/.test(a.id)&&Number(a.id)<=2147483647&&!ids.has(a.id));
    ids.add(a.id);
   }
   requireLink(rows.size<(primary?30:9)&&!rows.has(a.title)&&(primary?/^Level (?:[1-9][0-9]?|100)$/.test(a.title):knightStages.some(n=>a.title==='Level '+n)));
   rows.set(a.title,{start,end,a});
  }
 }
 function leave(stack,name,end){
  if(stack.length!==2||!sets.has(stack[1])||name!==sections[stack[1]][0])return;
  const rows=sets.get(stack[1]).rows;
  const last=[...rows.values()].at(-1);
  last.close=end;
 }
 const {xml}=decodePob2ImportForIdentity(input,format,KNIGHT,enter,leave);
 requireLink(sets.size===4&&!original.expected.autoLevel&&(primary||original.expected.className==='Duelist'&&
  original.mainGroup===1&&original.treeSpecs.length===9));
 function editTag(node,attr,value){
  const tag=xml.slice(node.start,node.end);
  const token=new RegExp(' '+attr+'="[^"]*"');
  requireLink(token.test(tag)&&!tag.includes("'")&&!/[\r\n]/.test(tag));
  // Restrict rewriting to native composer output with no attribute-like
  // substrings in values. The decoded copy is independently validated below.
  return tag.replace(token,' '+attr+'="'+value+'"');
 }
 for(const [key,s] of sets){
  const field=sections[key][1];
  requireLink(s.rows.size===(primary?original.treeSpecs.length:9)&&s.rows.has(title)&&[...s.rows.keys()].every(key=>sets.get('Tree').rows.has(key)));
  if(key!=='Tree')requireLink(s.ids.has(s.a[field]));
  const chosen=s.rows.get(title);
  const active=key==='Tree'?'1':chosen.a.id;
  requireLink(/^[1-9]\d{0,9}$/.test(active));
  let tag=editTag(s,field,active);
  if(key==='Items')tag=tag.replace(/ weaponSet="[123]"/,' weaponSet="'+chosen.a.weaponSet+'"');
  edits.push([s.start,s.end,tag]);
  if(key==='Tree'){
   const id=chosen.a.ascendancyInternalId??'';
   requireLink(primary||chosen.a.classInternalId==='3'&&['','Duelist2'].includes(id));
   ascendancy=id?ascendancies[id]:'None';
   requireLink(!id||id.startsWith(original.expected.className)&&Object.hasOwn(ascendancies,id));
  }
  for(const row of s.rows.values()){
   requireLink(row.close>row.end); // Reject empty or unclosed sets.
   if(row!==chosen)edits.push([row.start,row.close,'']);
  }
 }
 const first=editTag(build,'level',level);
 requireLink(/ ascendClassName="[A-Za-z ]+"/.test(first));
 edits.push([build.start,build.end,first.replace(/ ascendClassName="[A-Za-z ]+"/,' ascendClassName="'+ascendancy+'"')]);
 let copy=xml;
 for(const [start,end,value] of edits.sort((a,b)=>b[0]-a[0]))copy=copy.slice(0,start)+value+copy.slice(end);
 const code=deflateSync(copy).toString('base64url');
 const chosen=decodeMigrationDeclarations(code,'code',primary);
 requireLink(chosen.expected.level===level&&chosen.expected.activeSpec===1&&chosen.expected.className===original.expected.className&&
  chosen.treeSpecs.length===1&&chosen.itemSets.length===1&&chosen.skillSets.length===1);
 return {code,level,originalSha256:createHash('sha256').update(xml).digest('hex')};
}

export function createKnightImporter(runFresh){
 const inspect=createKnightImportAdapter(runFresh);
 return async(input,format,stageLevel)=>{
  if(stageLevel===undefined)return inspect(input,format);
  const {code,level,originalSha256}=projectKnightStage(input,format,stageLevel);
  const result=await inspect(code,'code');
  return {...result,loadout:{level,originalSha256,levelSource:'LINKED_LEVEL_TITLE'}};
 };
}
