// Bounded, in-memory experiments on a private XML copy. No save/export or arbitrary RPC.
import {assertPobXml} from './guards.mjs';
import {assertImportedIdentity} from './import-build.mjs';
import {PinnedTransport} from './pinned-transport.mjs';
import {numericFields} from './read-engine.mjs';
import {baselineContext,measurementRuntime,assertMeasurementRuntimeStable,projectBaselineStats} from './baseline-context.mjs';
import {prepareAdapter} from './adapter.mjs';
import {scenarioOf,treeDiff,masterySelections,dpsDetails,assertRequestedTreeDelta,assertUnrelatedEquipmentUnchanged,assertRequestedEquipment,projectTreeBudget,assertReplacementTree,assertGemGroupReplacement,assertTreeUnchanged,assertClusterAllocation,assertNestedClusterInstall,assertRemovedCluster,assertClusterReplacementRequest,assertNewClusterGraph,assertUnequipReadback,assertAuxGroupEdit,assertMainSkillSelection} from './measurement.mjs';
import {assertMasterySelections,assertReimportParity,reimportSnapshot} from './export-parity.mjs';
import {projectClusterResearch,projectClusterGraphs,clusterGraphToken,readIgniteObservation,igniteChangeEvidence} from './research.mjs';
import {digestObject,privateChanges} from './variant-provenance.mjs';

const slots = new Set(['Weapon 1','Weapon 2','Helmet','Body Armour','Gloves','Boots','Amulet','Ring 1','Ring 2','Belt','Flask 1','Flask 2','Flask 3','Flask 4','Flask 5']);
const unequipSlots=new Set([...slots].filter(s=>!s.startsWith('Flask ')));
const flags = new Set(['usePowerCharges','useFrenzyCharges','useEnduranceCharges','buffOnslaught','buffFortification','conditionLeeching','conditionFullLife','conditionEnemyShocked','conditionEnemyIgnited','conditionEnemyUnnerved','buffUnholyMight','buffAdrenaline']);
const validConfig=(key,value)=>flags.has(key)&&typeof value==='boolean'||key==='enemyIsBoss'&&['None','Boss','Pinnacle','Uber'].includes(value)||key==='conditionShockEffect'&&integer(value,0,100);
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const exact=(x,keys)=>obj(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const integer=(x,a,b)=>Number.isInteger(x)&&x>=a&&x<=b;
const validText=x=>typeof x==='string'&&x.length>=10&&Buffer.byteLength(x,'utf8')<=10240&&!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(x)&&/(?:^|\n)Rarity:\s/i.test(x);
const validGems=gems=>Array.isArray(gems)&&gems.length>=1&&gems.length<=6&&Array.from(gems).every(g=>exact(g,['name','level','quality','enabled'])&&typeof g.name==='string'&&g.name.length>=1&&Buffer.byteLength(g.name,'utf8')<=100&&g.name.trim()===g.name&&!/[\x00-\x1f\x7f]/.test(g.name)&&integer(g.level,1,40)&&integer(g.quality,0,23)&&typeof g.enabled==='boolean')&&gems[0].enabled&&new Set(gems.map(g=>g.name)).size===gems.length;
const gemSlots=new Set(['Weapon 1','Weapon 2','Helmet','Body Armour','Gloves','Boots']);
export function validateExperiment(changes) {
  if(!Array.isArray(changes)||changes.length<1||changes.length>8)throw Error('INVALID_CHANGE_COUNT');
  if(Buffer.byteLength(JSON.stringify(changes),'utf8')>60000)throw Error('CHANGE_PAYLOAD_TOO_LARGE');
  // Mastery options depend on the selected spec and allocated tree.
  // Reject ambiguous multi-operation ordering until each stage can be revalidated.
  if(changes.some(x=>x?.type==='set_mastery_effect')&&changes.some(x=>['select_spec','update_tree_delta'].includes(x?.type)))
    throw Error('MASTERY_WITH_TREE_CHANGE_NOT_ALLOWED');
  // Whole-tree, equipment and one ordinary main gem group can share a
  // disposable candidate. Main group must be last: preceding tree/gear
  // determine effective skills, so do not silently reorder a request.
  const completeKinds=['replace_tree','equip_item','unequip_item','replace_gem_group','edit_aux_gem_group','equip_cluster','allocate_cluster'];
  if(changes.some(x=>x?.type==='replace_tree')&&changes.some(x=>!completeKinds.includes(x?.type)))throw Error('TREE_REPLACEMENT_COMBINATION_NOT_ALLOWED');
  if(changes.some(x=>x?.type==='unequip_item')&&changes.some(x=>!completeKinds.includes(x?.type)))throw Error('UNEQUIP_COMBINATION_NOT_ALLOWED');
  if(changes.some(x=>x?.type==='select_main_skill')&&changes.length!==1)throw Error('MAIN_SKILL_SELECTION_MUST_BE_STANDALONE');
  const auxGroups=changes.filter(x=>x?.type==='edit_aux_gem_group');
  if(auxGroups.length){
    const idx=changes.indexOf(auxGroups[0]);
    if(auxGroups.length!==1||changes.some(x=>!completeKinds.includes(x?.type))||changes.slice(idx+1).some(x=>x?.type!=='replace_gem_group'))throw Error('AUX_GEM_EDIT_COMBINATION_NOT_ALLOWED');
  }
  const gemGroups=changes.filter(x=>x?.type==='replace_gem_group');
  if(gemGroups.length&&(gemGroups.length!==1||changes.some(x=>!completeKinds.includes(x?.type))||changes.at(-1)!==gemGroups[0]))throw Error('GEM_GROUP_REPLACEMENT_COMBINATION_NOT_ALLOWED');
  const outerInstalls=changes.filter(x=>x?.type==='equip_cluster');
  if(outerInstalls.length){
    const idx=changes.indexOf(outerInstalls[0]);
    if(outerInstalls.length!==1||changes.some(x=>!completeKinds.includes(x?.type))||changes.slice(idx+1).some(x=>!['allocate_cluster','edit_aux_gem_group','replace_gem_group'].includes(x?.type)))throw Error('CLUSTER_INSTALL_COMBINATION_NOT_ALLOWED');
  }
  if(changes.some(x=>['equip_nested_cluster','remove_cluster','replace_cluster'].includes(x?.type))&&changes.length!==1)throw Error('CLUSTER_INSTALL_MUST_BE_STANDALONE');
  const allocations=changes.filter(x=>x?.type==='allocate_cluster');
  if(changes.length!==1&&(allocations.length||changes.some(x=>x?.type==='refund_cluster'))){
    if(allocations.length!==1||outerInstalls.length!==1||changes.some(x=>x?.type==='refund_cluster'))throw Error('CLUSTER_ALLOCATION_MUST_BE_STANDALONE');
    const installIndex=changes.indexOf(outerInstalls[0]);
    if(changes[installIndex+1]!==allocations[0]||allocations[0].socketNodeId!==outerInstalls[0].socketNodeId)throw Error('CLUSTER_ALLOCATION_COMBINATION_NOT_ALLOWED');
  }
  // Explicit Ignite control is isolated until mixed-operation effective-state readback is verified.
  if(changes.length!==1&&changes.some(x=>x?.type==='set_config'&&x.key==='conditionEnemyIgnited'))throw Error('IGNITE_CONFIG_MUST_BE_STANDALONE');
  const seen=new Set();
  return changes.map(x=>{
    let key,op;
    if(!obj(x))throw Error('CHANGE_NOT_ALLOWED');
    if(x.type==='equip_item'&&exact(x,['type','slot','item_text'])&&slots.has(x.slot)&&validText(x.item_text)){
      key='item:'+x.slot;op={type:'equip_item',slot:x.slot,item_text:x.item_text};
    }else if(x.type==='unequip_item'&&exact(x,['type','slot'])&&unequipSlots.has(x.slot)){
      key='item:'+x.slot;op={...x};
    }else if(x.type==='equip_cluster'&&exact(x,['type','socketNodeId','item_text'])&&integer(x.socketNodeId,1,65535)&&validText(x.item_text)){
      key='cluster:'+x.socketNodeId;op={...x};
    }else if(x.type==='equip_nested_cluster'&&exact(x,['type','parentSocketNodeId','socketNodeId','graph_sha256','item_text'])&&integer(x.parentSocketNodeId,1,131071)&&integer(x.socketNodeId,1,131071)&&x.parentSocketNodeId!==x.socketNodeId&&typeof x.graph_sha256==='string'&&/^[a-f0-9]{64}$/.test(x.graph_sha256)&&validText(x.item_text)){
      key='cluster:'+x.socketNodeId;op={...x};
    }else if(x.type==='replace_cluster'&&exact(x,['type','socketNodeId','graph_sha256','refundNodeIds','item_text'])&&integer(x.socketNodeId,1,131071)&&typeof x.graph_sha256==='string'&&/^[a-f0-9]{64}$/.test(x.graph_sha256)&&Array.isArray(x.refundNodeIds)&&x.refundNodeIds.length<=12&&Array.from(x.refundNodeIds).every(id=>integer(id,1,131071))&&new Set(x.refundNodeIds).size===x.refundNodeIds.length&&validText(x.item_text)){
      key='cluster:'+x.socketNodeId;op={...x,refundNodeIds:[...x.refundNodeIds]};
    }else if(x.type==='remove_cluster'&&exact(x,['type','socketNodeId','graph_sha256'])&&integer(x.socketNodeId,1,131071)&&typeof x.graph_sha256==='string'&&/^[a-f0-9]{64}$/.test(x.graph_sha256)){
      key='cluster:'+x.socketNodeId;op={...x};
    }else if(['allocate_cluster','refund_cluster'].includes(x.type)&&exact(x,['type','socketNodeId','graph_sha256','nodeIds'])&&integer(x.socketNodeId,1,131071)&&typeof x.graph_sha256==='string'&&/^[a-f0-9]{64}$/.test(x.graph_sha256)&&Array.isArray(x.nodeIds)&&x.nodeIds.length>=1&&x.nodeIds.length<=12&&Array.from(x.nodeIds).every(id=>integer(id,1,131071))&&new Set(x.nodeIds).size===x.nodeIds.length){
      key='cluster-alloc:'+x.socketNodeId;op={...x,nodeIds:[...x.nodeIds]};
    }else if(x.type==='set_level'&&exact(x,['type','level'])&&integer(x.level,1,100)){
      key='level';op={type:'set_level',level:x.level};
    }else if(x.type==='set_flask_active'&&exact(x,['type','index','active'])&&integer(x.index,1,5)&&typeof x.active==='boolean'){
      key='flask:'+x.index;op={type:'set_flask_active',index:x.index,active:x.active};
    }else if(x.type==='set_config'&&exact(x,['type','key','value'])&&validConfig(x.key,x.value)){
      key='config:'+x.key;op={type:'set_config',config:{[x.key]:x.value}};
    }else if(x.type==='select_main_skill'&&exact(x,['type','groupIndex','skillIndex','expectedName','skillPart'])&&integer(x.groupIndex,1,32)&&integer(x.skillIndex,1,12)&&integer(x.skillPart,0,32)&&typeof x.expectedName==='string'&&x.expectedName.length>0&&Buffer.byteLength(x.expectedName,'utf8')<=100&&x.expectedName.trim()===x.expectedName&&!/[\x00-\x1f\x7f]/.test(x.expectedName)){
      key='main-skill';op={...x};
    }else if(x.type==='edit_aux_gem_group'&&integer(x.groupIndex,1,32)&&(
      x.mode==='create'&&exact(x,['type','mode','groupIndex','slot','gems'])&&gemSlots.has(x.slot)&&validGems(x.gems)||
      x.mode==='replace'&&exact(x,['type','mode','groupIndex','gems'])&&validGems(x.gems)||
      x.mode==='remove'&&exact(x,['type','mode','groupIndex']))){
      key='gem-group:'+x.groupIndex;op={...x,...(x.gems?{gems:x.gems.map(g=>({...g}))}:{})};
    }else if(x.type==='replace_gem_group'&&exact(x,['type','groupIndex','gems'])&&integer(x.groupIndex,1,32)&&validGems(x.gems)){
      key='gem-group:'+x.groupIndex;op={type:x.type,groupIndex:x.groupIndex,gems:x.gems.map(g=>({...g}))};
    }else if(x.type==='set_gem_level'&&exact(x,['type','groupIndex','gemIndex','level'])&&integer(x.groupIndex,1,32)&&integer(x.gemIndex,1,12)&&integer(x.level,1,40)){
      key='gem-level:'+x.groupIndex+':'+x.gemIndex;op={...x};
    }else if(x.type==='set_gem_quality'&&exact(x,['type','groupIndex','gemIndex','quality'])&&integer(x.groupIndex,1,32)&&integer(x.gemIndex,1,12)&&integer(x.quality,0,23)){
      key='gem-quality:'+x.groupIndex+':'+x.gemIndex;op={...x};
    }else if(x.type==='select_spec'&&exact(x,['type','index'])&&integer(x.index,1,30)){
      key='spec';op={...x};
    }else if(x.type==='select_item_set'&&exact(x,['type','id'])&&integer(x.id,1,30)){
      key='item-set';op={...x};
    }else if(x.type==='set_mastery_effect'&&exact(x,['type','nodeId','effectId'])&&integer(x.nodeId,1,65535)&&integer(x.effectId,1,1000000)){
      key='mastery:'+x.nodeId;op={...x};
    }else if(x.type==='replace_tree'&&exact(x,['type','treeVersion','nodes','masteries'])&&x.treeVersion==='3_30'&&Array.isArray(x.nodes)&&x.nodes.length>=1&&x.nodes.length<=160&&Array.from(x.nodes).every(n=>integer(n,1,65535))&&new Set(x.nodes).size===x.nodes.length&&Array.isArray(x.masteries)&&x.masteries.length<=30&&Array.from(x.masteries).every(m=>exact(m,['nodeId','effectId'])&&x.nodes.includes(m.nodeId)&&integer(m.effectId,1,65535))&&new Set(x.masteries.map(m=>m.nodeId)).size===x.masteries.length&&new Set(x.masteries.map(m=>m.effectId)).size===x.masteries.length){
      key='tree';op={type:'replace_tree',treeVersion:x.treeVersion,nodes:[...x.nodes],masteries:x.masteries.map(m=>({...m}))};
    }else if(x.type==='update_tree_delta'&&exact(x,['type','addNodes','removeNodes'])&&[x.addNodes,x.removeNodes].every(a=>Array.isArray(a)&&a.length<=40&&a.every(n=>integer(n,1,65535))&&new Set(a).size===a.length)&&x.addNodes.length+x.removeNodes.length>0&&!x.addNodes.some(n=>x.removeNodes.includes(n))){
      key='tree';op={type:'update_tree_delta',addNodes:x.addNodes,removeNodes:x.removeNodes};
    }else throw Error('CHANGE_NOT_ALLOWED');
    if(seen.has(key))throw Error('DUPLICATE_CHANGE_TARGET');
    seen.add(key);return op;
  });
}
const fields=[...new Set(numericFields)];
function projected(raw) {
  if(!raw||typeof raw.Life!=='number'||!Number.isFinite(raw.Life)||raw.Life<=0)throw Error('INVALID_SIMULATION_STATS');
  return projectBaselineStats(raw,fields);
}
const delta=(base,next)=>Object.fromEntries(fields.map(k=>[k,base[k]===null||next[k]===null?null:next[k]-base[k]]));
const snapshot=async c=>({info:await c.getBuildInfo(),stats:projected(await c.getStats(fields)),full:await c.exportFullStats(),tree:await c.getTree(),skills:await c.getSkills(),items:await c.getItems(),config:await c.getConfig()});
const short=x=>String(x??'').slice(0,160);
const requirements=s=>Object.fromEntries(['Str','Dex','Int'].map(k=>[k,s[k]===null||s['Req'+k]===null?null:s[k]>=s['Req'+k]]));
export async function runExperiment(client,xml,changes,{captureXml=false,includeBaselineContext=false,expectedImport}={}){
  const operations=validateExperiment(changes);
  await client.loadBuildXml(xml,'PoB Lab isolated experiment');
  const before=await snapshot(client);
  assertImportedIdentity(expectedImport,before.info);
  const igniteOp=operations.find(op=>op.type==='set_config'&&Object.hasOwn(op.config,'conditionEnemyIgnited'));
  const igniteBefore=igniteOp?await readIgniteObservation(client,before.config):null;
  const contextBefore=includeBaselineContext?baselineContext({...before,specs:await client.listSpecs(),sets:await client.listItemSets()}):null;
  const selectedSpecs=operations.some(op=>op.type==='select_spec')?await client.listSpecs():null;
  const selectedSets=operations.some(op=>op.type==='select_item_set')?await client.listItemSets():null;
  for(const op of operations){
    if(op.type==='select_spec'&&!selectedSpecs.specs?.some(s=>s.index===op.index))throw Error('SPEC_NOT_FOUND');
    if(op.type==='select_item_set'&&!selectedSets.itemSets?.some(s=>s.id===op.id))throw Error('ITEM_SET_NOT_FOUND');
  }
  const masteryOps=operations.filter(op=>op.type==='set_mastery_effect');
  if(masteryOps.length){
    const options=await client.getMasteryOptions();
    for(const op of masteryOps){
      const node=options.masteries?.find(m=>Number(m.nodeId)===op.nodeId);
      if(!node||!node.availableEffects?.some(e=>Number(e.effectId)===op.effectId))throw Error('MASTERY_EFFECT_NOT_AVAILABLE');
    }
  }
  const parsedItems=new Map();
  let clusterEvidence;
  const equipmentTargets=new Set(operations.filter(x=>['equip_item','unequip_item','equip_cluster'].includes(x.type)).map(x=>x.type==='equip_cluster'?'Jewel '+x.socketNodeId:x.slot));
  const nestedOp=operations.find(x=>x.type==='equip_nested_cluster');
  let nestedGraphs,nestedParent;
  if(nestedOp){
    if(before.tree.treeVersion!=='3_30')throw Error('LAB_CLUSTER_VERSION_UNSUPPORTED');
    nestedGraphs=projectClusterGraphs(before.tree.clusterGraphs);
    nestedParent=nestedGraphs.find(g=>g.socketNodeId===nestedOp.parentSocketNodeId);
    if(!nestedParent||clusterGraphToken(nestedParent,before.items)!==nestedOp.graph_sha256)throw Error('LAB_CLUSTER_GRAPH_STALE');
    const node=nestedParent.nodes.find(n=>n.id===nestedOp.socketNodeId&&n.type==='Socket'&&n.allocated);
    const slots=before.items.filter(i=>i.slot==='Jewel '+nestedOp.socketNodeId);
    if(!node||!before.tree.nodes.includes(node.id)||slots.length!==1||Number(slots[0].id)!==0||nestedGraphs.some(g=>g.socketNodeId===node.id))throw Error('LAB_CLUSTER_NESTED_SOCKET_NOT_EMPTY_ALLOCATED');
  }
  const replaceClusterOp=operations.find(x=>x.type==='replace_cluster');
  let replaceGraphs,replaceParent,replaceEvidence;
  if(replaceClusterOp){
    if(before.tree.treeVersion!=='3_30')throw Error('LAB_CLUSTER_VERSION_UNSUPPORTED');
    replaceGraphs=projectClusterGraphs(before.tree.clusterGraphs);
    const g=replaceGraphs.find(g=>g.socketNodeId===replaceClusterOp.socketNodeId);
    if(!g||clusterGraphToken(g,before.items)!==replaceClusterOp.graph_sha256)throw Error('LAB_CLUSTER_GRAPH_STALE');
    replaceParent=assertClusterReplacementRequest(before.tree,replaceGraphs,before.items,replaceClusterOp);
  }
  const removeOp=operations.find(x=>x.type==='remove_cluster');
  let removeGraphs;
  if(removeOp){
    if(before.tree.treeVersion!=='3_30')throw Error('LAB_CLUSTER_VERSION_UNSUPPORTED');
    removeGraphs=projectClusterGraphs(before.tree.clusterGraphs);
    const g=removeGraphs.find(g=>g.socketNodeId===removeOp.socketNodeId);
    if(!g||clusterGraphToken(g,before.items)!==removeOp.graph_sha256)throw Error('LAB_CLUSTER_GRAPH_STALE');
    if(!before.tree.nodes.includes(g.socketNodeId)||g.nodes.some(n=>n.allocated||n.type==='Socket'&&(before.items.some(i=>i.slot==='Jewel '+n.id&&Number(i.id)>0)||removeGraphs.some(c=>c.socketNodeId===n.id))))throw Error('LAB_CLUSTER_REMOVE_REQUIRES_EMPTY_GRAPH');
  }
  let allocationEvidence;
  for(const op of operations.filter(x=>['equip_item','equip_cluster','equip_nested_cluster','replace_cluster'].includes(x.type))){
    const slot=op.type==='equip_item'?op.slot:'Jewel '+op.socketNodeId;
    const parsed=await client.parseItem(op.item_text);
    if(!parsed?.base||!Array.isArray(parsed.unparsed))throw Error('ITEM_PARSE_INCOMPLETE');
    if(parsed.unparsed.length)return {status:'REJECTED_UNPARSED_ITEM',slot,unparsed:parsed.unparsed.slice(0,40).map(short)};
    if(typeof parsed.canonicalRaw!=='string'||!parsed.canonicalRaw.length)throw Error('ITEM_PARSE_INCOMPLETE');
    if(op.type==='equip_cluster'&&!['Small Cluster Jewel','Medium Cluster Jewel','Large Cluster Jewel'].includes(parsed.base))throw Error('LAB_CLUSTER_ITEM_INVALID');
    if(op.type==='equip_nested_cluster'&&!(nestedParent.size==='Large'?['Medium Cluster Jewel','Small Cluster Jewel']:nestedParent.size==='Medium'?['Small Cluster Jewel']:[]).includes(parsed.base))throw Error('LAB_CLUSTER_ITEM_INVALID');
    if(op.type==='replace_cluster'&&!(replaceParent?.size==='Large'?['Medium Cluster Jewel','Small Cluster Jewel']:replaceParent?.size==='Medium'?['Small Cluster Jewel']:replaceParent?[]:['Small Cluster Jewel','Medium Cluster Jewel','Large Cluster Jewel']).includes(parsed.base))throw Error('LAB_CLUSTER_ITEM_INVALID');
    parsedItems.set(slot,parsed);
  }
  let result;
  let exactTreeDiff,auxEvidence,mainPriorSkills,expectedFinalSkills;
  try{
    // The upstream batch contract does not include gem mutations. Preserve request order
    // and never return a partially applied candidate: this entire process is disposable.
    let applied=0,pending=[];
    const flush=async()=>{if(pending.length){const r=await client.batchModify(pending);if(r?.applied!==pending.length)throw Error('INCOMPLETE_BATCH');applied+=r.applied;pending=[];}};
    for(const op of operations){
      if(op.type==='select_main_skill'){
        await flush();
        await client.selectMainSkill(op);
        assertMainSkillSelection(before.skills,await client.getSkills(),op);
        assertTreeUnchanged(before.tree,await client.getTree());
        assertUnrelatedEquipmentUnchanged(before.items,await client.getItems(),null);
        applied++;
      }else if(op.type==='edit_aux_gem_group'){
        await flush();
        const prior=await snapshot(client);
        if(digestObject(before.skills.groups)!==digestObject(prior.skills.groups))throw Error('LAB_GEM_UNRELATED_GROUP_CHANGE');
        await client.editAuxGemGroup(op);
        const edited=await snapshot(client);
        const group=assertAuxGroupEdit(prior.skills,edited.skills,op);
        assertTreeUnchanged(prior.tree,edited.tree);
        assertUnrelatedEquipmentUnchanged(prior.items,edited.items,null);
        if(prior.info.level!==edited.info.level||digestObject(prior.config)!==digestObject(edited.config)||digestObject(projectClusterGraphs(prior.tree.clusterGraphs??[]))!==digestObject(projectClusterGraphs(edited.tree.clusterGraphs??[])))throw Error('LAB_GEM_UNRELATED_GROUP_CHANGE');
        auxEvidence={group,skills:edited.skills};
        expectedFinalSkills=edited.skills;
        applied++;
      }else if(op.type==='unequip_item'){
        await flush();
        const priorTree=await client.getTree(),priorItems=await client.getItems();
        const occupied=priorItems.find(i=>i.slot===op.slot);
        if(!occupied||occupied.shown!==true||!Number.isSafeInteger(occupied.id)||occupied.id<1)throw Error('LAB_UNEQUIP_SLOT_EMPTY');
        await client.unequipItem(op);
        assertUnequipReadback(priorItems,await client.getItems(),op.slot);
        const tree=await client.getTree();
        assertTreeUnchanged(priorTree,tree);
        if(JSON.stringify(projectClusterGraphs(priorTree.clusterGraphs??[]))!==JSON.stringify(projectClusterGraphs(tree.clusterGraphs??[])))throw Error('LAB_CLUSTER_GRAPH_READBACK_MISMATCH');
        applied++;
      }else if(op.type==='replace_cluster'){
        await flush();
        const slot='Jewel '+op.socketNodeId;
        let refunded=before,refundedGraphs=replaceGraphs;
        if(op.refundNodeIds.length){
          const refund={type:'refund_cluster',socketNodeId:op.socketNodeId,nodeIds:op.refundNodeIds};
          await client.refundCluster(refund);
          refunded=await snapshot(client);
          refundedGraphs=projectClusterGraphs(refunded.tree.clusterGraphs);
          assertClusterAllocation(before.tree,refunded.tree,replaceGraphs,refundedGraphs,refund,before.info.level,refunded.info.level);
          assertUnrelatedEquipmentUnchanged(before.items,refunded.items,null);
        }
        await client.removeCluster(op);
        const cleared=await snapshot(client),clearedGraphs=projectClusterGraphs(cleared.tree.clusterGraphs);
        const empty=cleared.items.filter(i=>i.slot===slot);
        if(empty.length!==1||Number(empty[0].id)!==0)throw Error('ITEM_READBACK_MISMATCH');
        assertTreeUnchanged(refunded.tree,cleared.tree);
        assertUnrelatedEquipmentUnchanged(refunded.items,cleared.items,slot);
        assertRemovedCluster(refundedGraphs,clearedGraphs,op);
        const r=await client.batchModify([{type:'equip_item',slot,item_text:op.item_text}]);
        if(r?.applied!==1)throw Error('INCOMPLETE_BATCH');
        const replaced=await snapshot(client),graphs=projectClusterGraphs(replaced.tree.clusterGraphs);
        const item=assertRequestedEquipment(replaced.items,slot,parsedItems.get(slot));
        assertTreeUnchanged(cleared.tree,replaced.tree);
        assertUnrelatedEquipmentUnchanged(before.items,replaced.items,slot);
        const graph=assertNewClusterGraph(clearedGraphs,graphs,op,item.baseName,replaceParent?.socketNodeId);
        replaceEvidence={tree:replaced.tree,graphs,graph,base:item.baseName,level:replaced.info.level,token:clusterGraphToken(graph,replaced.items)};
        applied++;
      }else if(op.type==='remove_cluster'){
        await flush();await client.removeCluster(op);applied++;
      }else if(['allocate_cluster','refund_cluster'].includes(op.type)){
        await flush();
        const prior=await snapshot(client);
        if(prior.tree.treeVersion!=='3_30')throw Error('LAB_CLUSTER_VERSION_UNSUPPORTED');
        const oldGraphs=projectClusterGraphs(prior.tree.clusterGraphs),g=oldGraphs.find(g=>g.socketNodeId===op.socketNodeId);
        if(!g||clusterGraphToken(g,prior.items)!==op.graph_sha256)throw Error('LAB_CLUSTER_GRAPH_STALE');
        if(clusterEvidence&&op.graph_sha256!==clusterEvidence.token)throw Error('LAB_CLUSTER_GRAPH_STALE');
        if(!prior.tree.nodes.includes(g.socketNodeId)||op.nodeIds.some(id=>!g.nodes.some(n=>n.id===id&&n.allocated===(op.type==='refund_cluster')&&['Normal','Notable','Socket'].includes(n.type))))throw Error('LAB_CLUSTER_ALLOCATION_INVALID');
        if(op.type==='refund_cluster')await client.refundCluster(op);else await client.allocateCluster(op);
        const next=await snapshot(client),graphs=projectClusterGraphs(next.tree.clusterGraphs);
        assertClusterAllocation(prior.tree,next.tree,oldGraphs,graphs,op,prior.info.level,next.info.level);
        assertUnrelatedEquipmentUnchanged(prior.items,next.items,null);
        if(digestObject(prior.config)!==digestObject(next.config)||digestObject(prior.skills.groups)!==digestObject(next.skills.groups))throw Error('LAB_CLUSTER_ALLOCATION_READBACK');
        allocationEvidence={prior,snapshot:next,graphs,token:clusterGraphToken(graphs.find(g=>g.socketNodeId===op.socketNodeId),next.items)};
        applied++;
      }else if(['equip_cluster','equip_nested_cluster'].includes(op.type)){
        await flush();
        const slot='Jewel '+op.socketNodeId;
        let prior,priorGraphs;
        if(op.type==='equip_cluster'){
          prior=await snapshot(client);
          if(prior.tree.treeVersion!=='3_30')throw Error('LAB_CLUSTER_VERSION_UNSUPPORTED');
          const research=projectClusterResearch(await client.clusterGraphs());
          const socket=research.outer_sockets.find(s=>s.nodeId===op.socketNodeId);
          if(!socket?.allocated||socket.occupied||!prior.tree.nodes.includes(op.socketNodeId))throw Error('LAB_CLUSTER_SOCKET_NOT_EMPTY_ALLOCATED_OUTER');
          priorGraphs=projectClusterGraphs(prior.tree.clusterGraphs??[]);
          if(digestObject(priorGraphs)!==digestObject(research.graphs))throw Error('LAB_CLUSTER_GRAPH_READBACK_MISMATCH');
        }
        const r=await client.batchModify([{type:'equip_item',slot,item_text:op.item_text}]);
        if(r?.applied!==1)throw Error('INCOMPLETE_BATCH');
        if(prior){
          const installed=await snapshot(client),graphs=projectClusterGraphs(installed.tree.clusterGraphs);
          const item=assertRequestedEquipment(installed.items,slot,parsedItems.get(slot));
          assertUnrelatedEquipmentUnchanged(prior.items,installed.items,slot);
          assertTreeUnchanged(prior.tree,installed.tree);
          const graph=assertNewClusterGraph(priorGraphs,graphs,op,item.baseName);
          if(prior.info.level!==installed.info.level||digestObject(prior.config)!==digestObject(installed.config)||digestObject(prior.skills.groups)!==digestObject(installed.skills.groups))throw Error('LAB_CLUSTER_GRAPH_READBACK_MISMATCH');
          clusterEvidence={snapshot:installed,graphs,token:clusterGraphToken(graph,installed.items)};
        }
        applied++;
      }else if(op.type==='replace_gem_group'){
        await flush();
        const priorSkills=await client.getSkills(),priorTree=await client.getTree(),priorItems=await client.getItems();
        if(auxEvidence&&digestObject(auxEvidence.skills)!==digestObject(priorSkills))throw Error('LAB_GEM_UNRELATED_GROUP_CHANGE');
        mainPriorSkills=priorSkills;
        await client.replaceGemGroup(op);
        const editedSkills=await client.getSkills();
        assertGemGroupReplacement(priorSkills,editedSkills,op);
        expectedFinalSkills=editedSkills;
        assertTreeUnchanged(priorTree,await client.getTree());
        assertUnrelatedEquipmentUnchanged(priorItems,await client.getItems(),null);
        applied++;
      }else if(op.type==='replace_tree'){
        await flush();
        const priorTree=await client.getTree(),priorItems=await client.getItems();
        const updated=await client.replaceTree(op);
        exactTreeDiff=assertReplacementTree(priorTree,updated,op,before.info.level);
        assertUnrelatedEquipmentUnchanged(priorItems,await client.getItems(),null);
        applied++;
      }else if(op.type==='update_tree_delta'||op.type==='equip_item'){
        await flush();
        const isTree=op.type==='update_tree_delta';
        const prior=isTree?await client.getTree():await client.getItems();
        const r=await client.batchModify([op]);
        if(r?.applied!==1)throw Error('INCOMPLETE_BATCH');
        if(isTree)exactTreeDiff=assertRequestedTreeDelta(prior,await client.getTree(),op);
        else {
          const equipped=await client.getItems();
          assertUnrelatedEquipmentUnchanged(prior,equipped,op.slot);
          assertRequestedEquipment(equipped,op.slot,parsedItems.get(op.slot));
        }
        applied++;
      }else if(['set_gem_level','set_gem_quality','select_spec','select_item_set','set_mastery_effect'].includes(op.type)){
        await flush();
        const {type,...params}=op;
        if(type==='set_gem_level')await client.setGemLevel(params);
        else if(type==='set_gem_quality')await client.setGemQuality(params);
        else if(type==='set_mastery_effect'){
          const beforeMastery=await client.getTree();
          const expectedMasteries={...masterySelections(beforeMastery),[params.nodeId]:params.effectId};
          const updated=await client.updateTreeDelta({masteryEffects:expectedMasteries});
          if(updated?.droppedNodes?.length)throw Error('MASTERY_DROPPED_NODES');
          if(treeDiff(beforeMastery,updated.tree).added.length||treeDiff(beforeMastery,updated.tree).removed.length)throw Error('MASTERY_CHANGED_TREE_NODES');
          assertMasterySelections(expectedMasteries,updated.tree);
        }
        else if(type==='select_spec')await client.selectSpec(params.index);
        else await client.selectItemSet(params.id);
        applied++;
      }else pending.push(op);
    }
    await flush();result={applied};
  }catch(e){
    const message=String(e?.message??'');
    if(/nodes could not be allocated/i.test(message))throw Error('TREE_NODES_INVALID_OR_DISCONNECTED');
    if(/config rejected/i.test(message))throw Error('ENGINE_CONFIG_REJECTED');
    if(/flask slot empty/i.test(message))throw Error('FLASK_SLOT_EMPTY');
    if(message==='batch item slot incompatible')throw Error('ITEM_SLOT_INCOMPATIBLE');
    if(['LAB_TREE_VERSION_MISMATCH','LAB_TREE_SPECIAL_UNSUPPORTED','LAB_TREE_INVALID_REQUEST','LAB_TREE_NODE_INVALID','LAB_TREE_ASCENDANCY_CHANGE','LAB_TREE_MASTERY_INVALID','LAB_TREE_NODE_READBACK','LAB_TREE_DISCONNECTED','LAB_TREE_BUDGET_UNKNOWN','LAB_TREE_OVER_BUDGET','LAB_CLUSTER_VERSION_UNSUPPORTED','LAB_CLUSTER_ALLOCATION_INVALID','LAB_CLUSTER_DISCONNECTED','LAB_CLUSTER_ALLOCATION_READBACK','LAB_CLUSTER_REFUND_DEPENDENCY','LAB_CLUSTER_REMOVE_REQUIRES_EMPTY_GRAPH','LAB_UNEQUIP_SLOT_INVALID','LAB_UNEQUIP_SLOT_EMPTY','LAB_UNEQUIP_CALC_FAILED'].includes(message))throw Error(message);
    if(['LAB_GEM_GROUP_INVALID','LAB_GEM_NAME_AMBIGUOUS','LAB_GEM_NOT_AVAILABLE','LAB_GEM_READBACK_MISMATCH','LAB_GEM_MAIN_SKILL_MISMATCH','LAB_GEM_UNRELATED_GROUP_CHANGE','LAB_GEM_AUX_SELECTED','LAB_SKILL_SELECTION_INVALID','LAB_SKILL_PART_INVALID','LAB_SKILL_SELECTION_READBACK'].includes(message))throw Error(message);
    if(['TREE_UNREQUESTED_CHANGE','ITEM_UNREQUESTED_SLOT_CHANGE','ITEM_READBACK_MISMATCH','INCOMPLETE_BATCH','LAB_CLUSTER_GRAPH_READBACK_MISMATCH','LAB_CLUSTER_SOCKET_NOT_EMPTY_ALLOCATED_OUTER','LAB_CLUSTER_GRAPH_STALE'].includes(message))throw Error(message);
    throw Error('ENGINE_BATCH_FAILED');
  }
  if(result?.applied!==operations.length)throw Error('INCOMPLETE_BATCH');
  const after=await snapshot(client);
  const igniteAfter=igniteOp?await readIgniteObservation(client,after.config):null;
  const igniteEvidence=igniteOp?igniteChangeEvidence(igniteBefore,igniteAfter,igniteOp.config.conditionEnemyIgnited):null;
  if(igniteOp){
    assertTreeUnchanged(before.tree,after.tree);
    assertUnrelatedEquipmentUnchanged(before.items,after.items,null);
    if(before.info.level!==after.info.level||digestObject(before.skills)!==digestObject(after.skills)||digestObject(projectClusterGraphs(before.tree.clusterGraphs??[]))!==digestObject(projectClusterGraphs(after.tree.clusterGraphs??[])))throw Error('IGNITE_UNREQUESTED_CHANGE');
    const otherConfig=c=>Object.fromEntries(Object.entries(c).filter(([k])=>k!=='conditionEnemyIgnited'&&k!=='_pobLabPlaceholders'));
    if(digestObject(otherConfig(before.config))!==digestObject(otherConfig(after.config)))throw Error('IGNITE_UNREQUESTED_CONFIG_CHANGE');
  }
  const contextAfter=includeBaselineContext?baselineContext({...after,specs:await client.listSpecs(),sets:await client.listItemSets()}):null;
  if(!operations.some(op=>op.type==='select_spec')&&(before.tree.classId!==after.tree.classId||before.tree.ascendClassId!==after.tree.ascendClassId||before.tree.secondaryAscendClassId!==after.tree.secondaryAscendClassId))
    throw Error('UNREQUESTED_ASCENDANCY_CHANGE');
  // Read back every applied operation, not merely the batch success flag.
  const readbackSpecs=operations.some(op=>op.type==='select_spec')?await client.listSpecs():null;
  const readbackSets=operations.some(op=>op.type==='select_item_set')?await client.listItemSets():null;
  const evidence=operations.map(op=>{
    if(op.type==='select_main_skill'){
      const selection=assertMainSkillSelection(before.skills,after.skills,op);
      assertTreeUnchanged(before.tree,after.tree);
      assertUnrelatedEquipmentUnchanged(before.items,after.items,null);
      if(after.info.level!==before.info.level||digestObject(before.config)!==digestObject(after.config)||digestObject(projectClusterGraphs(before.tree.clusterGraphs??[]))!==digestObject(projectClusterGraphs(after.tree.clusterGraphs??[])))throw Error('LAB_SKILL_SELECTION_READBACK');
      return {type:op.type,groupIndex:op.groupIndex,skillIndex:op.skillIndex,effectiveMainSkill:short(selection.name),skillPart:selection.part??null,skillPartName:selection.partName??null,calcs_selection_verified:true};
    }
    if(op.type==='edit_aux_gem_group'){
      const group=after.skills.groups.find(g=>g.index===op.groupIndex)??null;
      if(!auxEvidence||digestObject(group)!==digestObject(auxEvidence.group)||digestObject(after.skills)!==digestObject(expectedFinalSkills))throw Error('LAB_GEM_UNRELATED_GROUP_CHANGE');
      if(!operations.some(x=>x.type==='replace_tree'))assertTreeUnchanged(before.tree,clusterEvidence?.snapshot.tree??after.tree);
      const targets=equipmentTargets;
      const unrelated=items=>items.filter(i=>!targets.has(i.slot));
      assertUnrelatedEquipmentUnchanged(unrelated(before.items),unrelated(after.items),null);
      if(after.info.level!==before.info.level||digestObject(allocationEvidence?.graphs??clusterEvidence?.graphs??projectClusterGraphs(before.tree.clusterGraphs??[]))!==digestObject(projectClusterGraphs(after.tree.clusterGraphs??[]))||digestObject(before.config)!==digestObject(after.config))throw Error('LAB_GEM_UNRELATED_GROUP_CHANGE');
      return {type:op.type,mode:op.mode,groupIndex:op.groupIndex,gems:group?.gems.map(g=>({name:g.name,level:g.level,quality:g.quality,enabled:g.enabled}))??[],main_skill_unchanged:!operations.some(x=>x.type==='replace_gem_group'),main_skill_unchanged_at_aux_boundary:true,socket_legality:'UNVERIFIED'};
    }
    if(op.type==='unequip_item'){
      const targets=equipmentTargets;
      const unrelated=items=>items.filter(i=>i.slot===op.slot||!targets.has(i.slot));
      assertUnequipReadback(unrelated(before.items),unrelated(after.items),op.slot);
      if(!operations.some(x=>['replace_tree','update_tree_delta','select_spec'].includes(x.type)))assertTreeUnchanged(before.tree,clusterEvidence?.snapshot.tree??after.tree);
      return {type:op.type,slot:op.slot,empty:true};
    }
    if(op.type==='replace_cluster'){
      const slot='Jewel '+op.socketNodeId;
      const item=assertRequestedEquipment(after.items,slot,parsedItems.get(slot));
      assertUnrelatedEquipmentUnchanged(before.items,after.items,slot);
      assertTreeUnchanged(replaceEvidence.tree,after.tree);
      const graphs=projectClusterGraphs(after.tree.clusterGraphs),graph=graphs.find(g=>g.socketNodeId===op.socketNodeId);
      if(after.info.level!==before.info.level||after.info.level!==replaceEvidence.level||JSON.stringify(graphs)!==JSON.stringify(replaceEvidence.graphs)||clusterGraphToken(graph,after.items)!==replaceEvidence.token)throw Error('LAB_CLUSTER_GRAPH_READBACK_MISMATCH');
      const budget=projectTreeBudget(after.tree,after.info.level),oldBudget=projectTreeBudget(before.tree,before.info.level);
      if(budget.status!=='WITHIN_UPPER_BOUND_NOT_LEGALITY'||oldBudget.normal_used===null||budget.normal_used!==oldBudget.normal_used-op.refundNodeIds.length||budget.ascendancy_used_total!==oldBudget.ascendancy_used_total||budget.secondary_used!==oldBudget.secondary_used)throw Error('LAB_CLUSTER_ALLOCATION_READBACK');
      return {type:op.type,socketNodeId:op.socketNodeId,base:item.baseName,removed:[...op.refundNodeIds].sort((a,b)=>a-b),graph,graph_sha256:replaceEvidence.token,pointBudget:budget,parent_graph_sha256:replaceParent?clusterGraphToken(graphs.find(g=>g.socketNodeId===replaceParent.socketNodeId),after.items):null};
    }
    if(op.type==='remove_cluster'){
      const slot='Jewel '+op.socketNodeId;
      const empty=after.items.filter(i=>i.slot===slot);
      if(empty.length!==1||Number(empty[0].id)!==0)throw Error('ITEM_READBACK_MISMATCH');
      assertUnrelatedEquipmentUnchanged(before.items,after.items,slot);
      assertTreeUnchanged(before.tree,after.tree);
      const graphs=projectClusterGraphs(after.tree.clusterGraphs);
      const parent=assertRemovedCluster(removeGraphs,graphs,op);
      return {type:op.type,socketNodeId:op.socketNodeId,parentSocketNodeId:parent?.socketNodeId??null,parent_graph_sha256:parent?clusterGraphToken(parent,after.items):null};
    }
    if(['allocate_cluster','refund_cluster'].includes(op.type)){
      const graphs=projectClusterGraphs(after.tree.clusterGraphs);
      if(!allocationEvidence||digestObject(graphs)!==digestObject(allocationEvidence.graphs))throw Error('LAB_CLUSTER_ALLOCATION_READBACK');
      assertClusterAllocation(allocationEvidence.prior.tree,after.tree,projectClusterGraphs(allocationEvidence.prior.tree.clusterGraphs),graphs,op,allocationEvidence.prior.info.level,after.info.level);
      assertUnrelatedEquipmentUnchanged(allocationEvidence.snapshot.items,after.items,null);
      const graph=graphs.find(g=>g.socketNodeId===op.socketNodeId);
      if(clusterGraphToken(graph,after.items)!==allocationEvidence.token||digestObject(before.config)!==digestObject(after.config))throw Error('LAB_CLUSTER_ALLOCATION_READBACK');
      return {type:op.type,socketNodeId:op.socketNodeId,[op.type==='refund_cluster'?'removed':'added']:[...op.nodeIds].sort((a,b)=>a-b),graph,graph_sha256:allocationEvidence.token,pointBudget:projectTreeBudget(after.tree,after.info.level)};
    }
    if(op.type==='equip_nested_cluster'){
      const slot='Jewel '+op.socketNodeId;
      const item=assertRequestedEquipment(after.items,slot,parsedItems.get(slot));
      assertUnrelatedEquipmentUnchanged(before.items,after.items,slot);
      assertTreeUnchanged(before.tree,after.tree);
      const graphs=projectClusterGraphs(after.tree.clusterGraphs);
      const graph=assertNestedClusterInstall(nestedGraphs,graphs,op,item.baseName);
      const parent=graphs.find(g=>g.socketNodeId===op.parentSocketNodeId);
      return {type:op.type,socketNodeId:op.socketNodeId,parentSocketNodeId:op.parentSocketNodeId,graph,graph_sha256:clusterGraphToken(graph,after.items),parent_graph_sha256:clusterGraphToken(parent,after.items)};
    }
    if(op.type==='equip_cluster'){
      const slot='Jewel '+op.socketNodeId;
      const item=assertRequestedEquipment(after.items,slot,parsedItems.get(slot));
      const graphs=projectClusterGraphs(after.tree.clusterGraphs),target=graphs.find(g=>g.socketNodeId===op.socketNodeId);
      const expected=allocationEvidence??clusterEvidence;
      if(!clusterEvidence||!expected||!target||digestObject(graphs)!==digestObject(expected.graphs)||clusterGraphToken(target,after.items)!==expected.token)throw Error('LAB_CLUSTER_GRAPH_READBACK_MISMATCH');
      assertTreeUnchanged(expected.snapshot.tree,after.tree);
      assertUnrelatedEquipmentUnchanged(clusterEvidence.snapshot.items,after.items,null);
      assertUnrelatedEquipmentUnchanged(before.items.filter(i=>!equipmentTargets.has(i.slot)),after.items.filter(i=>!equipmentTargets.has(i.slot)),null);
      if(after.info.level!==before.info.level||digestObject(before.config)!==digestObject(after.config))throw Error('LAB_CLUSTER_GRAPH_READBACK_MISMATCH');
      if(!operations.some(x=>x.type==='replace_tree'))assertTreeUnchanged(before.tree,clusterEvidence.snapshot.tree);
      const installed=clusterEvidence.graphs.find(g=>g.socketNodeId===op.socketNodeId);
      return {type:op.type,socketNodeId:op.socketNodeId,base:item.baseName,graph:installed,graph_sha256:clusterEvidence.token,...(allocationEvidence?{final_graph_sha256:expected.token,graph_at_operation_boundary:true}:{}),legality:'EMPTY_ALLOCATED_OUTER_SOCKET_ENGINE_GRAPH_OBSERVED'};
    }
    if(op.type==='equip_item'){
      const item=assertRequestedEquipment(after.items,op.slot,parsedItems.get(op.slot));
      return {type:op.type,slot:op.slot,name:short(item.name),base:short(item.baseName)};
    }
    if(op.type==='set_level'){
      if(after.info.level!==op.level)throw Error('LEVEL_READBACK_MISMATCH');
      return {type:op.type,level:after.info.level};
    }
    if(op.type==='set_flask_active'){
      const flask=after.items.find(i=>i.slot==='Flask '+op.index);
      if(flask?.active!==op.active||flask?.savedActive!==op.active)throw Error('FLASK_READBACK_MISMATCH');
      return {type:op.type,index:op.index,active:flask.active,savedActive:flask.savedActive};
    }
    if(op.type==='set_config'){
      const [k,v]=Object.entries(op.config)[0];
      if(after.config[k]!==v)throw Error('CONFIG_READBACK_MISMATCH');
      return {type:op.type,key:k,value:v,...(igniteOp&&k==='conditionEnemyIgnited'?{ignite:igniteEvidence}:{})};
    }
    if(op.type==='set_mastery_effect'){
      const actual=after.tree.masteryEffects?.[String(op.nodeId)];
      if(Number(actual)!==op.effectId)throw Error('MASTERY_READBACK_MISMATCH');
      return {type:op.type,nodeId:op.nodeId,effectId:op.effectId,previousEffectId:before.tree.masteryEffects?.[String(op.nodeId)]??null};
    }
    if(op.type==='select_spec'){
      if(!readbackSpecs.specs?.some(s=>s.index===op.index&&s.active===true))throw Error('SPEC_READBACK_MISMATCH');
      return {type:op.type,index:op.index};
    }
    if(op.type==='select_item_set'){
      if(!readbackSets.itemSets?.some(s=>s.id===op.id&&s.active===true))throw Error('ITEM_SET_READBACK_MISMATCH');
      return {type:op.type,id:op.id};
    }
    if(op.type==='replace_gem_group'){
      if(auxEvidence&&digestObject(after.skills)!==digestObject(expectedFinalSkills))throw Error('LAB_GEM_UNRELATED_GROUP_CHANGE');
      const group=assertGemGroupReplacement(auxEvidence?mainPriorSkills:before.skills,after.skills,op);
      if(after.info.level!==before.info.level)throw Error('LAB_TREE_LEVEL_CHANGED');
      if(!operations.some(x=>x.type==='replace_tree'))assertTreeUnchanged(before.tree,clusterEvidence?.snapshot.tree??after.tree);
      const targets=equipmentTargets;
      const unrelated=items=>items.filter(i=>!targets.has(i.slot));
      assertUnrelatedEquipmentUnchanged(unrelated(before.items),unrelated(after.items),null);
      return {type:op.type,groupIndex:op.groupIndex,gems:group.gems.map(g=>({name:g.name,level:g.level,quality:g.quality,enabled:g.enabled})),effectiveMainSkill:short(after.skills.effectiveMainSkill.name),socket_legality:'UNVERIFIED'};
    }
    if(op.type==='set_gem_level'||op.type==='set_gem_quality'){
      const gem=after.skills.groups.find(g=>g.index===op.groupIndex)?.gems?.find(g=>g.index===op.gemIndex);
      const field=op.type==='set_gem_level'?'level':'quality';
      if(gem?.[field]!==op[field])throw Error('GEM_READBACK_MISMATCH');
      return {type:op.type,groupIndex:op.groupIndex,gemIndex:op.gemIndex,name:short(gem.name),[field]:gem[field]};
    }
    if(op.type==='replace_tree'){
      if(after.info.level!==before.info.level)throw Error('LAB_TREE_LEVEL_CHANGED');
      const baseTree=allocationEvidence&&clusterEvidence?clusterEvidence.snapshot.tree:after.tree;
      const diff=assertReplacementTree(before.tree,baseTree,op,after.info.level);
      const targets=equipmentTargets;
      const unrelated=items=>items.filter(i=>!targets.has(i.slot));
      assertUnrelatedEquipmentUnchanged(unrelated(before.items),unrelated(after.items),null);
      return {type:op.type,...diff,unexpectedAdded:[],unexpectedRemoved:[],pointBudget:projectTreeBudget(baseTree,after.info.level),...(allocationEvidence?{finalPointBudget:projectTreeBudget(after.tree,after.info.level)}:{}),legality:'BASE_TREE_ENGINE_CONNECTIVITY_AND_UPPER_BOUND_ONLY'};
    }
    const nodes=new Set(after.tree.nodes.map(Number));
    if(op.addNodes.some(n=>!nodes.has(n))||op.removeNodes.some(n=>nodes.has(n)))throw Error('TREE_READBACK_MISMATCH');
    return {type:op.type,added:exactTreeDiff.added,removed:exactTreeDiff.removed,unexpectedAdded:[],unexpectedRemoved:[]};
  });
  const changesInTree=treeDiff(before.tree,after.tree);
  const changedStats=delta(before.stats,after.stats);
  const changedSlots=after.items.filter(i=>{
    const old=before.items.find(o=>o.slot===i.slot);
    return (old?.id??0)!==(i.id??0)||(old?.active??false)!==(i.active??false)||old?.canonicalRaw!==i.canonicalRaw;
  }).map(i=>String(i.slot).slice(0,80));
  const exportExpected=captureXml?await reimportSnapshot(client,after):null;
  const exportedXml=captureXml?await client.exportBuildXml():null;
  if(captureXml)assertPobXml(exportedXml,'EXPORTED_XML_INVALID');
  let exportVerification=null;
  if(captureXml){
    // Reimport into the same disposable process; the original source is never loaded from disk.
    await client.loadBuildXml(exportedXml,'PoB Lab candidate reimport verification');
    const restored=await snapshot(client);
    assertReimportParity(exportExpected,await reimportSnapshot(client,restored));
    if(igniteOp&&digestObject(await readIgniteObservation(client,restored.config))!==digestObject(igniteAfter))throw Error('EXPORT_REIMPORT_MISMATCH:ignite');
    exportVerification={status:'REIMPORT_VERIFIED_HEADLESS',checked:['level','class','ascendancies','allocated_nodes','masteries','equipped_items','canonical_equipped_item_digests','flask_flags','active_spec','active_item_set','skills','scenario','numeric_stats'],gui_parity:'UNVERIFIED'};
  }
  return {status:'MEASURED_PRIVATE_COPY',baseline:before.stats,candidate:after.stats,...(includeBaselineContext?{baseline_context:contextBefore,candidate_context:contextAfter}:{}),delta:changedStats,observed_numeric_change:Object.values(changedStats).some(v=>v!==null&&Math.abs(v)>1e-8),requirements_met:requirements(after.stats),evidence,ascendancies:{primary:{id:after.tree.ascendClassId??null,name:after.tree.primaryAscendClassName??null},secondary:{id:after.tree.secondaryAscendClassId??null,name:after.tree.secondaryAscendClassName??null,selected:Number(after.tree.secondaryAscendClassId)>0}},tree_version:after.tree.treeVersion??null,target_version:after.info.treeVersion??null,tree_diff:changesInTree,point_budget_before:projectTreeBudget(before.tree,before.info.level),point_budget_after:projectTreeBudget(after.tree,after.info.level),masteries_before:masterySelections(before.tree),masteries_after:masterySelections(after.tree),changed_slots:changedSlots,scenario_before:scenarioOf(before.config),scenario_after:scenarioOf(after.config),dps_before:dpsDetails(before.skills,before.full),dps_after:dpsDetails(after.skills,after.full),gui_parity:'UNVERIFIED',source_saved:false,...(captureXml?{_internal_export_xml:exportedXml,_internal_export_expected:exportExpected,export_verification:exportVerification}:{})};
}
export async function simulatePinnedXml({xml,config,scratchDir,changes,captureXml=false,expectedImport}){
  assertPobXml(xml);
  validateExperiment(changes);changes=structuredClone(changes);
  const changesDigest=captureXml?digestObject(privateChanges(changes)):null;
  const adapterPath=await prepareAdapter(config.upstreamRoot,scratchDir);
  const runtime=await measurementRuntime(config,adapterPath);
  const client=new PinnedTransport({config,adapterPath,scratchDir});
  let result;
  try{await client.start();result=await runExperiment(client,xml,changes,{captureXml,includeBaselineContext:true,expectedImport});result.measurement_runtime=runtime;}
  finally{await client.stop();}
  assertMeasurementRuntimeStable(runtime,await measurementRuntime(config,adapterPath));
  if(!captureXml||result.status!=='MEASURED_PRIVATE_COPY')return result;
  // A second fresh PoB process must reproduce the serialized candidate,
  // independent of the state of the mutation process.
  const verifierAdapter=await prepareAdapter(config.upstreamRoot,scratchDir);
  assertMeasurementRuntimeStable(runtime,await measurementRuntime(config,verifierAdapter));
  const verifier=new PinnedTransport({config,adapterPath:verifierAdapter,scratchDir});
  try{
    await verifier.start();
    await verifier.loadBuildXml(result._internal_export_xml,'PoB Lab independent export verification');
    const actual=await snapshot(verifier);
    assertReimportParity(result._internal_export_expected,await reimportSnapshot(verifier,actual));
    const ignite=result.evidence.find(e=>e.type==='set_config'&&e.key==='conditionEnemyIgnited')?.ignite;
    if(ignite&&digestObject(await readIgniteObservation(verifier,actual.config))!==digestObject(ignite.after))throw Error('EXPORT_REIMPORT_MISMATCH:ignite');
    // Internal-only numerical IDs for a reproducible private variant manifest.
    // No spec/set titles, item text or raw XML are copied into metadata.
    const expected=result._internal_export_expected;
    const selectedSpec=expected.specs?.specs?.find(s=>s.active===true);
    const selectedSet=expected.sets?.itemSets?.find(s=>s.active===true);
    result._internal_variant_context={
      active_spec_index:Number.isInteger(selectedSpec?.index)?selectedSpec.index:null,
      active_item_set_id:Number.isInteger(selectedSet?.id)?selectedSet.id:null,
      main_socket_group:Number.isInteger(expected.skills?.mainSocketGroup)?expected.skills.mainSocketGroup:null,
      main_active_skill:Number.isInteger(expected.skills?.groups?.find(g=>g.index===expected.skills?.mainSocketGroup)?.mainActiveSkill)?expected.skills.groups.find(g=>g.index===expected.skills.mainSocketGroup).mainActiveSkill:null,
      skill_part:Number.isInteger(expected.skills?.effectiveMainSkill?.part)?expected.skills.effectiveMainSkill.part:null,
      class_id:expected.tree?.classId??null,
      ascendancy_id:expected.tree?.ascendClassId??null,
      secondary_ascendancy_id:expected.tree?.secondaryAscendClassId??null,
    };
    result._internal_changes_sha256=changesDigest;
    delete result._internal_export_expected;
    result.export_verification={...result.export_verification,status:'REIMPORT_VERIFIED_INDEPENDENT_HEADLESS',...(ignite?{checked:[...result.export_verification.checked,'effective_ignite']}:{})};
  }finally{await verifier.stop();}
  assertMeasurementRuntimeStable(runtime,await measurementRuntime(config,verifierAdapter));
  return result;
}
