import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptOps} from '../src/adapter.mjs';
import {dpsDetails,treeDiff,assertRequestedTreeDelta,assertUnrelatedEquipmentUnchanged,assertRequestedEquipment,projectTreeBudget,assertReplacementTree,assertGemGroupReplacement,assertTreeUnchanged,assertClusterAllocation,assertNestedClusterInstall,assertRemovedCluster,assertClusterReplacementRequest,assertNewClusterGraph,assertUnequipReadback,assertAuxGroupEdit,assertMainSkillSelection} from '../src/measurement.mjs';
import {validateExperiment} from '../src/simulation.mjs';
import {Lab} from '../src/lab.mjs';
import {assertPobXml,MAX_XML_BYTES} from '../src/guards.mjs';
import {mkdtemp,writeFile,readFile,rm,link} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
test('adapter patch exact and fails closed',()=>{
 const s='  build.itemsTab.activeItemSet[slotName].active = active\n    if set and set[slotName] and set[slotName].active ~= nil then\n      entry.active = set[slotName].active and true or false\n    end\n    secondaryAscendClassId = tonumber(spec.curSecondaryAscendClassId or 0) or 0,\n  local classId = params.classId or current.classId or 0\n    calcsSkillNumber = build.calcsTab.input and build.calcsTab.input.skill_number or nil,\n    res, err = M.add_item_text({ text = change.item_text, slotName = change.slot })\n  build.itemsTab:AddItem(item, params.noAutoEquip == true)\n        entry.raw = it.raw\n    requirements = { level = req.level, str = req.str, dex = req.dex, int = req.int },\n  cfg.enemyLevel = build.configTab.enemyLevel\n  return { masteries = result }\nfunction M.set_tree(params)\nfunction M.search_nodes(params)\nfunction M.set_gem_level(params)\n  return { ailments = result }';
 const result=adaptOps(s);
 assert.match(result,/slot.active = active/);
 assert.match(result,/entry.savedActive/);
 assert.match(result,/effectiveMainSkill/);
 assert.match(result,/slotName = change.slot, noAutoEquip = true/);
 assert.match(result,/IsItemValidForSlot\(item, params.slotName\)/);
 assert.match(result,/entry.canonicalRaw = it:BuildRaw\(\)/);
 assert.match(result,/canonicalRaw = item:BuildRaw\(\)/);
 assert.match(result,/spec:CountAllocNodes\(\)/);
 assert.match(result,/params.pobLabReplace == true/);
 assert.match(result,/params.pobLabPathIds/);
 assert.match(result,/params.pobLabReplaceGroup/);
 assert.match(result,/enemyDB:Flag\(nil, "Condition:"\.\.d\[2\]\)/);
 assert.throws(()=>adaptOps(s.replace('  return { ailments = result }','')),/PATCH_MISMATCH/);
 assert.throws(()=>adaptOps(s.replace('function M.set_gem_level(params)','')),/PATCH_MISMATCH/);
 assert.throws(()=>adaptOps(s.replace('function M.search_nodes(params)','')),/PATCH_MISMATCH/);
 assert.throws(()=>adaptOps(s.replace('function M.set_tree(params)','')),/PATCH_MISMATCH/);
 assert.throws(()=>adaptOps(s.replace('    requirements = { level = req.level, str = req.str, dex = req.dex, int = req.int },','')),/PATCH_MISMATCH/);
 assert.match(result,/cfg\._pobLabConfigSetId = tab.activeConfigSetId/);
 assert.match(result,/pairs\(set.placeholder or \{\}\)/);
 assert.match(result,/ipairs\(set.customModsList or \{\}\)/);
 assert.match(result,/body:FindModifierSubstring\("life", "body armour"\)/);
 assert.throws(()=>adaptOps(s.replace('  return { masteries = result }','')),/PATCH_MISMATCH/);
 assert.throws(()=>adaptOps(s.replace('  cfg.enemyLevel = build.configTab.enemyLevel','')),/PATCH_MISMATCH/);
 assert.match(result,/env.player.mainSkill/);
 assert.match(result,/part = finite\(s.skillPart\)/);
 assert.match(result,/if selId > 0 and slotCtrl\.controls and slotCtrl\.controls\.activate then/);
 assert.doesNotMatch(result,/if set and set\[slotName\] and set\[slotName\]\.active ~= nil then/);
 assert.throws(()=>adaptOps('unrecognized'),/PATCH_MISMATCH/);
 assert.throws(()=>adaptOps(s+s),/PATCH_MISMATCH/);
});
test('DPS inclusion and complete tree diff',()=>{
 assert.equal(dpsDetails({groups:[{index:1,includeInFullDPS:false}]},{}).status,'NO_GROUPS_MARKED');
 assert.deepEqual(dpsDetails({groups:[{index:2,includeInFullDPS:true}]},{_skillDPS:[{name:'Arc',dps:123,count:1}]}).includedGroupIndices,[2]);
 assert.deepEqual(treeDiff({nodes:[1,2,3]},{nodes:[1,4]}),{added:[4],removed:[2,3]});
});
test('UTF8 limits enforced',()=>{
 const op={type:'equip_item',slot:'Belt',item_text:'Rarity: RARE\n'+'ж'.repeat(6000)};
 assert.throws(()=>validateExperiment([op]),/CHANGE_NOT_ALLOWED/);
});
test('source hash enforced even when calculation fails',async()=>{
 const root=await mkdtemp(join(tmpdir(),'pob-audit-'));
 try{
  const file=join(root,'Test.xml');await writeFile(file,'<PathOfBuilding/>');
  const lab=new Lab({buildsDir:root});
  await assert.rejects(()=>lab.withRealHeadlessRead('Missing.xml'),/BUILD_NOT_FOUND/);
  await assert.rejects(()=>lab.withRealHeadlessRead('Test.xml',async()=>{throw Error('SYNTHETIC_FAILURE')}),/SYNTHETIC_FAILURE/);
  assert.equal(await readFile(file,'utf8'),'<PathOfBuilding/>');
  assert.equal(lab.busy,false);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('XML preflight rejects DTD, entities, non-UTF8, bogus root and oversized input',()=>{
 const normal='<?xml version="1.0" encoding="UTF-8"?>\n<PathOfBuilding><Build /></PathOfBuilding>';
 assert.equal(assertPobXml(normal),normal);
 assert.equal(assertPobXml('\uFEFF'+normal),'\uFEFF'+normal);
 assert.doesNotThrow(()=>assertPobXml('<PathOfBuilding/>'));
 for(const xml of [
   '<!DOCTYPE PathOfBuilding [<!ENTITY x SYSTEM "file:///synthetic.txt">]><PathOfBuilding>&x;</PathOfBuilding>',
   '<PathOfBuilding><!ENTITY x "y"></PathOfBuilding>',
   '<?xml version="1.0" encoding="UTF-16"?><PathOfBuilding/>',
   '<PathOfBuilding><xi:include xmlns:xi="http://www.w3.org/2001/XInclude" href="synthetic.txt"/></PathOfBuilding>',
   '<other><PathOfBuilding/></other>','<PathOfBuildingFake/>',
   '<PathOfBuilding>\u0000</PathOfBuilding>','<PathOfBuilding>\ufffd</PathOfBuilding>',
   '<PathOfBuilding>'+ 'a'.repeat(MAX_XML_BYTES)+'</PathOfBuilding>',
   '<PathOfBuilding>'
 ])assert.throws(()=>assertPobXml(xml),/^Error: INVALID_POB_XML$/);
 assert.throws(()=>assertPobXml('<bad/>','EXPORTED_XML_INVALID'),/EXPORTED_XML_INVALID/);
});
test('Lab blocks dangerous XML and hardlinks before invoking engine',async()=>{
 const root=await mkdtemp(join(tmpdir(),'pob-xml-guard-'));
 try{
  const lab=new Lab({buildsDir:root});let called=0;
  const op=async()=>{called++;return {};};
  await writeFile(join(root,'Bad.xml'),'<!DOCTYPE PathOfBuilding><PathOfBuilding/>');
  await assert.rejects(()=>lab.withRealHeadlessRead('Bad.xml',op),/INVALID_POB_XML/);
  await writeFile(join(root,'InvalidUtf8.xml'),Buffer.concat([Buffer.from('<PathOfBuilding>'),Buffer.from([0xff]),Buffer.from('</PathOfBuilding>')]));
  await assert.rejects(()=>lab.withRealHeadlessRead('InvalidUtf8.xml',op),/INVALID_POB_XML/);
  const good=join(root,'Good.xml');await writeFile(good,'<PathOfBuilding/>');
  await link(good,join(root,'Alias.xml'));
  await assert.rejects(()=>lab.withRealHeadlessRead('Good.xml',op),/BUILD_NOT_ALLOWED/);
  assert.equal(called,0);
  assert.equal(lab.busy,false);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('tree transitions reject silently dropped or added nodes and changed retained mastery effects',()=>{
 const b={nodes:[1,2,3,70000],masteryEffects:{3:42},classId:1,treeVersion:'3_30'};
 const op={addNodes:[4],removeNodes:[2]};
 const good={...b,nodes:[1,3,4,70000]};
 assert.deepEqual(assertRequestedTreeDelta(b,good,op),{added:[4],removed:[2]});
 for(const bad of [{...good,nodes:[1,4,70000]},{...good,nodes:[1,3,4]},{...good,nodes:[1,3,4,5,70000]},
  {...good,masteryEffects:{3:43}},{...good,masteryEffects:{3:42,4:44}},{...good,classId:2}]){
  assert.throws(()=>assertRequestedTreeDelta(b,bad,op),/TREE_UNREQUESTED_CHANGE/);
 }
 assert.deepEqual(assertRequestedTreeDelta(b,b,{addNodes:[1],removeNodes:[999]}),{added:[],removed:[]});
});
test('unrelated equipment comparison detects auto-equip, removal, raw and activation drift',()=>{
 const ring={slot:'Ring 1',id:1,raw:'imported',canonicalRaw:'PRIVATE-MOD'},flask={slot:'Flask 1',id:2,canonicalRaw:'flask',active:true,savedActive:true};
 const prior=[ring,flask,{slot:'Ring 2',id:0}];
 const target={slot:'Ring 2',id:3,canonicalRaw:'replacement'};
 assert.doesNotThrow(()=>assertUnrelatedEquipmentUnchanged(prior,[target,{...ring,raw:'normalized'},flask],'Ring 2'));
 assert.throws(()=>assertUnrelatedEquipmentUnchanged(prior,[target,{...ring,canonicalRaw:undefined},flask],'Ring 2'),/ITEM_READBACK_MISMATCH/);
 for(const next of [[target,flask],[target,{...ring,canonicalRaw:'changed'},flask],[target,ring,{...flask,savedActive:false}],[target,ring,flask,{slot:'Ring 3',id:3,canonicalRaw:'replacement'}]]){
  assert.throws(()=>assertUnrelatedEquipmentUnchanged(prior,next,'Ring 2'),e=>e.message==='ITEM_UNREQUESTED_SLOT_CHANGE');
 }
});

test('requested equipment must match canonical parsed item, not just name and base',()=>{
 const parsed={name:'Synthetic Ring',base:'Ruby Ring',canonicalRaw:'PRIVATE +50 Life'};
 const good={slot:'Ring 2',id:3,name:parsed.name,baseName:parsed.base,canonicalRaw:parsed.canonicalRaw,raw:'old import'};
 assert.equal(assertRequestedEquipment([good],'Ring 2',parsed),good);
 for(const items of [[],[{...good,canonicalRaw:'PRIVATE +51 Life'}],[{...good,canonicalRaw:undefined}],[{...good,id:0}],[{...good,slot:'Ring 1'}],[good,good]]){
  assert.throws(()=>assertRequestedEquipment(items,'Ring 2',parsed),e=>e.message==='ITEM_READBACK_MISMATCH');
 }
 assert.throws(()=>assertRequestedEquipment([good],'Ring 2',{...parsed,canonicalRaw:undefined}),/ITEM_READBACK_MISMATCH/);
});

test('tree point budget uses observed paid counts and separates secondary points, level and quest assumptions',()=>{
 const tree={pointUsage:{normal:110,ascendancy:8,secondary:2,sockets:4,extra:1},nodes:Array.from({length:200},(_,i)=>i)};
 const b=projectTreeBudget(tree,92);
 assert.equal(b.normal_upper_bound,115);assert.equal(b.normal_remaining_upper_bound,5);
 assert.equal(b.primary_used,6);assert.equal(b.secondary_used,2);assert.equal(b.normal_used,110);
 assert.equal(b.status,'WITHIN_UPPER_BOUND_NOT_LEGALITY');assert.equal(b.quest_completion,'UNVERIFIED');
 assert.equal(projectTreeBudget(tree,80).status,'EXCEEDS_ENGINE_UPPER_BOUND');
 assert.equal(projectTreeBudget({pointUsage:{...tree.pointUsage,ascendancy:9}},92).status,'EXCEEDS_ENGINE_UPPER_BOUND');
 assert.equal(projectTreeBudget({pointUsage:{...tree.pointUsage,secondary:9}},92).status,'UNKNOWN');
 assert.equal(projectTreeBudget({pointUsage:{...tree.pointUsage,extra:undefined}},92).normal_upper_bound,null);
 assert.equal(projectTreeBudget({},92).status,'UNKNOWN');
 assert.equal(projectTreeBudget(tree,'92').status,'UNKNOWN');
 assert.equal(projectTreeBudget({pointUsage:{...tree.pointUsage,normal:NaN}},92).normal_used,null);
});

test('complete replacement rejects silent node/mastery/class/budget drift',()=>{
 const before={treeVersion:'3_30',classId:3,ascendClassId:2,secondaryAscendClassId:0,nodes:[1,2],masteryEffects:{}};
 const op={type:'replace_tree',treeVersion:'3_30',nodes:[1,3,4],masteries:[{nodeId:4,effectId:100}]};
 const after={...before,nodes:[1,3,4],masteryEffects:{4:100},pointUsage:{normal:2,ascendancy:0,secondary:0,sockets:0,extra:1}};
 assert.deepEqual(assertReplacementTree(before,after,op,90),{added:[3,4],removed:[2]});
 for(const nodes of [[1,3],[1,3,3],[1,3,5]])assert.throws(()=>assertReplacementTree(before,{...after,nodes},op,90),/LAB_TREE_NODE_READBACK/);
 assert.throws(()=>assertReplacementTree(before,{...after,classId:4},op,90),/LAB_TREE_NODE_READBACK/);
 assert.throws(()=>assertReplacementTree(before,{...after,masteryEffects:{4:101}},op,90),/LAB_TREE_MASTERY_INVALID/);
 assert.throws(()=>assertReplacementTree(before,{...after,masteryEffects:{4:100,5:101}},op,90),/LAB_TREE_MASTERY_INVALID/);
 assert.throws(()=>assertReplacementTree(before,{...after,pointUsage:{...after.pointUsage,normal:150}},op,90),/LAB_TREE_OVER_BUDGET/);
 assert.throws(()=>assertReplacementTree(before,{...after,pointUsage:null},op,90),/LAB_TREE_BUDGET_UNKNOWN/);
});

test('gem group replacement validates exact gems and calculated selection',()=>{
 const op={type:'replace_gem_group',groupIndex:2,gems:[{name:'Fireball',level:10,quality:5,enabled:true},{name:'Added Lightning Damage',level:1,quality:0,enabled:false}]};
 const other={index:1,gems:[{name:'Arc'}]},prior={index:2,slot:'Body Armour',enabled:true,gems:[{name:'Arc'}]};
 const before={groups:[other,prior]},target={...prior,mainActiveSkill:1,skills:['Fireball'],gems:op.gems.map((g,i)=>({...g,index:i+1,qualityId:'Default'}))};
 const after={groups:[other,target],mainSocketGroup:2,calcsSkillNumber:2,effectiveMainSkill:{name:'Fireball'}};
 assert.equal(assertGemGroupReplacement(before,after,op),target);
 for(const bad of [{...target,gems:target.gems.slice(0,1)},{...target,slot:'Helmet'},{...target,gems:[target.gems[0],{...target.gems[1],enabled:true}]}])assert.throws(()=>assertGemGroupReplacement(before,{...after,groups:[other,bad]},op),/LAB_GEM_READBACK_MISMATCH/);
 assert.throws(()=>assertGemGroupReplacement(before,{...after,groups:[{...other,gems:[]},target]},op),/LAB_GEM_UNRELATED_GROUP_CHANGE/);
 assert.throws(()=>assertGemGroupReplacement(before,{...after,effectiveMainSkill:{name:'Arc'}},op),/LAB_GEM_MAIN_SKILL_MISMATCH/);
});

test('gem boundary catches unintended passive or mastery changes',()=>{
 const before={treeVersion:'3_30',classId:3,ascendClassId:2,secondaryAscendClassId:0,nodes:[1,2,3],masteryEffects:{2:10,3:20}};
 assert.doesNotThrow(()=>assertTreeUnchanged(before,{...before,nodes:[3,1,2],masteryEffects:{3:20,2:10}}));
 for(const after of [{...before,nodes:[1,2,4]},{...before,nodes:[1,2,2]},{...before,masteryEffects:{2:11,3:20}},{...before,secondaryAscendClassId:1}])assert.throws(()=>assertTreeUnchanged(before,after),/TREE_UNREQUESTED_CHANGE/);
});

test('cluster allocation readback proves exact graph and paid point delta',()=>{
 const node={id:65536,name:'Life',type:'Normal',allocated:false,links:[123],stats:['4% increased maximum Life']};
 const g={socketNodeId:123,baseName:'Small Cluster Jewel',size:'Small',nodes:[node]};
 const op={socketNodeId:123,nodeIds:[65536]};
 const before={treeVersion:'3_30',classId:3,ascendClassId:0,secondaryAscendClassId:0,nodes:[1,123],masteryEffects:{},pointUsage:{normal:1,ascendancy:0,secondary:0,sockets:1,extra:0}};
 const after={...before,nodes:[1,123,65536],pointUsage:{...before.pointUsage,normal:2}};
 const observed=[{...g,nodes:[{...node,allocated:true}]}];
 assert.doesNotThrow(()=>assertClusterAllocation(before,after,[g],observed,op,90,90));
 const refund={...op,type:'refund_cluster'};
 assert.doesNotThrow(()=>assertClusterAllocation(after,before,observed,[g],refund,90,90));
 assert.throws(()=>assertClusterAllocation(after,{...before,pointUsage:after.pointUsage},observed,[g],refund,90,90),/LAB_CLUSTER_ALLOCATION_READBACK/);
 assert.throws(()=>assertClusterAllocation(after,before,observed,observed,refund,90,90),/LAB_CLUSTER_ALLOCATION_READBACK/);
 assert.throws(()=>assertClusterAllocation(before,{...after,nodes:[1,123,65536,65537]},[g],observed,op,90,90),/TREE_UNREQUESTED_CHANGE/);
 for(const [tree,graphs] of [[{...after,pointUsage:before.pointUsage},observed],[after,[g]],[after,[{...g,nodes:[{...node,allocated:true,stats:['5% increased maximum Life']}]}]]])assert.throws(()=>assertClusterAllocation(before,tree,[g],graphs,op,90,90),/LAB_CLUSTER_ALLOCATION_READBACK/);
 assert.throws(()=>assertClusterAllocation(before,{...after,masteryEffects:{123:1}},[g],observed,op,90,90),/TREE_UNREQUESTED_CHANGE/);
 assert.throws(()=>assertClusterAllocation(before,{...after,masteryEffects:{999:1}},[g],observed,op,90,90),/LAB_CLUSTER_ALLOCATION_READBACK/);
 assert.throws(()=>assertClusterAllocation({...before,pointUsage:{...before.pointUsage,normal:23}},{...after,pointUsage:{...after.pointUsage,normal:24}},[g],observed,op,1,1),/LAB_TREE_OVER_BUDGET/);
});

test('nested cluster graph adds only the reciprocal parent edge',()=>{
 const socket={id:234,type:'Socket',allocated:true,links:[65536]},entrance={id:65536,type:'Normal',allocated:true,links:[123,234]};
 const parent={socketNodeId:123,baseName:'Large Cluster Jewel',size:'Large',nodes:[socket,entrance]};
 const child={socketNodeId:234,baseName:'Small Cluster Jewel',size:'Small',nodes:[{id:65568,type:'Normal',allocated:false,links:[234,65572]},{id:65572,type:'Normal',allocated:false,links:[65568]}]};
 const linked={...parent,nodes:[{...socket,links:[65536,65568]},entrance]};
 const op={parentSocketNodeId:123,socketNodeId:234};
 assert.equal(assertNestedClusterInstall([parent],[linked,child],op,child.baseName),child);
 assert.equal(assertRemovedCluster([linked,child],[parent],op),parent);
 assert.equal(assertRemovedCluster([child],[],op),null);
 assert.throws(()=>assertRemovedCluster([linked,child],[linked],op),/LAB_CLUSTER_GRAPH_READBACK_MISMATCH/);
 assert.throws(()=>assertRemovedCluster([{...child,nodes:[{...child.nodes[0],allocated:true},child.nodes[1]]}],[],op),/LAB_CLUSTER_GRAPH_READBACK_MISMATCH/);
 for(const bad of [[parent,child],[linked,{...child,nodes:[{...child.nodes[0],allocated:true},child.nodes[1]]}],[linked,{...child,nodes:[{...child.nodes[0],links:[234,999]},child.nodes[1]]}],[{...linked,nodes:[linked.nodes[0],{...entrance,allocated:false}]},child]])assert.throws(()=>assertNestedClusterInstall([parent],bad,op,child.baseName),/LAB_CLUSTER_GRAPH_READBACK_MISMATCH/);
});

test('atomic cluster replacement requires exact paid leaf set and a new unallocated graph',()=>{
 const node={id:65536,type:'Normal',allocated:true,links:[123]},socket={id:234,type:'Socket',allocated:false,links:[65536]};
 const graph={socketNodeId:123,baseName:'Large Cluster Jewel',size:'Large',nodes:[node,socket]};
 const tree={nodes:[123,65536]},op={socketNodeId:123,refundNodeIds:[65536]};
 assert.equal(assertClusterReplacementRequest(tree,[graph],[],op),null);
 for(const bad of [{...op,refundNodeIds:[]},{...op,refundNodeIds:[65536,234]}])assert.throws(()=>assertClusterReplacementRequest(tree,[graph],[],bad),/LAB_CLUSTER_REPLACE_REQUIRES_EXACT_LEAF_REFUND/);
 assert.throws(()=>assertClusterReplacementRequest(tree,[graph],[{slot:'Jewel 234',id:9}],op),/LAB_CLUSTER_REPLACE_REQUIRES_EXACT_LEAF_REFUND/);
 const next={...graph,nodes:[{...node,allocated:false}]};
 assert.equal(assertNewClusterGraph([], [next],op,graph.baseName),next);
 assert.throws(()=>assertNewClusterGraph([], [graph],op,graph.baseName),/LAB_CLUSTER_GRAPH_READBACK_MISMATCH/);
});

test('unequip readback is exact, not a missing or hidden slot or collateral removal',()=>{
 const item={slot:'Weapon 2',id:1,shown:true,canonicalRaw:'claw'},other={slot:'Weapon 1',id:2,shown:true,canonicalRaw:'main'};
 const empty={slot:'Weapon 2',id:0,shown:true};
 assert.doesNotThrow(()=>assertUnequipReadback([item,other],[empty,other],item.slot));
 for(const target of [[],[item],[{...empty,id:null}],[empty,empty]])assert.throws(()=>assertUnequipReadback([item,other],[...target,other],item.slot),/ITEM_READBACK_MISMATCH/);
 assert.throws(()=>assertUnequipReadback([{...item,shown:false},other],[empty,other],item.slot),/ITEM_READBACK_MISMATCH/);
 assert.throws(()=>assertUnequipReadback([item,other],[empty,{...other,id:0}],item.slot),/ITEM_UNREQUESTED_SLOT_CHANGE/);
});

test('auxiliary gem group edit preserves main and all unrelated groups',()=>{
 const main={index:1,skills:['Fireball']};
 const before={mainSocketGroup:1,calcsSkillNumber:1,effectiveMainSkill:{name:'Fireball'},groups:[main]};
 const gem={name:'Determination',level:1,quality:0,enabled:true};
 const op={mode:'create',groupIndex:2,slot:'Helmet',gems:[gem]};
 const group={index:2,slot:'Helmet',label:'',enabled:true,includeInFullDPS:false,mainActiveSkill:1,skills:['Determination'],gems:[{...gem,index:1,qualityId:'Default'}]};
 const after={...before,groups:[main,group]};
 assert.equal(assertAuxGroupEdit(before,after,op),group);
 assert.equal(assertAuxGroupEdit(after,before,{mode:'remove',groupIndex:2}),null);
 assert.equal(assertAuxGroupEdit(after,after,{mode:'replace',groupIndex:2,gems:[gem]}),group);
 assert.throws(()=>assertAuxGroupEdit(before,after,{...op,groupIndex:1}),/LAB_GEM_AUX_SELECTED/);
 assert.throws(()=>assertAuxGroupEdit(before,{...after,mainSocketGroup:2},op),/LAB_GEM_MAIN_SKILL_MISMATCH/);
 assert.throws(()=>assertAuxGroupEdit(before,{...after,groups:[{...main,skills:['Arc']},group]},op),/LAB_GEM_UNRELATED_GROUP_CHANGE/);
 assert.throws(()=>assertAuxGroupEdit(before,{...after,groups:[main,{...group,gems:[]}]},op),/LAB_GEM_READBACK_MISMATCH/);
});

test('main selection proves exact skill and part in MAIN and CALCS',()=>{
 const group={index:1,mainActiveSkill:1,skills:['Ice Spear'],gems:[]};
 const option={groupIndex:1,skillIndex:1,name:'Ice Spear',selectable:true,parts:[{index:1,name:'First Form'},{index:2,name:'Second Form'}]};
 const before={groups:[group],selectionOptions:[option]};
 const op={groupIndex:1,skillIndex:1,expectedName:'Ice Spear',skillPart:2};
 const after={groups:[group],mainSocketGroup:1,calcsSkillNumber:1,effectiveMainSkill:{name:'Ice Spear',part:2,partName:'Second Form'},effectiveCalcsSkill:{name:'Ice Spear',part:2,skillIndex:1}};
 assert.equal(assertMainSkillSelection(before,after,op),after.effectiveMainSkill);
 assert.throws(()=>assertMainSkillSelection(before,after,{...op,skillPart:3}),/LAB_SKILL_PART_INVALID/);
 assert.throws(()=>assertMainSkillSelection(before,after,{...op,expectedName:'Arc'}),/LAB_SKILL_SELECTION_INVALID/);
 assert.throws(()=>assertMainSkillSelection(before,{...after,effectiveCalcsSkill:{...after.effectiveCalcsSkill,part:1}},op),/LAB_SKILL_SELECTION_READBACK/);
 assert.throws(()=>assertMainSkillSelection(before,{...after,effectiveMainSkill:{...after.effectiveMainSkill,partName:'First Form'}},op),/LAB_SKILL_SELECTION_READBACK/);
 assert.throws(()=>assertMainSkillSelection(before,{...after,groups:[{...group,gems:[{name:'Arc'}]}]},op),/LAB_SKILL_SELECTION_READBACK/);
});
