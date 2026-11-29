// Public bounded projection, no raw XML, notes, paths or arbitrary strings.
export const scenarioKeys=['enemyIsBoss','enemyLevel','conditionEnemyShocked','conditionShockEffect','usePowerCharges','useFrenzyCharges','useEnduranceCharges','powerCharges','frenzyCharges','enduranceCharges','buffOnslaught','buffUnholyMight','buffFortification','conditionFullLife','conditionLeeching','conditionEnemyUnnerved','buffAdrenaline','configLevelMode'];
export const scenarioOf=c=>Object.fromEntries(scenarioKeys.filter(k=>typeof c?.[k]==='boolean'||typeof c?.[k]==='number'&&Number.isFinite(c[k])||typeof c?.[k]==='string'&&c[k].length<=120).map(k=>[k,c[k]]));
export function dpsDetails(skills,full){
 const groups=(skills?.groups??[]).filter(g=>g.enabled!==false&&g.includeInFullDPS===true);
 const rows=(Array.isArray(full?._skillDPS)?full._skillDPS:[]).slice(0,40).filter(r=>typeof r?.dps==='number'&&Number.isFinite(r.dps)).map(r=>({name:String(r.name??'').slice(0,120),dps:r.dps,count:typeof r.count==='number'?r.count:null}));
 return {includedGroupIndices:groups.map(g=>g.index),skillDPS:rows,status:groups.length===0?'NO_GROUPS_MARKED':rows.length===0?'NO_SKILL_BREAKDOWN':'BREAKDOWN_AVAILABLE',note:'CombinedDPS is the selected skill output, not necessarily total build damage. FullDPS requires explicitly included groups and correct counts.'};
}
export function treeDiff(before,after){
 const b=new Set(before.nodes.map(Number)),a=new Set(after.nodes.map(Number));
 return {added:[...a].filter(n=>!b.has(n)).sort((a,b)=>a-b),removed:[...b].filter(n=>!a.has(n)).sort((a,b)=>a-b)};
}
export function masterySelections(tree){
 const m=tree?.masteryEffects;
 if(!m||typeof m!=='object')return {};
 return Object.fromEntries(Object.entries(m).filter(([k,v])=>/^\d+$/.test(k)&&Number.isInteger(Number(v))).map(([k,v])=>[k,Number(v)]));
}

 // Exact tree transition at the operation boundary, not across spec switches.
export function assertRequestedTreeDelta(before,after,op){
 const fail=()=>{throw Error('TREE_UNREQUESTED_CHANGE');};
 if(!Array.isArray(before?.nodes)||!Array.isArray(after?.nodes))fail();
 for(const k of ['classId','ascendClassId','secondaryAscendClassId','treeVersion'])if(before[k]!==after[k])fail();
 const b=new Set(before.nodes.map(Number)),a=new Set(after.nodes.map(Number)),expected=new Set(b);
 for(const n of op.removeNodes)expected.delete(n);
 for(const n of op.addNodes)expected.add(n);
 if(a.size!==expected.size||[...expected].some(n=>!a.has(n)))fail();
 const old=masterySelections(before),next=masterySelections(after);
 for(const n of new Set([...Object.keys(old),...Object.keys(next)])){
  if(a.has(Number(n))&&old[n]!==next[n])fail();
 }
 return treeDiff(before,after);
}
// Compare occupied slots locally; visibility and empty controls are derived.
export function assertUnrelatedEquipmentUnchanged(before,after,target){
 const project=items=>{
  if(!Array.isArray(items))throw Error('ITEM_READBACK_MISMATCH');
  const out=new Map();
  for(const i of items){
   if(typeof i?.slot!=='string'||out.has(i.slot))throw Error('ITEM_READBACK_MISMATCH');
   if(Number(i.id)>0&&typeof i.canonicalRaw!=='string')throw Error('ITEM_READBACK_MISMATCH');
   out.set(i.slot,Number(i.id)>0?[i.id,i.name,i.baseName,i.canonicalRaw,i.active,i.savedActive]:null);
  }
  return out;
 };
 const b=project(before),a=project(after);
 for(const slot of new Set([...b.keys(),...a.keys()])){
  if(slot!==target&&JSON.stringify(b.get(slot)??null)!==JSON.stringify(a.get(slot)??null))throw Error('ITEM_UNREQUESTED_SLOT_CHANGE');
 }
}

// An item name and base are not its modifiers. Compare the pinned engine's
// canonical serialization, not caller text or stale imported raw fields.
// Keep canonical text internal; errors disclose no equipment details.
export function assertRequestedEquipment(items,slot,parsed){
 const fail=()=>{throw Error('ITEM_READBACK_MISMATCH');};
 if(!Array.isArray(items)||typeof parsed?.canonicalRaw!=='string'||!parsed.canonicalRaw.length||typeof parsed.base!=='string'||!parsed.base.length)fail();
 const matches=items.filter(i=>i?.slot===slot);
 if(matches.length!==1)fail();
 const item=matches[0];
 if(!Number.isSafeInteger(Number(item.id))||Number(item.id)<=0||item.baseName!==parsed.base||(parsed.name&&item.name!==parsed.name)||item.canonicalRaw!==parsed.canonicalRaw)fail();
 return item;
}
