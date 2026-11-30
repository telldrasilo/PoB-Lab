// Public bounded projection, no raw XML, notes, paths or arbitrary strings.
export const scenarioKeys=['enemyIsBoss','enemyLevel','conditionEnemyShocked','conditionShockEffect','conditionEnemyIgnited','usePowerCharges','useFrenzyCharges','useEnduranceCharges','powerCharges','frenzyCharges','enduranceCharges','buffOnslaught','buffUnholyMight','buffFortification','conditionFullLife','conditionLeeching','conditionEnemyUnnerved','buffAdrenaline','configLevelMode'];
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

// Pinned PassiveSpec:CountAllocNodes excludes free starts and multiple-choice
// ascendancy options; secondary points are a subset of the ascendancy count.
// Pinned Build:EstimatePlayerProgress assumes 23 campaign quest points and
// ExtraPoints (bandit reward). This is an optimistic upper bound at the
// current level, NOT evidence of completed quests or Labs.
export function projectTreeBudget(tree,level){
 const u=tree?.pointUsage, count=v=>Number.isSafeInteger(v)&&v>=0&&v<=100000?v:null;
 const normal=count(u?.normal),ascendancy=count(u?.ascendancy),secondary=count(u?.secondary),sockets=count(u?.sockets),extra=count(u?.extra);
 const validLevel=Number.isInteger(level)&&level>=1&&level<=100?level:null;
 const coherent=normal!==null&&ascendancy!==null&&secondary!==null&&secondary<=ascendancy&&sockets!==null&&sockets<=normal+ascendancy;
 const cap=coherent&&validLevel!==null&&extra!==null?validLevel-1+23+extra:null;
 const exceeds=coherent&&(ascendancy>8||secondary>8||cap!==null&&normal>cap);
 return {status:exceeds?'EXCEEDS_ENGINE_UPPER_BOUND':coherent&&cap!==null?'WITHIN_UPPER_BOUND_NOT_LEGALITY':'UNKNOWN',
  normal_used:coherent?normal:null,ascendancy_used_total:coherent?ascendancy:null,secondary_used:coherent?secondary:null,primary_used:coherent?ascendancy-secondary:null,sockets_used:coherent?sockets:null,
  level:validLevel,extra_points:extra,normal_upper_bound:cap,normal_remaining_upper_bound:cap===null?null:cap-normal,ascendancy_upper_bound:8,quest_completion:'UNVERIFIED',lab_completion:'UNVERIFIED'};
}

// Exact complete tree readback; engine also checks graph, per-node mastery
// catalogue and supported scope. Never infer legality from equal counts.
export function assertReplacementTree(before,after,op,level){
 const fail=()=>{throw Error('LAB_TREE_NODE_READBACK');};
 for(const k of ['treeVersion','classId','ascendClassId','secondaryAscendClassId'])if(before?.[k]!==after?.[k])fail();
 if(after?.treeVersion!==op.treeVersion||!Array.isArray(after.nodes)||after.nodes.length!==op.nodes.length||new Set(after.nodes).size!==after.nodes.length||after.nodes.some(n=>!Number.isInteger(n)||!op.nodes.includes(n)))fail();
 const expected=Object.fromEntries(op.masteries.map(m=>[m.nodeId,m.effectId])),actual=masterySelections(after);
 if(Object.keys(actual).length!==Object.keys(expected).length||Object.entries(expected).some(([k,v])=>actual[k]!==v))throw Error('LAB_TREE_MASTERY_INVALID');
 const budget=projectTreeBudget(after,level);
 if(budget.status==='EXCEEDS_ENGINE_UPPER_BOUND')throw Error('LAB_TREE_OVER_BUDGET');
 if(budget.status!=='WITHIN_UPPER_BOUND_NOT_LEGALITY')throw Error('LAB_TREE_BUDGET_UNKNOWN');
 return treeDiff(before,after);
}

// Existing ordinary group only; exact saved gems and actually selected main
// skill. This is a calculation experiment, not socket/link legality proof.
export function assertGemGroupReplacement(before,after,op){
 const fail=()=>{throw Error('LAB_GEM_READBACK_MISMATCH');};
 if(!Array.isArray(before?.groups)||!Array.isArray(after?.groups)||before.groups.length!==after.groups.length)fail();
 const a=after.groups.find(g=>g.index===op.groupIndex),b=before.groups.find(g=>g.index===op.groupIndex);
 if(!a||!b||!Array.isArray(a.gems)||a.gems.length!==op.gems.length)fail();
 for(const k of ['index','slot','label','enabled','includeInFullDPS'])if(a[k]!==b[k])fail();
 for(let i=0;i<op.gems.length;i++){
  const actual=a.gems[i],expected=op.gems[i];
  if(actual?.index!==i+1||actual.name!==expected.name||actual.level!==expected.level||actual.quality!==expected.quality||actual.enabled!==expected.enabled||actual.qualityId!=='Default')fail();
 }
 const stable=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b))):x);
 if(stable(before.groups.filter(g=>g.index!==op.groupIndex))!==stable(after.groups.filter(g=>g.index!==op.groupIndex)))throw Error('LAB_GEM_UNRELATED_GROUP_CHANGE');
 if(after.mainSocketGroup!==op.groupIndex||after.calcsSkillNumber!==op.groupIndex||a.mainActiveSkill!==1||!Array.isArray(a.skills)||a.skills.length!==1||typeof after.effectiveMainSkill?.name!=='string'||a.skills[0]!==after.effectiveMainSkill.name)throw Error('LAB_GEM_MAIN_SKILL_MISMATCH');
 return a;
}

 // Compare the exact tree identity and selected masteries, not just the number
 // of allocated nodes. Order of JSON mastery keys is not a state difference.
export function assertTreeUnchanged(before,after){
 const fail=()=>{throw Error('TREE_UNREQUESTED_CHANGE');};
 if(!Array.isArray(before?.nodes)||!Array.isArray(after?.nodes)||new Set(before.nodes).size!==before.nodes.length||new Set(after.nodes).size!==after.nodes.length)fail();
 for(const k of ['treeVersion','classId','ascendClassId','secondaryAscendClassId'])if(before[k]!==after[k])fail();
 const diff=treeDiff(before,after);
 const a=masterySelections(before),b=masterySelections(after);
 if(diff.added.length||diff.removed.length||Object.keys(a).length!==Object.keys(b).length||Object.entries(a).some(([k,v])=>b[k]!==v))fail();
}

// The graph is immutable except for explicitly requested allocation flags.
// The full allocation set and point budget must agree with the engine.
export function assertClusterAllocation(before,after,oldGraphs,newGraphs,op,oldLevel,newLevel){
 const fail=()=>{throw Error('LAB_CLUSTER_ALLOCATION_READBACK');};
 if(oldLevel!==newLevel||before.treeVersion!==after.treeVersion)fail();
 const refund=op.type==='refund_cluster';
 assertRequestedTreeDelta(before,after,{addNodes:refund?[]:op.nodeIds,removeNodes:refund?op.nodeIds:[]});
 const a=masterySelections(before),b=masterySelections(after);
 if(Object.keys(a).length!==Object.keys(b).length||Object.entries(a).some(([k,v])=>b[k]!==v))fail();
 const wanted=new Set(op.nodeIds);
 const expected=oldGraphs.map(g=>g.socketNodeId!==op.socketNodeId?g:{...g,nodes:g.nodes.map(n=>wanted.has(n.id)?{...n,allocated:!refund}:n)});
 if(JSON.stringify(expected)!==JSON.stringify(newGraphs))fail();
 const oldBudget=projectTreeBudget(before,oldLevel),budget=projectTreeBudget(after,newLevel);
 if(budget.status==='EXCEEDS_ENGINE_UPPER_BOUND')throw Error('LAB_TREE_OVER_BUDGET');
 if(oldBudget.normal_used===null||budget.status!=='WITHIN_UPPER_BOUND_NOT_LEGALITY'||budget.normal_used!==oldBudget.normal_used+(refund?-1:1)*wanted.size||budget.ascendancy_used_total!==oldBudget.ascendancy_used_total||budget.secondary_used!==oldBudget.secondary_used)fail();
}

// Nested installation extends the parent's socket by one reciprocal edge.
// All other existing node identities, stats, links and allocation flags stay exact.
export function assertNestedClusterInstall(before,after,op,baseName){
 const fail=()=>{throw Error('LAB_CLUSTER_GRAPH_READBACK_MISMATCH');};
 if(!Array.isArray(before)||!Array.isArray(after)||after.length!==before.length+1||before.some(g=>g.socketNodeId===op.socketNodeId))fail();
 const child=after.find(g=>g.socketNodeId===op.socketNodeId),parent=before.find(g=>g.socketNodeId===op.parentSocketNodeId);
 const socket=parent?.nodes.find(n=>n.id===op.socketNodeId&&n.type==='Socket'&&n.allocated);
 if(!child||!socket||child.baseName!==baseName||child.nodes.some(n=>n.allocated))fail();
 const entrance=child.nodes.filter(n=>n.links.includes(socket.id));
 if(entrance.length!==1||socket.links.includes(entrance[0].id))fail();
 const existing=new Set(before.flatMap(g=>g.nodes.map(n=>n.id)));
 if(child.nodes.some(n=>existing.has(n.id)||n.links.some(id=>id!==socket.id&&!child.nodes.some(c=>c.id===id))))fail();
 const expected=before.map(g=>g===parent?{...g,nodes:g.nodes.map(n=>n===socket?{...n,links:[...n.links,entrance[0].id].sort((a,b)=>a-b)}:n)}:g);
 if(JSON.stringify(expected)!==JSON.stringify(after.filter(g=>g!==child)))fail();
 return child;
}

// Inverse of insertion: a refunded leaf graph can vanish without changing
// its socket allocation or any remaining graph except the reciprocal edge.
export function assertRemovedCluster(before,after,op){
 const fail=()=>{throw Error('LAB_CLUSTER_GRAPH_READBACK_MISMATCH');};
 if(!Array.isArray(before)||!Array.isArray(after)||after.length!==before.length-1||after.some(g=>g.socketNodeId===op.socketNodeId))fail();
 const target=before.find(g=>g.socketNodeId===op.socketNodeId);
 if(!target||target.nodes.some(n=>n.allocated)||before.some(g=>target.nodes.some(n=>n.id===g.socketNodeId)))fail();
 const parents=before.filter(g=>g.nodes.some(n=>n.id===op.socketNodeId&&n.type==='Socket'));
 if(parents.length>1)fail();
 if(parents.length){
  const parentSocketNodeId=parents[0].socketNodeId;
  assertNestedClusterInstall(after,before,{parentSocketNodeId,socketNodeId:op.socketNodeId},target.baseName);
  return after.find(g=>g.socketNodeId===parentSocketNodeId);
 }
 if(JSON.stringify(before.filter(g=>g!==target))!==JSON.stringify(after))fail();
 return null;
}

// Whole-leaf replacement must explicitly name every paid node that will
// disappear. Child jewels cannot be silently disconnected or discarded.
export function assertClusterReplacementRequest(tree,graphs,items,op){
 const fail=()=>{throw Error('LAB_CLUSTER_REPLACE_REQUIRES_EXACT_LEAF_REFUND');};
 const g=graphs.find(g=>g.socketNodeId===op.socketNodeId);
 if(!g||!tree.nodes.includes(g.socketNodeId))fail();
 const paid=g.nodes.filter(n=>n.allocated);
 if(paid.length!==op.refundNodeIds.length||paid.some(n=>!op.refundNodeIds.includes(n.id)||!tree.nodes.includes(n.id)||!['Normal','Notable','Socket'].includes(n.type)))fail();
 if(g.nodes.some(n=>n.type==='Socket'&&(graphs.some(c=>c.socketNodeId===n.id)||items.some(i=>i.slot==='Jewel '+n.id&&Number(i.id)>0))))fail();
 const parents=graphs.filter(p=>p.nodes.some(n=>n.id===g.socketNodeId&&n.type==='Socket'&&n.allocated));
 if(parents.length>1)fail();
 return parents[0]??null;
}
export function assertNewClusterGraph(before,after,op,baseName,parentSocketNodeId){
 if(parentSocketNodeId!==undefined)return assertNestedClusterInstall(before,after,{...op,parentSocketNodeId},baseName);
 const fail=()=>{throw Error('LAB_CLUSTER_GRAPH_READBACK_MISMATCH');};
 const target=after.find(g=>g.socketNodeId===op.socketNodeId);
 if(before.some(g=>g.socketNodeId===op.socketNodeId)||after.length!==before.length+1||!target||target.baseName!==baseName||target.nodes.some(n=>n.allocated)||JSON.stringify(after.filter(g=>g!==target))!==JSON.stringify(before))fail();
 return target;
}

// Explicit ordinary slot removal is not item deletion. Any unexpected
// collateral change (e.g. a dependent Abyssal jewel) rejects the candidate.
export function assertUnequipReadback(before,after,slot){
 if(!Array.isArray(before)||!Array.isArray(after))throw Error('ITEM_READBACK_MISMATCH');
 const old=before.filter(i=>i.slot===slot),next=after.filter(i=>i.slot===slot);
 if(old.length!==1||old[0].shown!==true||!Number.isSafeInteger(old[0].id)||old[0].id<=0||next.length!==1||next[0].id!==0)throw Error('ITEM_READBACK_MISMATCH');
 assertUnrelatedEquipmentUnchanged(before,after,slot);
}

// Auxiliary operations deliberately preserve the selected main skill and
// all non-target groups. Only append/delete-last are supported: no index
// remapping of the selected or other groups.
export function assertAuxGroupEdit(before,after,op){
 const fail=()=>{throw Error('LAB_GEM_READBACK_MISMATCH');};
 if(!Array.isArray(before?.groups)||!Array.isArray(after?.groups))fail();
 const idx=op.groupIndex,mode=op.mode;
 if(!['create','replace','remove'].includes(mode)||idx===before.mainSocketGroup||idx===before.calcsSkillNumber)throw Error('LAB_GEM_AUX_SELECTED');
 if(before.groups.some((g,i)=>g.index!==i+1)||after.groups.some((g,i)=>g.index!==i+1))fail();
 const old=before.groups.find(g=>g.index===idx),next=after.groups.find(g=>g.index===idx);
 if(mode==='create'?(old||!next||idx!==before.groups.length+1||after.groups.length!==before.groups.length+1):mode==='remove'?(!old||next||idx!==before.groups.length||after.groups.length!==before.groups.length-1):(!old||!next||before.groups.length!==after.groups.length))fail();
 const stable=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b))):x);
 if(before.mainSocketGroup!==after.mainSocketGroup||before.calcsSkillNumber!==after.calcsSkillNumber||!before.effectiveMainSkill||stable(before.effectiveMainSkill)!==stable(after.effectiveMainSkill))throw Error('LAB_GEM_MAIN_SKILL_MISMATCH');
 if(stable(before.groups.filter(g=>g.index!==idx))!==stable(after.groups.filter(g=>g.index!==idx)))throw Error('LAB_GEM_UNRELATED_GROUP_CHANGE');
 if(mode==='remove')return null;
 if(mode==='create'){
  if(next.slot!==op.slot||next.label!==''||next.enabled!==true||next.includeInFullDPS!==false)fail();
 }else for(const k of ['slot','label','enabled','includeInFullDPS'])if(next[k]!==old[k])fail();
 if(next.mainActiveSkill!==1||!Array.isArray(next.skills)||next.skills.length!==1||!Array.isArray(next.gems)||next.gems.length!==op.gems.length)fail();
 for(let i=0;i<op.gems.length;i++){
  const a=next.gems[i],b=op.gems[i];
  if(a?.index!==i+1||a.name!==b.name||a.level!==b.level||a.quality!==b.quality||a.enabled!==b.enabled||a.qualityId!=='Default')fail();
 }
 return next;
}

export function assertMainSkillSelection(before,after,op){
 const fail=()=>{throw Error('LAB_SKILL_SELECTION_READBACK');};
 if(!Array.isArray(before?.groups)||!Array.isArray(after?.groups)||before.groups.length!==after.groups.length||!Array.isArray(before.selectionOptions))fail();
 const option=before.selectionOptions.find(x=>x.groupIndex===op.groupIndex&&x.skillIndex===op.skillIndex);
 if(!option||option.selectable!==true||option.name!==op.expectedName||!Array.isArray(option.parts))throw Error('LAB_SKILL_SELECTION_INVALID');
 if(option.parts.length?!option.parts.some(p=>p.index===op.skillPart):op.skillPart!==0)throw Error('LAB_SKILL_PART_INVALID');
 const target=after.groups.find(g=>g.index===op.groupIndex),main=after.effectiveMainSkill,calcs=after.effectiveCalcsSkill;
 if(after.mainSocketGroup!==op.groupIndex||after.calcsSkillNumber!==op.groupIndex||target?.mainActiveSkill!==op.skillIndex||target.skills?.[op.skillIndex-1]!==op.expectedName||main?.name!==op.expectedName||(main.part??0)!==op.skillPart||calcs?.name!==op.expectedName||calcs.skillIndex!==op.skillIndex||(calcs.part??0)!==op.skillPart)fail();
 if(op.skillPart&&main.partName!==option.parts.find(p=>p.index===op.skillPart).name)fail();
 const stable=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b))):x);
 const project=g=>g.index===op.groupIndex?Object.fromEntries(Object.entries(g).filter(([k])=>k!=='mainActiveSkill')):g;
 if(stable(before.groups.map(project))!==stable(after.groups.map(project)))fail();
 return main;
}
