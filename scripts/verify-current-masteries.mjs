// Test-only synthetic 3.30 fixture derived from the pinned engine's own paths.
// The probe is installed only in a separate disposable adapter; the actual
// mutation and readback use the normal production adapter.
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {prepareAdapter} from '../src/adapter.mjs';
import {masterySelections} from '../src/measurement.mjs';
import {simulatePinnedXml} from '../src/simulation.mjs';
import {assertPobXml} from '../src/guards.mjs';
import {inspectPinnedXml} from '../src/read-engine.mjs';
import {LIFE_ARMOUR_EFFECT} from '../src/mastery-audit.mjs';
import {deflateSync} from 'node:zlib';
import {assertComparableBaseline} from '../src/baseline-context.mjs';
import {numericFields} from '../src/read-engine.mjs';
import {Lab} from '../src/lab.mjs';
import {measureInactiveMasteryAlternatives} from '../src/optimizer-batch.mjs';

const upstream=process.env.POBLAB_UPSTREAM_ROOT;
assert.ok(upstream&&process.env.POB_PATH&&process.env.POB_CMD&&process.env.LUA_INIT);
assert.equal(process.env.POE_TRADE_ENABLED,'false');
const root=await mkdtemp(join(tmpdir(),'pob-mastery-fixture-'));
const generator=join(root,'generator'),normal=join(root,'normal');
const {PoBLuaApiClient}=await import(pathToFileURL(join(upstream,'build','pobLuaBridge.js')).href);
const config={upstreamRoot:upstream,pobPath:process.env.POB_PATH,pobCmd:process.env.POB_CMD,compatLoader:process.env.LUA_INIT.replace(/^@/,'')};
const marker='function M.get_mastery_options()';
const probe=marker+"\n  do\n    local candidates = {}\n    for id, node in pairs(build.spec.nodes) do\n      if node.type == \"Mastery\" and node.path and #node.path <= 25 and node.masteryEffects then\n        local path, effects, valid, lifeArmourEffect = {}, {}, true, nil\n        for _, p in ipairs(node.path) do\n          if (p.type == \"Mastery\" and p.id ~= id) or p.ascendancyName then valid = false end\n          table.insert(path, p.id)\n        end\n        for _, e in ipairs(node.masteryEffects) do\n          if type(e.effect) == \"number\" and e.effect > 0 and e.effect < 65536 then\n            table.insert(effects, e.effect)\n            if e.stats and #e.stats == 1 and e.stats[1]:lower() == \"15% increased maximum life if there are no life modifiers on equipped body armour\" then lifeArmourEffect = e.effect end\n          end\n        end\n        if valid and #effects >= 2 then\n          table.sort(effects)\n          table.insert(candidates, {nodeId=id, nodeName=node.name, path=path, effects=effects, lifeArmourEffect=lifeArmourEffect})\n        end\n      end\n    end\n    table.sort(candidates, function(a,b) if #a.path == #b.path then return a.nodeId < b.nodeId end return #a.path < #b.path end)\n    return {masteries=candidates}\n  end\n";
let client;
try{
 await mkdir(generator);await mkdir(normal);
 const entry=await prepareAdapter(upstream,generator);
 const ops=join(generator,'pob-lab-adapter','pob_ops.lua');
 const original=await readFile(ops,'utf8');
 assert.equal(original.split(marker).length,2,'Pinned mastery fixture probe marker changed');
 await writeFile(ops,original.replace(marker,probe),'utf8');
 client=new PoBLuaApiClient({cwd:config.pobPath,cmd:config.pobCmd,args:[entry],env:{POE_TRADE_ENABLED:'false',POB_API_STDIO:'0',POB_DIRECTORY:generator,LUA_INIT:process.env.LUA_INIT},timeoutMs:90000});
 await client.start();
 await client.newBuild({className:'Witch',ascendancy:'Occultist'});
 await client.setLevel(90);
 const baseline=await client.getTree();
 assert.equal(baseline.treeVersion,'3_30');
 const baseXml=assertPobXml(await client.exportBuildXml());
 const choices=(await client.getMasteryOptions()).masteries;
 assert.ok(Array.isArray(choices)&&choices.length>=2,'No real path-backed mastery fixture candidates');
 const first=choices[0];
 const second=choices.find(x=>x.nodeId!==first.nodeId&&x.nodeName!==first.nodeName&&x.effects.some(e=>!first.effects.includes(e)));
 assert.ok(second,'Must exercise two different mastery selections');
 const oldEffect=first.effects[0],newEffect=first.effects.find(e=>e!==oldEffect);
 const otherEffect=second.effects.find(e=>!first.effects.includes(e));
 assert.ok(newEffect&&otherEffect);
 const allocated=[...new Set([...first.path,first.nodeId,...second.path,second.nodeId])].filter(id=>!baseline.nodes.includes(id));
 // Grow a real connected ordinary tree from the engine-derived mastery paths.
 // Strip terminal masteries unless explicitly selected. No generated IDs.
 const target=new Set([...baseline.nodes,...first.path,first.nodeId]);
 for(const c of choices){
  const next=new Set([...target,...c.path.filter(id=>id!==c.nodeId)]);
  if(next.size<=90)for(const id of next)target.add(id);
  if([...target].filter(id=>!baseline.nodes.includes(id)).length>45)break;
 }
 assert.ok([...target].filter(id=>!baseline.nodes.includes(id)).length>40,'Need a genuine >40-node respec');
 const replaceOp={type:'replace_tree',treeVersion:'3_30',nodes:[...target].sort((a,b)=>a-b),masteries:[{nodeId:first.nodeId,effectId:newEffect}]};
 const disconnected=choices.find(c=>c.path.filter(id=>!baseline.nodes.includes(id)).length>=3);
 assert.ok(disconnected,'Need a real remote mastery for disconnected negative');
 const expected={[first.nodeId]:oldEffect,[second.nodeId]:otherEffect};
 const generated=await client.updateTreeDelta({addNodes:allocated,masteryEffects:expected});
 assert.ok(!generated.droppedNodes?.length,'Real path nodes must allocate');
 assert.deepEqual(masterySelections(generated.tree),expected);
 assert.ok(generated.tree.nodes.includes(first.nodeId)&&generated.tree.nodes.includes(second.nodeId));
 const xml=assertPobXml(await client.exportBuildXml());
 // Independently construct a path-backed Life mastery fixture from actual
 // current-tree effect text, not a hard-coded passive/effect id.
 const lifeChoice=choices.find(c=>Number.isInteger(c.lifeArmourEffect));
 assert.ok(lifeChoice,'No current-tree path for exact Life Armour mastery');
 await client.loadBuildXml(baseXml,'Public Life mastery fixture');
 const lifeNodes=[...new Set([...lifeChoice.path,lifeChoice.nodeId])].filter(id=>!baseline.nodes.includes(id));
 const lifeGenerated=await client.updateTreeDelta({addNodes:lifeNodes,masteryEffects:{[lifeChoice.nodeId]:lifeChoice.lifeArmourEffect}});
 assert.ok(!lifeGenerated.droppedNodes?.length);
 assert.deepEqual(masterySelections(lifeGenerated.tree),{[lifeChoice.nodeId]:lifeChoice.lifeArmourEffect});
 // Explicit calculated skill makes this current-tree fixture comparable
 // under the same strict batch context contract as ordinary saved builds.
 await client.createSocketGroup({label:'Synthetic mastery skill',slot:'Body Armour'});
 const lifeGroup=(await client.getSkills()).groups.length;
 await client.addGem({groupIndex:lifeGroup,gemName:'Arc',level:1,quality:0});
 await client.setMainSelection({mainSocketGroup:lifeGroup,mainActiveSkill:1});
 const lifeXml=assertPobXml(await client.exportBuildXml());
 await client.stop();client=null;
 // Real connected normal-passive path selected by the pinned tree engine.
 const normalPath=first.path.filter(id=>id!==first.nodeId&&!baseline.nodes.includes(id));
 assert.ok(normalPath.length>0&&normalPath.length<=40);
 const added=await simulatePinnedXml({xml:baseXml,config,scratchDir:normal,captureXml:true,changes:[{type:'update_tree_delta',addNodes:normalPath,removeNodes:[]}]});
 assert.deepEqual(added.evidence[0].added,[...normalPath].sort((a,b)=>a-b));
 assert.deepEqual(added.evidence[0].unexpectedAdded,[]);
 const removed=await simulatePinnedXml({xml:added._internal_export_xml,config,scratchDir:normal,captureXml:true,changes:[{type:'update_tree_delta',addNodes:[],removeNodes:normalPath}]});
 assert.deepEqual(removed.evidence[0].removed,[...normalPath].sort((a,b)=>a-b));
 assert.deepEqual(removed.evidence[0].unexpectedRemoved,[]);
 assert.equal(removed.export_verification.status,'REIMPORT_VERIFIED_INDEPENDENT_HEADLESS');
 console.log('REAL_EXACT_TREE_DELTA_ADD_REMOVE_REIMPORT_PASSED');
 // Normal adapter path query, independent of the generator's test-only probe.
 const pathResult=await inspectPinnedXml({xml:baseXml,sourceName:'public-current-tree.xml',config,scratchDir:normal,query:{tree_paths:[first.nodeId,normalPath[0]]}});
 const [masteryPath,normalNodePath]=pathResult.research.tree_paths.paths;
 assert.equal(masteryPath.nodeId,first.nodeId);assert.equal(masteryPath.status,'ENGINE_PATH_OBSERVED');
 assert.equal(masteryPath.requires_mastery_selection,true);assert.ok(masteryPath.point_cost>0&&masteryPath.required_node_ids.includes(first.nodeId));
 assert.equal(masteryPath.path_node_ids[0],first.nodeId);
 assert.equal(normalNodePath.status,'ENGINE_PATH_OBSERVED');assert.equal(normalNodePath.requires_mastery_selection,false);
 const allocatedPath=await inspectPinnedXml({xml:added._internal_export_xml,sourceName:'public-allocated-tree.xml',config,scratchDir:normal,query:{tree_paths:[normalPath[0]]}});
 assert.equal(allocatedPath.research.tree_paths.paths[0].status,'ALREADY_ALLOCATED');assert.equal(allocatedPath.research.tree_paths.paths[0].point_cost,0);
 console.log('REAL_ENGINE_TREE_PATH_COST_AND_ALLOCATED_NODE_PASSED');
 const sockets=(await inspectPinnedXml({xml:baseXml,sourceName:'public-cluster-sockets.xml',config,scratchDir:normal,query:{cluster_graphs:true}})).research.cluster_graphs;
 assert.ok(sockets.outer_sockets.length>0);assert.deepEqual(sockets.graphs,[]);
 const outer=(await inspectPinnedXml({xml:baseXml,sourceName:'public-cluster-path.xml',config,scratchDir:normal,query:{tree_paths:sockets.outer_sockets.slice(0,12).map(s=>s.nodeId)}})).research.tree_paths.paths.find(p=>p.status==='ENGINE_PATH_OBSERVED'&&p.point_cost<=40);
 assert.ok(outer,'Need a reachable outer cluster socket');
 const socketBuild=await simulatePinnedXml({xml:baseXml,config,scratchDir:normal,captureXml:true,changes:[{type:'update_tree_delta',addNodes:outer.required_node_ids,removeNodes:[]}]});
 const allocatedSocket=(await inspectPinnedXml({xml:socketBuild._internal_export_xml,sourceName:'public-allocated-cluster-socket.xml',config,scratchDir:normal,query:{cluster_graphs:true}})).research.cluster_graphs;
 assert.equal(allocatedSocket.outer_sockets.find(s=>s.nodeId===outer.nodeId).allocated,true);
 assert.equal(allocatedSocket.outer_sockets.find(s=>s.nodeId===outer.nodeId).occupied,false);
 console.log('REAL_CLUSTER_SOCKET_DISCOVERY_AND_PATH_PASSED');
 const clusterOp={type:'equip_cluster',socketNodeId:outer.nodeId,item_text:['Rarity: NORMAL','Small Cluster Jewel','Item Level: 84','Implicits: 2','Adds 2 Passive Skills (enchant)','Added Small Passive Skills grant: 4% increased maximum Life (enchant)'].join('\n')};
 await assert.rejects(()=>simulatePinnedXml({xml:baseXml,config,scratchDir:normal,changes:[clusterOp]}),/LAB_CLUSTER_SOCKET_NOT_EMPTY_ALLOCATED_OUTER/);
 const installed=await simulatePinnedXml({xml:socketBuild._internal_export_xml,config,scratchDir:normal,captureXml:true,changes:[clusterOp]});
 assert.equal(installed.status,'MEASURED_PRIVATE_COPY');
 assert.deepEqual(installed.tree_diff,{added:[],removed:[]});
 const graph=installed.evidence[0].graph;
 assert.equal(graph.socketNodeId,outer.nodeId);assert.equal(graph.nodes.length,2);
 assert.ok(graph.nodes.every(n=>n.allocated===false&&n.stats.includes('4% increased maximum Life')));
 assert.equal(installed.export_verification.status,'REIMPORT_VERIFIED_INDEPENDENT_HEADLESS');
 const reopened=(await inspectPinnedXml({xml:installed._internal_export_xml,sourceName:'public-installed-cluster.xml',config,scratchDir:normal,query:{cluster_graphs:true}})).research.cluster_graphs;
 assert.deepEqual(reopened.graphs,[graph]);
 assert.equal(reopened.outer_sockets.find(s=>s.nodeId===outer.nodeId).occupied,true);
 await assert.rejects(()=>simulatePinnedXml({xml:installed._internal_export_xml,config,scratchDir:normal,changes:[clusterOp]}),/LAB_CLUSTER_SOCKET_NOT_EMPTY_ALLOCATED_OUTER/);
 await assert.rejects(()=>simulatePinnedXml({xml:socketBuild._internal_export_xml,config,scratchDir:normal,changes:[{...clusterOp,item_text:'Rarity: NORMAL\nCobalt Jewel'}]}),/LAB_CLUSTER_ITEM_INVALID/);
 console.log('REAL_CLUSTER_INSTALL_GRAPH_AND_REIMPORT_PASSED');
 // Current graph token binds the exact installed item and generated graph.
 const token=installed.evidence[0].graph_sha256;
 assert.equal(reopened.graph_tokens[outer.nodeId],token);
 const entrance=graph.nodes.find(n=>n.links.includes(outer.nodeId));
 const far=graph.nodes.find(n=>n.id!==entrance?.id);
 assert.ok(entrance&&far&&!far.links.includes(outer.nodeId));
 const alloc={type:'allocate_cluster',socketNodeId:outer.nodeId,graph_sha256:token,nodeIds:[far.id,entrance.id]};
 await assert.rejects(()=>simulatePinnedXml({xml:installed._internal_export_xml,config,scratchDir:normal,changes:[{...alloc,nodeIds:[far.id]}]}),/LAB_CLUSTER_DISCONNECTED/);
 await assert.rejects(()=>simulatePinnedXml({xml:installed._internal_export_xml,config,scratchDir:normal,changes:[{...alloc,graph_sha256:'0'.repeat(64)}]}),/LAB_CLUSTER_GRAPH_STALE/);
 await assert.rejects(()=>simulatePinnedXml({xml:installed._internal_export_xml,config,scratchDir:normal,changes:[{...alloc,nodeIds:[outer.nodeId]}]}),/LAB_CLUSTER_ALLOCATION_INVALID/);
 const allocatedCluster=await simulatePinnedXml({xml:installed._internal_export_xml,config,scratchDir:normal,captureXml:true,changes:[alloc]});
 assert.deepEqual(allocatedCluster.tree_diff.added,[...alloc.nodeIds].sort((a,b)=>a-b));
 assert.equal(allocatedCluster.point_budget_after.normal_used,allocatedCluster.point_budget_before.normal_used+2);
 assert.ok(allocatedCluster.candidate.Life>allocatedCluster.baseline.Life);
 assert.ok(allocatedCluster.evidence[0].graph.nodes.every(n=>n.allocated));
 assert.equal(allocatedCluster.export_verification.status,'REIMPORT_VERIFIED_INDEPENDENT_HEADLESS');
 const freshCluster=(await inspectPinnedXml({xml:allocatedCluster._internal_export_xml,sourceName:'public-allocated-cluster.xml',config,scratchDir:normal,query:{cluster_graphs:true}})).research.cluster_graphs;
 assert.equal(freshCluster.graph_tokens[outer.nodeId],allocatedCluster.evidence[0].graph_sha256);
 assert.notEqual(freshCluster.graph_tokens[outer.nodeId],token);
 await assert.rejects(()=>simulatePinnedXml({xml:allocatedCluster._internal_export_xml,config,scratchDir:normal,changes:[alloc]}),/LAB_CLUSTER_GRAPH_STALE/);
 const clusterDir=join(root,'cluster-source');await mkdir(clusterDir);
 const clusterFile=join(clusterDir,'Synthetic.xml');await writeFile(clusterFile,installed._internal_export_xml,{flag:'wx'});
 const clusterLab=new Lab({...config,buildsDir:clusterDir,readOnlyBridge:true,experimentsEnabled:true,importsEnabled:true});
 await assert.rejects(()=>clusterLab.simulateCandidate('Synthetic.xml',[{...alloc,nodeIds:[far.id]}]),/LAB_CLUSTER_DISCONNECTED/);
 assert.equal(await readFile(clusterFile,'utf8'),installed._internal_export_xml);
 console.log('REAL_CLUSTER_EXACT_PAID_ALLOCATION_AND_REIMPORT_PASSED');
 // Refund only the requested connected leaf; an entrance refund alone
 // must not silently remove its dependent paid node.
 const refund={type:'refund_cluster',socketNodeId:outer.nodeId,graph_sha256:allocatedCluster.evidence[0].graph_sha256,nodeIds:[far.id]};
 await assert.rejects(()=>simulatePinnedXml({xml:allocatedCluster._internal_export_xml,config,scratchDir:normal,changes:[{...refund,nodeIds:[entrance.id]}]}),/LAB_CLUSTER_REFUND_DEPENDENCY/);
 await assert.rejects(()=>simulatePinnedXml({xml:allocatedCluster._internal_export_xml,config,scratchDir:normal,changes:[{...refund,graph_sha256:token}]}),/LAB_CLUSTER_GRAPH_STALE/);
 const refunded=await simulatePinnedXml({xml:allocatedCluster._internal_export_xml,config,scratchDir:normal,captureXml:true,changes:[refund]});
 assert.deepEqual(refunded.tree_diff,{added:[],removed:[far.id]});
 assert.equal(refunded.point_budget_after.normal_used,refunded.point_budget_before.normal_used-1);
 assert.ok(refunded.candidate.Life<refunded.baseline.Life);
 assert.equal(refunded.export_verification.status,'REIMPORT_VERIFIED_INDEPENDENT_HEADLESS');
 const refundedAll=await simulatePinnedXml({xml:allocatedCluster._internal_export_xml,config,scratchDir:normal,captureXml:true,changes:[{...refund,nodeIds:[entrance.id,far.id]}]});
 assert.deepEqual(refundedAll.evidence[0].graph,graph);
 assert.equal(refundedAll.evidence[0].graph_sha256,token);
 assert.equal(refundedAll.point_budget_after.normal_used,refundedAll.point_budget_before.normal_used-2);
 assert.equal(refundedAll.export_verification.status,'REIMPORT_VERIFIED_INDEPENDENT_HEADLESS');
 console.log('REAL_CLUSTER_EXACT_REFUND_AND_REIMPORT_PASSED');
 const remove={type:'remove_cluster',socketNodeId:outer.nodeId,graph_sha256:token};
 await assert.rejects(()=>simulatePinnedXml({xml:allocatedCluster._internal_export_xml,config,scratchDir:normal,changes:[{...remove,graph_sha256:allocatedCluster.evidence[0].graph_sha256}]}),/LAB_CLUSTER_REMOVE_REQUIRES_EMPTY_GRAPH/);
 const removedCluster=await simulatePinnedXml({xml:refundedAll._internal_export_xml,config,scratchDir:normal,captureXml:true,changes:[remove]});
 assert.deepEqual(removedCluster.tree_diff,{added:[],removed:[]});
 assert.equal(removedCluster.export_verification.status,'REIMPORT_VERIFIED_INDEPENDENT_HEADLESS');
 const emptyCluster=(await inspectPinnedXml({xml:removedCluster._internal_export_xml,sourceName:'public-removed-cluster.xml',config,scratchDir:normal,query:{cluster_graphs:true}})).research.cluster_graphs;
 assert.deepEqual(emptyCluster.graphs,[]);
 assert.equal(emptyCluster.outer_sockets.find(s=>s.nodeId===outer.nodeId).occupied,false);
 const reinstalled=await simulatePinnedXml({xml:removedCluster._internal_export_xml,config,scratchDir:normal,captureXml:true,changes:[clusterOp]});
 assert.deepEqual(reinstalled.evidence[0].graph,graph);
 assert.equal(reinstalled.evidence[0].graph_sha256,token);
 console.log('REAL_CLUSTER_REMOVE_AND_REINSTALL_REIMPORT_PASSED');
 const threeLife={...clusterOp,item_text:clusterOp.item_text.replace('Adds 2 Passive Skills','Adds 3 Passive Skills')};
 const replace={type:'replace_cluster',socketNodeId:outer.nodeId,graph_sha256:allocatedCluster.evidence[0].graph_sha256,refundNodeIds:alloc.nodeIds,item_text:threeLife.item_text};
 await assert.rejects(()=>simulatePinnedXml({xml:allocatedCluster._internal_export_xml,config,scratchDir:normal,changes:[{...replace,refundNodeIds:[far.id]}]}),/LAB_CLUSTER_REPLACE_REQUIRES_EXACT_LEAF_REFUND/);
 await assert.rejects(()=>simulatePinnedXml({xml:allocatedCluster._internal_export_xml,config,scratchDir:normal,changes:[{...replace,graph_sha256:token}]}),/LAB_CLUSTER_GRAPH_STALE/);
 const replaced=await simulatePinnedXml({xml:allocatedCluster._internal_export_xml,config,scratchDir:normal,captureXml:true,changes:[replace]});
 const replaceControl=await simulatePinnedXml({xml:removedCluster._internal_export_xml,config,scratchDir:normal,captureXml:true,changes:[threeLife]});
 assert.deepEqual(replaced.evidence[0].graph,replaceControl.evidence[0].graph);
 assert.equal(replaced.evidence[0].graph.nodes.length,3);
 assert.equal(replaced.evidence[0].graph_sha256,replaceControl.evidence[0].graph_sha256);
 assert.deepEqual(replaced.tree_diff,{added:[],removed:[...alloc.nodeIds].sort((a,b)=>a-b)});
 assert.deepEqual(replaced.candidate,replaceControl.candidate);
 assert.equal(replaced.export_verification.status,'REIMPORT_VERIFIED_INDEPENDENT_HEADLESS');
 const invalidCluster={...replace,item_text:'Rarity: NORMAL\nSmall Cluster Jewel'};
 await assert.rejects(()=>simulatePinnedXml({xml:allocatedCluster._internal_export_xml,config,scratchDir:normal,changes:[invalidCluster]}),/LAB_CLUSTER_GRAPH_READBACK_MISMATCH|ITEM_SLOT_INCOMPATIBLE|ENGINE_BATCH_FAILED/);
 console.log('REAL_ATOMIC_CLUSTER_REPLACEMENT_AND_REIMPORT_PASSED');
 // Real nested graph: install a large cluster, pay for its socket and
 // insert a small cluster in that exact empty allocated socket.
 const largeOp={...clusterOp,item_text:['Rarity: NORMAL','Large Cluster Jewel','Item Level: 84','Implicits: 3','Adds 8 Passive Skills (enchant)','1 Added Passive Skill is a Jewel Socket (enchant)','Added Small Passive Skills grant: 12% increased Attack Damage while holding a Shield (enchant)'].join('\n')};
 const largeCluster=await simulatePinnedXml({xml:socketBuild._internal_export_xml,config,scratchDir:normal,captureXml:true,changes:[largeOp]});
 const largeGraph=largeCluster.evidence[0].graph;
 const nestedSocket=largeGraph.nodes.find(n=>n.type==='Socket');
 assert.ok(nestedSocket&&!nestedSocket.allocated);
 const nested={type:'equip_nested_cluster',parentSocketNodeId:outer.nodeId,socketNodeId:nestedSocket.id,graph_sha256:largeCluster.evidence[0].graph_sha256,item_text:clusterOp.item_text};
 await assert.rejects(()=>simulatePinnedXml({xml:largeCluster._internal_export_xml,config,scratchDir:normal,changes:[nested]}),/LAB_CLUSTER_NESTED_SOCKET_NOT_EMPTY_ALLOCATED/);
 const payLarge={type:'allocate_cluster',socketNodeId:outer.nodeId,graph_sha256:largeCluster.evidence[0].graph_sha256,nodeIds:largeGraph.nodes.filter(n=>['Normal','Notable','Socket'].includes(n.type)).map(n=>n.id)};
 assert.equal(payLarge.nodeIds.length,8);
 const paidLarge=await simulatePinnedXml({xml:largeCluster._internal_export_xml,config,scratchDir:normal,captureXml:true,changes:[payLarge]});
 const readyNested={...nested,graph_sha256:paidLarge.evidence[0].graph_sha256};
 await assert.rejects(()=>simulatePinnedXml({xml:paidLarge._internal_export_xml,config,scratchDir:normal,changes:[nested]}),/LAB_CLUSTER_GRAPH_STALE/);
 await assert.rejects(()=>simulatePinnedXml({xml:paidLarge._internal_export_xml,config,scratchDir:normal,changes:[{...readyNested,item_text:largeOp.item_text}]}),/LAB_CLUSTER_ITEM_INVALID/);
 const nestedResult=await simulatePinnedXml({xml:paidLarge._internal_export_xml,config,scratchDir:normal,captureXml:true,changes:[readyNested]});
 assert.deepEqual(nestedResult.tree_diff,{added:[],removed:[]});
 const child=nestedResult.evidence[0].graph;
 assert.equal(child.socketNodeId,nestedSocket.id);assert.equal(child.nodes.length,2);
 assert.equal(nestedResult.export_verification.status,'REIMPORT_VERIFIED_INDEPENDENT_HEADLESS');
 const nestedInspect=(await inspectPinnedXml({xml:nestedResult._internal_export_xml,sourceName:'public-nested-cluster.xml',config,scratchDir:normal,query:{cluster_graphs:true}})).research.cluster_graphs;
 assert.equal(nestedInspect.graphs.length,2);
 assert.equal(nestedInspect.graph_tokens[nestedSocket.id],nestedResult.evidence[0].graph_sha256);
 assert.equal(nestedInspect.graph_tokens[outer.nodeId],nestedResult.evidence[0].parent_graph_sha256);
 await assert.rejects(()=>simulatePinnedXml({xml:nestedResult._internal_export_xml,config,scratchDir:normal,changes:[{...readyNested,graph_sha256:nestedResult.evidence[0].parent_graph_sha256}]}),/LAB_CLUSTER_NESTED_SOCKET_NOT_EMPTY_ALLOCATED/);
 const payChild={type:'allocate_cluster',socketNodeId:nestedSocket.id,graph_sha256:nestedResult.evidence[0].graph_sha256,nodeIds:child.nodes.map(n=>n.id)};
 const paidChild=await simulatePinnedXml({xml:nestedResult._internal_export_xml,config,scratchDir:normal,captureXml:true,changes:[payChild]});
 assert.equal(paidChild.point_budget_after.normal_used,paidChild.point_budget_before.normal_used+2);
 assert.ok(paidChild.candidate.Life>paidChild.baseline.Life);
 assert.equal(paidChild.export_verification.status,'REIMPORT_VERIFIED_INDEPENDENT_HEADLESS');
 console.log('REAL_NESTED_CLUSTER_INSTALL_PAID_ALLOCATION_AND_REIMPORT_PASSED');
 const clearChild=await simulatePinnedXml({xml:paidChild._internal_export_xml,config,scratchDir:normal,captureXml:true,changes:[{...payChild,type:'refund_cluster',graph_sha256:paidChild.evidence[0].graph_sha256}]});
 const removeChild=await simulatePinnedXml({xml:clearChild._internal_export_xml,config,scratchDir:normal,captureXml:true,changes:[{type:'remove_cluster',socketNodeId:nestedSocket.id,graph_sha256:clearChild.evidence[0].graph_sha256}]});
 assert.equal(removeChild.evidence[0].parent_graph_sha256,paidLarge.evidence[0].graph_sha256);
 assert.equal(removeChild.export_verification.status,'REIMPORT_VERIFIED_INDEPENDENT_HEADLESS');
 console.log('REAL_NESTED_CLUSTER_REMOVE_RESTORES_PARENT_GRAPH_PASSED');
 const large=await simulatePinnedXml({xml:baseXml,config,scratchDir:normal,captureXml:true,changes:[replaceOp]});
 assert.ok(large.evidence[0].added.length>40);
 assert.deepEqual(large.masteries_after,{[first.nodeId]:newEffect});
 assert.equal(large.point_budget_after.status,'WITHIN_UPPER_BOUND_NOT_LEGALITY');
 assert.equal(large.export_verification.status,'REIMPORT_VERIFIED_INDEPENDENT_HEADLESS');
 const reduced=await simulatePinnedXml({xml:large._internal_export_xml,config,scratchDir:normal,captureXml:true,changes:[{type:'replace_tree',treeVersion:'3_30',nodes:baseline.nodes,masteries:[]}]});
 assert.ok(reduced.evidence[0].removed.length>40);
 assert.deepEqual(reduced.masteries_after,{});
 assert.equal(reduced.export_verification.status,'REIMPORT_VERIFIED_INDEPENDENT_HEADLESS');
 await assert.rejects(()=>simulatePinnedXml({xml:baseXml,config,scratchDir:normal,changes:[{...replaceOp,masteries:[]}]}),/LAB_TREE_MASTERY_INVALID/);
 await assert.rejects(()=>simulatePinnedXml({xml:baseXml,config,scratchDir:normal,changes:[{...replaceOp,masteries:[{nodeId:first.nodeId,effectId:otherEffect}]}]}),/LAB_TREE_MASTERY_INVALID/);
 await assert.rejects(()=>simulatePinnedXml({xml:baseXml,config,scratchDir:normal,changes:[{type:'replace_tree',treeVersion:'3_30',nodes:[...baseline.nodes,disconnected.nodeId],masteries:[{nodeId:disconnected.nodeId,effectId:disconnected.effects[0]}]}]}),/LAB_TREE_DISCONNECTED/);
 const low=await simulatePinnedXml({xml:baseXml,config,scratchDir:normal,captureXml:true,changes:[{type:'set_level',level:1}]});
 await assert.rejects(()=>simulatePinnedXml({xml:low._internal_export_xml,config,scratchDir:normal,changes:[replaceOp]}),/LAB_TREE_OVER_BUDGET/);
 console.log('REAL_COMPLETE_BASE_TREE_REPLACEMENT_OVER_40_REIMPORT_PASSED');
 // Actual ordinary-tree + offhand transformation, both request orders.
 // The source is synthetic, on the current tree, and remains immutable.
 const claw=name=>['Rarity: RARE',name,'Nailed Fist','Item Level: 84','Implicits: 1','Grants 3 Life per Enemy Hit','+10 to Dexterity'].join('\n');
 const dual=await simulatePinnedXml({xml:baseXml,config,scratchDir:normal,captureXml:true,changes:[{type:'equip_item',slot:'Weapon 1',item_text:claw('Synthetic Main Claw')},{type:'equip_item',slot:'Weapon 2',item_text:claw('Synthetic Offhand Claw')}]});
 const shield={type:'equip_item',slot:'Weapon 2',item_text:['Rarity: RARE','Synthetic Shield','Splintered Tower Shield','Item Level: 84','Implicits: 0','+50 to maximum Life'].join('\n')};
 const transformed=await simulatePinnedXml({xml:dual._internal_export_xml,config,scratchDir:normal,captureXml:true,changes:[replaceOp,shield]});
 const reverse=await simulatePinnedXml({xml:dual._internal_export_xml,config,scratchDir:normal,captureXml:true,changes:[shield,replaceOp]});
 for(const candidate of [transformed,reverse]){
  assert.equal(candidate.status,'MEASURED_PRIVATE_COPY');
  assert.deepEqual(candidate.changed_slots,['Weapon 2']);
  assert.ok(candidate.tree_diff.added.length>40);
  assert.deepEqual(candidate.masteries_after,{[first.nodeId]:newEffect});
  assert.equal(candidate.evidence.find(e=>e.type==='equip_item').base,'Splintered Tower Shield');
  assert.ok(candidate.candidate.BlockChance>candidate.baseline.BlockChance);
  assert.equal(candidate.export_verification.status,'REIMPORT_VERIFIED_INDEPENDENT_HEADLESS');
 }
 assertComparableBaseline(transformed.candidate,reverse.candidate,numericFields);
 const dualDir=join(root,'dual-source');await mkdir(dualDir);
 const dualFile=join(dualDir,'Synthetic.xml');await writeFile(dualFile,dual._internal_export_xml,{flag:'wx'});
 const dualLab=new Lab({...config,buildsDir:dualDir,readOnlyBridge:true,experimentsEnabled:true,importsEnabled:true});
 const invalid={...replaceOp,masteries:[]};
 await assert.rejects(()=>dualLab.simulateCandidate('Synthetic.xml',[shield,invalid]),/LAB_TREE_MASTERY_INVALID/);
 await assert.rejects(()=>dualLab.simulateCandidate('Synthetic.xml',[replaceOp,{...shield,slot:'Ring 1'}]),/ITEM_SLOT_INCOMPATIBLE/);
 assert.equal(await readFile(dualFile,'utf8'),dual._internal_export_xml);
 const unchanged=await dualLab.inspect('Synthetic.xml');
 assertComparableBaseline(transformed.baseline,unchanged.stats,numericFields);
 console.log('REAL_COMPOUND_DUAL_CLAW_TO_SHIELD_TREE_REIMPORT_AND_ROLLBACK_PASSED');
 const unequipOffhand={type:'unequip_item',slot:'Weapon 2'};
 const unarmedOffhand=await simulatePinnedXml({xml:dual._internal_export_xml,config,scratchDir:normal,captureXml:true,changes:[unequipOffhand]});
 assert.deepEqual(unarmedOffhand.changed_slots,['Weapon 2']);
 assert.deepEqual(unarmedOffhand.tree_diff,{added:[],removed:[]});
 assert.deepEqual(unarmedOffhand.evidence,[{type:'unequip_item',slot:'Weapon 2',empty:true}]);
 assert.equal(unarmedOffhand.export_verification.status,'REIMPORT_VERIFIED_INDEPENDENT_HEADLESS');
 await assert.rejects(()=>simulatePinnedXml({xml:unarmedOffhand._internal_export_xml,config,scratchDir:normal,changes:[unequipOffhand]}),/LAB_UNEQUIP_SLOT_EMPTY/);
 const unarmedRespec=await simulatePinnedXml({xml:dual._internal_export_xml,config,scratchDir:normal,captureXml:true,changes:[unequipOffhand,replaceOp]});
 const unarmedControl=await simulatePinnedXml({xml:unarmedOffhand._internal_export_xml,config,scratchDir:normal,captureXml:true,changes:[replaceOp]});
 assertComparableBaseline(unarmedRespec.candidate,unarmedControl.candidate,numericFields);
 assert.equal(unarmedRespec.export_verification.status,'REIMPORT_VERIFIED_INDEPENDENT_HEADLESS');
 await assert.rejects(()=>dualLab.simulateCandidate('Synthetic.xml',[unequipOffhand,invalid]),/LAB_TREE_MASTERY_INVALID/);
 assert.equal(await readFile(dualFile,'utf8'),dual._internal_export_xml);
 console.log('REAL_UNEQUIP_ORDINARY_SLOT_COMPOUND_REIMPORT_AND_ROLLBACK_PASSED');
 // No probe patch is present in this new process or the normal adapter.
 const result=await simulatePinnedXml({xml,config,scratchDir:normal,captureXml:true,changes:[{type:'set_mastery_effect',nodeId:first.nodeId,effectId:newEffect}]});
 assert.equal(result.status,'MEASURED_PRIVATE_COPY');
 assert.deepEqual(result.masteries_before,expected);
 assert.deepEqual(result.masteries_after,{...expected,[first.nodeId]:newEffect});
 assert.deepEqual(result.tree_diff,{added:[],removed:[]});
 assert.equal(result.evidence[0].effectId,newEffect);
 assert.equal(result.export_verification.status,'REIMPORT_VERIFIED_INDEPENDENT_HEADLESS');
 assertPobXml(result._internal_export_xml);
 console.log('REAL_CURRENT_TREE_TWO_MASTERY_MUTATION_PASSED');
 console.log('REAL_CURRENT_TREE_TWO_MASTERY_REIMPORT_PASSED');
 // Replace an actual existing Arc group with a different active gem and
 // a support, then verify effective main skill and independent reimport.
 const gem=(name,level,quality,enabled=true)=>({name,level,quality,enabled});
 const groupOp={type:'replace_gem_group',groupIndex:lifeGroup,gems:[gem('Fireball',10,5),gem('Added Lightning Damage',1,0)]};
 const groupResult=await simulatePinnedXml({xml:lifeXml,config,scratchDir:normal,captureXml:true,changes:[groupOp]});
 assert.equal(groupResult.evidence[0].effectiveMainSkill,'Fireball');
 assert.deepEqual(groupResult.evidence[0].gems,groupOp.gems);
 assert.equal(groupResult.export_verification.status,'REIMPORT_VERIFIED_INDEPENDENT_HEADLESS');
 const disabled={...groupOp,gems:[groupOp.gems[0],gem('Added Lightning Damage',1,0,false)]};
 const off=await simulatePinnedXml({xml:groupResult._internal_export_xml,config,scratchDir:normal,captureXml:true,changes:[disabled]});
 assert.deepEqual(off.evidence[0].gems,disabled.gems);
 assert.ok(off.candidate.TotalDPS<groupResult.candidate.TotalDPS);
 await assert.rejects(()=>simulatePinnedXml({xml:lifeXml,config,scratchDir:normal,changes:[{...groupOp,gems:[gem('Not A Real Gem',1,0)]}]}),/LAB_GEM_NOT_AVAILABLE/);
 await assert.rejects(()=>simulatePinnedXml({xml:lifeXml,config,scratchDir:normal,changes:[{...groupOp,gems:[gem('Added Lightning Damage',1,0)]}]}),/LAB_GEM_GROUP_INVALID/);
 console.log('REAL_COMPLETE_GEM_GROUP_MAIN_SELECTION_AND_REIMPORT_PASSED');
 // All three change families on a single immutable source, with the main
 // group selected only after the equipment and passive dependencies.
 const skillDual=await simulatePinnedXml({xml:lifeXml,config,scratchDir:normal,captureXml:true,changes:[{type:'equip_item',slot:'Weapon 1',item_text:claw('Synthetic Main Claw')},{type:'equip_item',slot:'Weapon 2',item_text:claw('Synthetic Offhand Claw')}]});
 const sourceXml=skillDual._internal_export_xml;
 const compound=await simulatePinnedXml({xml:sourceXml,config,scratchDir:normal,captureXml:true,changes:[replaceOp,shield,groupOp]});
 assert.deepEqual(compound.changed_slots,['Weapon 2']);
 assert.deepEqual(compound.masteries_after,{[first.nodeId]:newEffect});
 assert.deepEqual(compound.evidence[2].gems,groupOp.gems);
 assert.equal(compound.evidence[2].effectiveMainSkill,'Fireball');
 assert.ok(compound.candidate.BlockChance>compound.baseline.BlockChance);
 assert.ok(compound.candidate.TotalDPS>0);
 assert.equal(compound.export_verification.status,'REIMPORT_VERIFIED_INDEPENDENT_HEADLESS');
 // Independent sequential control, not a comparison of different baselines.
 const intermediate=await simulatePinnedXml({xml:sourceXml,config,scratchDir:normal,captureXml:true,changes:[shield,replaceOp]});
 const control=await simulatePinnedXml({xml:intermediate._internal_export_xml,config,scratchDir:normal,captureXml:true,changes:[groupOp]});
 assertComparableBaseline(compound.candidate,control.candidate,numericFields);
 const sourceDir=join(root,'compound-source');await mkdir(sourceDir);
 const sourceFile=join(sourceDir,'Synthetic.xml');await writeFile(sourceFile,sourceXml,{flag:'wx'});
 const compoundLab=new Lab({...config,buildsDir:sourceDir,readOnlyBridge:true,experimentsEnabled:true,importsEnabled:true});
 await assert.rejects(()=>compoundLab.simulateCandidate('Synthetic.xml',[replaceOp,shield,{...groupOp,gems:[gem('Not A Real Gem',1,0)]}]),/LAB_GEM_NOT_AVAILABLE/);
 assert.equal(await readFile(sourceFile,'utf8'),sourceXml);
 assertComparableBaseline(compound.baseline,(await compoundLab.inspect('Synthetic.xml')).stats,numericFields);
 console.log('REAL_COMPOUND_TREE_GEAR_GEMS_REIMPORT_AND_ROLLBACK_PASSED');
 // Same selected mastery and same base type; evaluate the actual item
 // predicate, then compare each armour against its own mastery removal.
 const armourNoLife=['Rarity: NORMAL','Quilted Jacket','Item Level: 84','Implicits: 0'].join('\n');
 const armourWithLife=['Rarity: RARE','Synthetic Jacket','Quilted Jacket','Item Level: 84','Implicits: 0','+100 to maximum Life'].join('\n');
 for(const [hasLife,itemText] of [[false,armourNoLife],[true,armourWithLife]]){
  const equipped=await simulatePinnedXml({xml:lifeXml,config,scratchDir:normal,captureXml:true,changes:[{type:'equip_item',slot:'Body Armour',item_text:itemText}]});
  assert.equal(equipped.status,'MEASURED_PRIVATE_COPY');
  assert.equal(equipped.export_verification.status,'REIMPORT_VERIFIED_INDEPENDENT_HEADLESS');
  const inspection=await inspectPinnedXml({xml:equipped._internal_export_xml,sourceName:'public-life-mastery.xml',config,scratchDir:normal});
  const finding=inspection.masteryAudit.findings.find(f=>f.nodeId===lifeChoice.nodeId);
  assert.equal(finding?.effectId,lifeChoice.lifeArmourEffect);
  assert.equal(finding?.description.toLowerCase(),LIFE_ARMOUR_EFFECT);
  assert.equal(finding?.status,hasLife?'inactive':'active');
  assert.equal(finding?.evidence.hasLifeModifier,hasLife);
  const removal=await simulatePinnedXml({xml:equipped._internal_export_xml,config,scratchDir:normal,changes:[{type:'update_tree_delta',addNodes:[],removeNodes:[lifeChoice.nodeId]}]});
  assert.equal(removal.status,'MEASURED_PRIVATE_COPY');
  assert.deepEqual(removal.tree_diff,{added:[],removed:[lifeChoice.nodeId]});
  assert.equal(removal.baseline.Life,inspection.stats.Life);
  if(hasLife)assert.equal(removal.candidate.Life,removal.baseline.Life);
  else assert.ok(removal.candidate.Life<removal.baseline.Life);
  if(hasLife){
   const buildsDir=join(root,'mastery-source');await mkdir(buildsDir);
   const source=join(buildsDir,'Synthetic.xml');await writeFile(source,equipped._internal_export_xml,{flag:'wx'});
   const lab=new Lab({...config,buildsDir,readOnlyBridge:true,experimentsEnabled:true,importsEnabled:true});
   const external=await lab.importBuild(deflateSync(equipped._internal_export_xml).toString('base64url'),'code');
   assert.equal(external.build.treeVersion,'3_30');
   assert.equal(external.status,'MEASURED_READ_ONLY');
   assertComparableBaseline(inspection.stats,external.stats,numericFields);
   assert.deepEqual(inspection.baseline_context,external.baseline_context);
   assert.deepEqual(inspection.tree,external.tree);
   assert.deepEqual(inspection.masteryAudit,external.masteryAudit);
   console.log('REAL_CURRENT_TREE_330_OFFLINE_IMPORT_PASSED');
   const measured=await measureInactiveMasteryAlternatives(lab,'Synthetic.xml');
   assert.equal(measured.status,'MASTERY_ALTERNATIVES_MEASURED');
   assert.equal(measured.ranking,'NOT_PERFORMED');
   assert.equal(measured.plan.target.nodeId,lifeChoice.nodeId);
   assert.ok(measured.candidates.length>0&&measured.candidates.length<=4);
   assert.equal(measured.baseline.Life,inspection.stats.Life);
   assert.ok(measured.plan.candidates.every(c=>c.changes[0].effectId!==lifeChoice.lifeArmourEffect));
   assert.equal(await readFile(source,'utf8'),equipped._internal_export_xml);
   console.log('REAL_INACTIVE_MASTERY_ALTERNATIVES_MEASURED_PASSED');
  }
 }
 console.log('REAL_SELECTED_LIFE_MASTERY_BODY_ARMOUR_CONDITION_PASSED');
 // This malformed nesting passes the deliberately lightweight preflight.
 // A real fresh pinned parser must reject it, not silently load a default build.
 const malformed='<PathOfBuilding><Build></PathOfBuilding>';
 assert.equal(assertPobXml(malformed),malformed);
 await assert.rejects(()=>simulatePinnedXml({xml:malformed,config,scratchDir:normal,captureXml:true,changes:[{type:'set_level',level:90}]}));
 console.log('REAL_MALFORMED_XML_ENGINE_REJECTED');
}finally{try{if(client)await client.stop();}finally{await rm(root,{recursive:true,force:true});}}
