// Internal semantic reimport evidence. Never expose snapshots in the MCP contract.
import {masterySelections,projectTreeBudget} from './measurement.mjs';
import {projectClusterGraphs} from './research.mjs';
import {createHash} from 'node:crypto';
const sortedObject=o=>Object.fromEntries(Object.entries(o??{}).sort(([a],[b])=>a.localeCompare(b)));
const stable=x=>JSON.stringify(x,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?sortedObject(v):v);
const fail=field=>{throw Error('EXPORT_REIMPORT_MISMATCH:'+field);};
// Only known schema keys and bounded structural indices are logged, never values.
const skillKeys=new Set(['mainSocketGroup','calcsSkillNumber','groups','index','label','slot','enabled','includeInFullDPS','mainActiveSkill','skills','gems','name','level','quality','qualityId','isSupport','effectiveMainSkill','part','partName','stageCount','mineCount','selectionOptions','groupIndex','skillIndex','parts','selectable','effectiveCalcsSkill']);
// Pinned SkillsTab: missing includeInFullDPS loads as nil, Save writes tostring(nil),
// and the next Load produces false. Both mean unchecked, never true.
// Restrict equivalence to this single group flag; other fields remain strict.
function skillMismatch(a,b,path='skills',depth=0){
 if(/^skills:groups:\d+:includeInFullDPS$/.test(path)&&((a===undefined&&b===false)||(a===false&&b===undefined)))return null;
 // SkillsTab loads an absent mainActiveSkill as index 1, the default skill.
 if(/^skills:groups:\d+:mainActiveSkill$/.test(path)&&((a===undefined&&b===1)||(a===1&&b===undefined)))return null;
 if(stable(a)===stable(b))return null;
 if(depth>=8)return path+':depth';
 if(Array.isArray(a)&&Array.isArray(b)){
  if(a.length!==b.length)return path+':count';
  for(let i=0;i<a.length;i++){
   const d=skillMismatch(a[i],b[i],path+':'+i,depth+1);
   if(d)return d;
  }
  return null;
 }else if(a&&b&&typeof a==='object'&&typeof b==='object'&&!Array.isArray(a)&&!Array.isArray(b)){
  const keys=[...new Set([...Object.keys(a),...Object.keys(b)])].sort();
  for(let i=0;i<keys.length;i++){
   const k=keys[i],p=path+':'+(skillKeys.has(k)?k:'field#'+i);
   const d=skillMismatch(a[k],b[k],p,depth+1);
   if(d)return d;
  }
  return null;
 }
 return path+':value';
}
export function assertMasterySelections(expected,tree){
 if(stable(expected)!==stable(masterySelections(tree)))throw Error('MASTERY_UNREQUESTED_SELECTION_CHANGE');
}
// Only the engine's canonical serialization is hashed. Never include raw
// item text in snapshots or mismatch diagnostics. Empty slots have no digest.
function itemDigest(i){
 if(Number(i.id)<=0)return null;
 if(typeof i.canonicalRaw!=='string'||!i.canonicalRaw.length)fail('items:canonical_missing');
 return createHash('sha256').update(i.canonicalRaw,'utf8').digest('hex');
}
export async function reimportSnapshot(client,s){
 const specs=await client.listSpecs(),sets=await client.listItemSets();
 return {level:s.info.level,tree:{classId:s.tree.classId,ascendClassId:s.tree.ascendClassId,secondaryAscendClassId:s.tree.secondaryAscendClassId,treeVersion:s.tree.treeVersion,nodes:[...s.tree.nodes].map(Number).sort((a,b)=>a-b),masteries:masterySelections(s.tree),clusterGraphs:projectClusterGraphs(s.tree.clusterGraphs??[]),pointBudget:projectTreeBudget(s.tree,s.info.level)},items:s.items.map(i=>({slot:i.slot,id:i.id,name:i.name,baseName:i.baseName,canonical_sha256:itemDigest(i),active:i.active,savedActive:i.savedActive,shown:i.shown})).sort((a,b)=>a.slot.localeCompare(b.slot)),specs,sets,skills:s.skills,config:s.config,stats:s.stats};
}
export function assertReimportParity(a,b){
 if(!a||!b)fail('snapshot');
 for(const k of ['level','tree','specs','sets','config'])if(stable(a[k])!==stable(b[k]))fail(k);
 const skillDiff=skillMismatch(a.skills,b.skills);if(skillDiff)fail(skillDiff);
 // Log only structural field/index, never item names, raw modifiers or paths.
 if(a.items.length!==b.items.length)fail('items:count:'+a.items.length+':'+b.items.length);
 for(let i=0;i<a.items.length;i++){
   for(const v of [a.items[i],b.items[i]]){
     if(Number(v.id)>0?(typeof v.canonical_sha256!=='string'||!/^[a-f0-9]{64}$/.test(v.canonical_sha256)):v.canonical_sha256!==null)fail('items:'+i+':canonical_missing');
   }
   for(const k of ['slot','id','name','baseName','canonical_sha256','active','savedActive','shown']){
     if(a.items[i][k]!==b.items[i][k])fail('items:'+i+':'+k);
   }
 }
 if(!Number.isFinite(a.stats?.Life)||!Number.isFinite(b.stats?.Life))fail('stat:Life');
 for(const k of new Set([...Object.keys(a.stats),...Object.keys(b.stats)])){
   const x=a.stats[k],y=b.stats[k];
   if(x===null&&y===null)continue;
   if(!Number.isFinite(x)||!Number.isFinite(y)||Math.abs(x-y)>Math.max(0.01,Math.abs(x)*0.000001))fail('stat:'+k);
 }
}
