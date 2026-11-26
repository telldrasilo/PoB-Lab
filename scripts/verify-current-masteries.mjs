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

const upstream=process.env.POBLAB_UPSTREAM_ROOT;
assert.ok(upstream&&process.env.POB_PATH&&process.env.POB_CMD&&process.env.LUA_INIT);
assert.equal(process.env.POE_TRADE_ENABLED,'false');
const root=await mkdtemp(join(tmpdir(),'pob-mastery-fixture-'));
const generator=join(root,'generator'),normal=join(root,'normal');
const {PoBLuaApiClient}=await import(pathToFileURL(join(upstream,'build','pobLuaBridge.js')).href);
const config={upstreamRoot:upstream,pobPath:process.env.POB_PATH,pobCmd:process.env.POB_CMD,compatLoader:process.env.LUA_INIT.replace(/^@/,'')};
const marker='function M.get_mastery_options()';
const probe=marker+"\n  do\n    local candidates = {}\n    for id, node in pairs(build.spec.nodes) do\n      if node.type == \"Mastery\" and node.path and #node.path <= 25 and node.masteryEffects then\n        local path, effects, valid = {}, {}, true\n        for _, p in ipairs(node.path) do\n          if (p.type == \"Mastery\" and p.id ~= id) or p.ascendancyName then valid = false end\n          table.insert(path, p.id)\n        end\n        for _, e in ipairs(node.masteryEffects) do\n          if type(e.effect) == \"number\" and e.effect > 0 and e.effect < 65536 then\n            table.insert(effects, e.effect)\n          end\n        end\n        if valid and #effects >= 2 then\n          table.sort(effects)\n          table.insert(candidates, {nodeId=id, nodeName=node.name, path=path, effects=effects})\n        end\n      end\n    end\n    table.sort(candidates, function(a,b) if #a.path == #b.path then return a.nodeId < b.nodeId end return #a.path < #b.path end)\n    return {masteries=candidates}\n  end\n";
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
 const expected={[first.nodeId]:oldEffect,[second.nodeId]:otherEffect};
 const generated=await client.updateTreeDelta({addNodes:allocated,masteryEffects:expected});
 assert.ok(!generated.droppedNodes?.length,'Real path nodes must allocate');
 assert.deepEqual(masterySelections(generated.tree),expected);
 assert.ok(generated.tree.nodes.includes(first.nodeId)&&generated.tree.nodes.includes(second.nodeId));
 const xml=assertPobXml(await client.exportBuildXml());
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
 // This malformed nesting passes the deliberately lightweight preflight.
 // A real fresh pinned parser must reject it, not silently load a default build.
 const malformed='<PathOfBuilding><Build></PathOfBuilding>';
 assert.equal(assertPobXml(malformed),malformed);
 await assert.rejects(()=>simulatePinnedXml({xml:malformed,config,scratchDir:normal,captureXml:true,changes:[{type:'set_level',level:90}]}));
 console.log('REAL_MALFORMED_XML_ENGINE_REJECTED');
}finally{try{if(client)await client.stop();}finally{await rm(root,{recursive:true,force:true});}}
