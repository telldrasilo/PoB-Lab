// SPDX-License-Identifier: GPL-3.0-only
// Structural receipts never assert legality, native readback, or numerical coverage.
import {createHash} from 'node:crypto';
import {decodePob2ImportForIdentity} from './import-build.mjs';
import {PRIMARY} from './primary-profile.mjs';

const prefix='POB2_MIGRATION_';
const reasons=new Set([
 'CONFIG_SET','GEM_IDENTITY','GEM_REQUIREMENTS','LOSSY_IMPORT','MAIN_SKILL_UNSUPPORTED',
 'META_TRIGGER_UNSUPPORTED','MINION_UNSUPPORTED','REMOVED_GROUP_UNSUPPORTED',
 'SELECTED_GROUP','THIRD_SET_UNSUPPORTED','UNPARSED_ITEM_MOD','WEAPON_READBACK'
]);
const digest=xml=>createHash('sha256').update(xml,'utf8').digest('hex');
const position=a=>/^[1-9][0-9]{0,9}$/.test(a??'')&&Number(a)<=2147483647?Number(a):null;
const text=(s,n=100)=>typeof s==='string'?s.replace(/[\r\n\t]/g,' ').slice(0,n):null;
const failed=()=>{throw Error('POB2_MIGRATION_SELECTION');};

export function readPublicImport(input,format) {
 const trees=[],skillSets=[],itemSets=[],items=[];
 let spec,ss,is,sg,group,selected,activeSkills,activeItems,weaponSet,mainGroup,buildTag,itemsTag;
 const itemTags=new Map();
 let groups=0,gems=0,slots=0,nodes=0;
 function bounded(ok){if(!ok)throw Error('INVALID_POB2_IMPORT');}
 const {xml,expected}=decodePob2ImportForIdentity(input,format,PRIMARY,(stack,name,a,start,end)=>{
  const path=stack.join('/');
  if(path==='PathOfBuilding2'&&name==='Build'){
   buildTag={start,end};mainGroup=position(a.mainSocketGroup);
  }else if(path==='PathOfBuilding2/Tree'&&name==='Spec'){
   const ids=(a.nodes??'').split(',').map(position).filter(n=>n!==null);
   bounded((nodes+=ids.length)<=16384);
   spec={nodeIds:ids,ascendancy:text(a.ascendancyInternalId),weaponNodes:{}};
   trees.push(spec);
  }else if(path==='PathOfBuilding2/Tree/Spec'&&/^WeaponSet[123]$/.test(name)){
   const ids=(a.nodes??'').split(',').map(position).filter(n=>n!==null);
   bounded((nodes+=ids.length)<=16384);spec.weaponNodes[name.at(-1)]=ids;
  }else if(path==='PathOfBuilding2'&&name==='Items'){
   bounded(!itemsTag);itemsTag={start,end};activeItems=position(a.activeItemSet);weaponSet=position(a.weaponSet);
  }else if(path==='PathOfBuilding2/Items'&&name==='Item'){
   bounded(items.length<4096);
   items.push({id:position(a.id),start:end});
  }else if(path==='PathOfBuilding2/Items'&&name==='ItemSet'){
   bounded(itemSets.length<30);is={id:position(a.id),name:text(a.title),weaponSet:position(a.weaponSet),slots:[]};
   if(itemTags.has(is.id))failed();
   itemTags.set(is.id,{start,end});itemSets.push(is);
  }else if(path==='PathOfBuilding2/Items/ItemSet'&&name==='Slot'){
   bounded(is&&++slots<=4096);is.slots.push({slot:text(a.name),itemId:a.itemId==='0'?0:position(a.itemId)});
  }else if(path==='PathOfBuilding2'&&name==='Skills'){
   activeSkills=position(a.activeSkillSet);
  }else if(path==='PathOfBuilding2/Skills'&&name==='SkillSet'){
   bounded(skillSets.length<30);ss={id:position(a.id),name:text(a.title),groups:[]};skillSets.push(ss);
  }else if(path==='PathOfBuilding2/Skills/SkillSet'&&name==='Skill'){
   bounded(ss&&ss.groups.length<128&&++groups<=512);
   sg={index:ss.groups.length+1,enabled:a.enabled==='true',removed:a.removed!==undefined,
    granted:a.source!==undefined,weaponSets:[1,2,3].filter(n=>a['set'+n]==='true'),gems:[]};
   ss.groups.push(sg);
  }else if(path==='PathOfBuilding2/Skills/SkillSet/Skill'&&name==='Gem'){
   bounded(sg&&++gems<=4096&&sg.gems.length<32);
   sg.gems.push({name:text(a.nameSpec),id:text(a.skillId),level:position(a.level),enabled:a.enabled==='true'});
  }
 },(stack,name,end)=>{
  if(stack.join('/')==='PathOfBuilding2/Items'&&name==='Item')items.at(-1).end=end-'</Item>'.length;
 });
 const active=itemSets.find(row=>row.id===activeItems);
 const activeSkill=skillSets.find(row=>row.id===activeSkills);
 group=activeSkill?.groups.find(row=>row.index===mainGroup);
 if(group)selected={group:mainGroup,
  enabledOnSelectedWeapon:Boolean(group.enabled&&!group.removed&&group.weaponSets.includes(active?.weaponSet))};
 // No raw XML, mod text or filenames leave the gateway. Titles come only from
 // the item's native header; preserve the full original in the caller's code.
 const equipment=items.map(({id,start,end})=>{
  const header=end>=start?xml.slice(start,Math.min(start+600,end)).trim().split(/\r?\n/,3):[];
  const rarity=/^Rarity: (NORMAL|MAGIC|RARE|UNIQUE|RELIC)$/.exec(header[0]??'')?.[1]??null;
  return {id,rarity,name:rarity?text(header[1]):null,base:rarity==='RARE'||rarity==='UNIQUE'?text(header[2]):null};
 });
 const preview={game:'poe2',profileId:PRIMARY.id,scope:'SOURCE_DECLARATIONS_ONLY',sourceSha256:digest(xml),
  character:expected,selection:{itemSet:activeItems,skillSet:activeSkills,weaponSet,mainGroup,
   enabledOnSelectedWeapon:selected?.enabledOnSelectedWeapon??false},
  tree:trees,equipment,itemSets,skillSets};
 bounded(Buffer.byteLength(JSON.stringify(preview))<=512*1024);
 return {xml,preview,buildTag,itemsTag,itemTags};
}
export function importPreviewOnRefusal(input,format,reason){
 if(!reason?.startsWith(prefix)||!reasons.has(reason.slice(prefix.length)))return null;
 try {return {...readPublicImport(input,format).preview, status:'IMPORTED_NOT_CALCULATED',
  calculation:{status:'REFUSED',reason,metrics:null},nativeReimport:'NOT_RUN',sourceSaved:false};}
 catch{return null;} // Keep the gateway's original fixed refusal, never alternate engines.
}
// Patch only explicit, validated selectors on a disposable copy. No item,
// passive, gem or config data is removed or silently normalized here.
export function selectPublicImport(input,format,{group,weaponSet}){
 const {xml,preview,buildTag,itemsTag,itemTags}=readPublicImport(input,format);
 const choice=preview.skillSets.find(x=>x.id===preview.selection.skillSet)?.groups.find(x=>x.index===group);
 const active=preview.itemSets.find(x=>x.id===preview.selection.itemSet);
 if(!choice?.enabled||choice.removed||!choice.weaponSets.includes(weaponSet)||!active||
    active.weaponSet!==preview.selection.weaponSet||!buildTag||!itemsTag||!itemTags.has(active.id))failed();
 // Match whole native attribute tokens, never a lookalike inside another value.
 const edit=(tag,key,value)=>{
  if(!tag)failed();
  const original=xml.slice(tag.start,tag.end);
  let found=0;
  const updated=original.replace(/([\t\r\n ]+)([A-Za-z][A-Za-z0-9]*)=(?:"[^"]*"|'[^']*')/g,(match,space,name)=>{
   if(name!==key)return match;
   found++;return space+key+'="'+value+'"';
  });
  if(found!==1)failed();
  return [tag.start,tag.end,updated];
 };
 const edits=[edit(buildTag,'mainSocketGroup',group),edit(itemsTag,'weaponSet',weaponSet),
  edit(itemTags.get(active.id),'weaponSet',weaponSet)];
 let candidate=xml;
 for(const [start,end,value] of edits.sort((a,b)=>b[0]-a[0]))candidate=candidate.slice(0,start)+value+candidate.slice(end);
 return {candidate,originalSha256:preview.sourceSha256};
}
