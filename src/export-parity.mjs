// Internal semantic reimport evidence. Never expose snapshots in the MCP contract.
import {masterySelections} from './measurement.mjs';
const sortedObject=o=>Object.fromEntries(Object.entries(o??{}).sort(([a],[b])=>a.localeCompare(b)));
const stable=x=>JSON.stringify(x,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?sortedObject(v):v);
const fail=field=>{throw Error('EXPORT_REIMPORT_MISMATCH:'+field);};
export function assertMasterySelections(expected,tree){
 if(stable(expected)!==stable(masterySelections(tree)))throw Error('MASTERY_UNREQUESTED_SELECTION_CHANGE');
}
export async function reimportSnapshot(client,s){
 const specs=await client.listSpecs(),sets=await client.listItemSets();
 return {level:s.info.level,tree:{classId:s.tree.classId,ascendClassId:s.tree.ascendClassId,secondaryAscendClassId:s.tree.secondaryAscendClassId,treeVersion:s.tree.treeVersion,nodes:[...s.tree.nodes].map(Number).sort((a,b)=>a-b),masteries:masterySelections(s.tree)},items:s.items.map(i=>({slot:i.slot,id:i.id,name:i.name,baseName:i.baseName,active:i.active,savedActive:i.savedActive,shown:i.shown})).sort((a,b)=>a.slot.localeCompare(b.slot)),specs,sets,skills:s.skills,config:s.config,stats:s.stats};
}
export function assertReimportParity(a,b){
 if(!a||!b)fail('snapshot');
 for(const k of ['level','tree','specs','sets','skills','config'])if(stable(a[k])!==stable(b[k]))fail(k);
 // Log only structural field/index, never item names, raw modifiers or paths.
 if(a.items.length!==b.items.length)fail('items:count:'+a.items.length+':'+b.items.length);
 for(let i=0;i<a.items.length;i++){
   for(const k of ['slot','id','name','baseName','active','savedActive','shown']){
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
