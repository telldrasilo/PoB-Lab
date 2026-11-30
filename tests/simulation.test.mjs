import test from 'node:test';
import assert from 'node:assert/strict';
import {validateExperiment,runExperiment} from '../src/simulation.mjs';
import {readIgniteObservation,igniteChangeEvidence} from '../src/research.mjs';
import {Lab} from '../src/lab.mjs';
import {createHandler} from '../src/server.mjs';
import http from 'node:http';
const item='Rarity: RARE\nSmoke Jacket\nQuilted Jacket\n+100 to maximum Life';
const equip={type:'equip_item',slot:'Body Armour',item_text:item};
test('strict allowlist',()=>{
 assert.equal(validateExperiment([equip])[0].item_text,item);
 for(const x of [[],[{...equip,slot:'../../x'}],[{...equip,path:'foo'}],[equip,equip],[{type:'save_build'}],[{type:'set_config',key:'customMods',value:true}],[{type:'update_tree_delta',addNodes:[1],removeNodes:[1]}]])assert.throws(()=>validateExperiment(x));
});
test('default Lab denies experiments',async()=>{await assert.rejects(()=>new Lab({}).simulateCandidate('Test.xml',[equip]),/EXPERIMENTS_DISABLED/);});
test('unparsed item cannot reach batch',async()=>{
 const c={loadBuildXml:async()=>{},getBuildInfo:async()=>({}),getStats:async()=>({Life:100}),getItems:async()=>[],getTree:async()=>({nodes:[]}),getConfig:async()=>({}),getSkills:async()=>({groups:[]}),exportFullStats:async()=>({}),parseItem:async()=>({base:'Quilted Jacket',unparsed:['unknown']}),batchModify:async()=>assert.fail('batch called')};
 assert.equal((await runExperiment(c,'xml',[equip])).status,'REJECTED_UNPARSED_ITEM');
});
test('gateway exposes candidate tool only on explicit opt-in',async()=>{
 for(const enabled of [false,true]){
 const server=http.createServer(createHandler({lab:{simulateCandidate:async()=>({status:'mock'})},token:'test-token',experimentsEnabled:enabled}));
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
 const request=async(method,params)=>await (await fetch('http://127.0.0.1:'+server.address().port+'/mcp',{method:'POST',headers:{Authorization:'Bearer test-token','Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})})).json();
 assert.equal((await request('tools/list',{})).result.tools.some(t=>t.name==='pob_simulate'),enabled);
 const result=await request('tools/call',{name:'pob_simulate',arguments:{build_name:'Test.xml',changes:[equip]}});
 assert.equal(Boolean(result.result),enabled);
 }finally{await new Promise(r=>server.close(r));}
 }
});

test('complete replacement with equipment is bounded and exact, old delta bounds remain',()=>{
 const op={type:'replace_tree',treeVersion:'3_30',nodes:Array.from({length:55},(_,i)=>i+1),masteries:[{nodeId:50,effectId:321}]};
 assert.deepEqual(validateExperiment([op]),[op]);
 for(const bad of [{...op,treeVersion:'3_29'},{...op,nodes:[1,1]},{...op,nodes:[70000]},{...op,nodes:Array.from({length:161},(_,i)=>i+1)},{...op,masteries:[{nodeId:56,effectId:1}]},{...op,masteries:[{nodeId:50,effectId:65536}]},{...op,masteries:[{nodeId:50,effectId:1},{nodeId:51,effectId:1}]},{...op,masteries:[{nodeId:50,effectId:1},{nodeId:50,effectId:2}]},{...op,level:90}])assert.throws(()=>validateExperiment([bad]),/CHANGE_NOT_ALLOWED/);
 assert.deepEqual(validateExperiment([op,equip]),[op,equip]);
 assert.deepEqual(validateExperiment([equip,op]),[equip,op]);
 for(const other of [{type:'set_level',level:90},{type:'select_spec',index:1},{type:'set_mastery_effect',nodeId:50,effectId:322},{type:'set_flask_active',index:1,active:false}])assert.throws(()=>validateExperiment([op,other]),/TREE_REPLACEMENT_COMBINATION_NOT_ALLOWED/);
 assert.throws(()=>validateExperiment([op,op]),/DUPLICATE_CHANGE_TARGET/);
 assert.throws(()=>validateExperiment([op,equip,equip]),/DUPLICATE_CHANGE_TARGET/);
 assert.throws(()=>validateExperiment([{type:'update_tree_delta',addNodes:op.nodes,removeNodes:[]}]),/CHANGE_NOT_ALLOWED/);
});

test('complete gem group contract rejects invalid and ambiguous requests',()=>{
 const gem={name:'Fireball',level:10,quality:5,enabled:true};
 const op={type:'replace_gem_group',groupIndex:2,gems:[gem,{name:'Added Lightning Damage',level:1,quality:0,enabled:false}]};
 assert.deepEqual(validateExperiment([op]),[op]);
 for(const bad of [{...op,groupIndex:0},{...op,gems:[]},{...op,gems:[gem,gem]},{...op,gems:[{...gem,enabled:false}]},{...op,gems:[{...gem,quality:24}]},{...op,gems:[{...gem,name:' Arc'}]},{...op,gems:[{...gem,skillId:'x'}]},{...op,gems:[{...gem,level:41}]}])assert.throws(()=>validateExperiment([bad]),/CHANGE_NOT_ALLOWED/);
 const tree={type:'replace_tree',treeVersion:'3_30',nodes:[1,2],masteries:[]};
 assert.deepEqual(validateExperiment([tree,equip,op]),[tree,equip,op]);
 assert.deepEqual(validateExperiment([equip,tree,op]),[equip,tree,op]);
 assert.deepEqual(validateExperiment([equip,op]),[equip,op]);
 for(const bad of [[op,equip],[op,tree],[op,{...op,groupIndex:3}],[{type:'set_level',level:90},op],[{type:'set_gem_level',groupIndex:1,gemIndex:1,level:10},op]])assert.throws(()=>validateExperiment(bad),/GEM_GROUP_REPLACEMENT_COMBINATION_NOT_ALLOWED/);
});

test('cluster install uses a bounded exact outer socket, not arbitrary item slots',()=>{
 const op={type:'equip_cluster',socketNodeId:123,item_text:'Rarity: NORMAL\nSmall Cluster Jewel'};
 assert.deepEqual(validateExperiment([op]),[op]);
 for(const bad of [{...op,socketNodeId:65536},{...op,socketNodeId:0},{...op,slot:'Jewel 123'},{...op,item_text:'fake'}])assert.throws(()=>validateExperiment([bad]),/CHANGE_NOT_ALLOWED/);
 assert.deepEqual(validateExperiment([equip,op]),[equip,op]);
 const tree={type:'replace_tree',treeVersion:'3_30',nodes:[123],masteries:[]};
 const gem={name:'Fireball',level:1,quality:0,enabled:true};
 const main={type:'replace_gem_group',groupIndex:1,gems:[gem]};
 const aux={type:'edit_aux_gem_group',mode:'create',groupIndex:2,slot:'Helmet',gems:[{...gem,name:'Determination'}]};
 assert.deepEqual(validateExperiment([tree,equip,op,aux,main]),[tree,equip,op,aux,main]);
 assert.throws(()=>validateExperiment([op,equip]),/CLUSTER_INSTALL_COMBINATION_NOT_ALLOWED/);
 assert.throws(()=>validateExperiment([op,tree]),/CLUSTER_INSTALL_COMBINATION_NOT_ALLOWED/);
 assert.throws(()=>validateExperiment([op,{...op,socketNodeId:124}]),/CLUSTER_INSTALL_COMBINATION_NOT_ALLOWED/);
 assert.throws(()=>validateExperiment([op,{type:'set_level',level:90}]),/CLUSTER_INSTALL_COMBINATION_NOT_ALLOWED/);
 assert.throws(()=>validateExperiment([aux,op]),/AUX_GEM_EDIT_COMBINATION_NOT_ALLOWED/);
 assert.throws(()=>validateExperiment([{...equip,slot:'Jewel 123'}]),/CHANGE_NOT_ALLOWED/);
});

test('cluster allocation requires exact graph token and bounded distinct nodes',()=>{
 const op={type:'allocate_cluster',socketNodeId:123,graph_sha256:'a'.repeat(64),nodeIds:[65536,65538]};
 assert.deepEqual(validateExperiment([op]),[op]);
 for(const bad of [{...op,graph_sha256:'fake'},{...op,nodeIds:[]},{...op,nodeIds:[65536,65536]},{...op,nodeIds:[131072]},{...op,nodeIds:Array.from({length:13},(_,i)=>65536+i)},{...op,socketNodeId:0}])assert.throws(()=>validateExperiment([bad]),/CHANGE_NOT_ALLOWED/);
 assert.throws(()=>validateExperiment([op,equip]),/CLUSTER_ALLOCATION_MUST_BE_STANDALONE/);
});

test('nested cluster requires parent graph token and a distinct socket',()=>{
 const op={type:'equip_nested_cluster',parentSocketNodeId:123,socketNodeId:234,graph_sha256:'a'.repeat(64),item_text:'Rarity: NORMAL\nSmall Cluster Jewel'};
 assert.deepEqual(validateExperiment([op]),[op]);
 for(const bad of [{...op,parentSocketNodeId:234},{...op,socketNodeId:0},{...op,graph_sha256:'bad'},{...op,slot:'Jewel 234'}])assert.throws(()=>validateExperiment([bad]),/CHANGE_NOT_ALLOWED/);
 assert.throws(()=>validateExperiment([op,equip]),/CLUSTER_INSTALL_MUST_BE_STANDALONE/);
});

test('cluster refund requires an exact graph token and explicit nodes',()=>{
 const op={type:'refund_cluster',socketNodeId:123,graph_sha256:'a'.repeat(64),nodeIds:[65536,65538]};
 assert.deepEqual(validateExperiment([op]),[op]);
 for(const bad of [{...op,graph_sha256:'fake'},{...op,nodeIds:[]},{...op,nodeIds:[65536,65536]},{...op,nodeIds:[131072]}])assert.throws(()=>validateExperiment([bad]),/CHANGE_NOT_ALLOWED/);
 assert.throws(()=>validateExperiment([op,equip]),/CLUSTER_ALLOCATION_MUST_BE_STANDALONE/);
});

test('cluster removal requires the exact graph token',()=>{
 const op={type:'remove_cluster',socketNodeId:123,graph_sha256:'a'.repeat(64)};
 assert.deepEqual(validateExperiment([op]),[op]);
 for(const bad of [{...op,graph_sha256:'fake'},{...op,socketNodeId:0},{...op,nodeIds:[]}])assert.throws(()=>validateExperiment([bad]),/CHANGE_NOT_ALLOWED/);
 assert.throws(()=>validateExperiment([op,equip]),/CLUSTER_INSTALL_MUST_BE_STANDALONE/);
});

test('cluster replacement requires exact old graph token and refund set',()=>{
 const op={type:'replace_cluster',socketNodeId:123,graph_sha256:'a'.repeat(64),refundNodeIds:[65536],item_text:'Rarity: NORMAL\nSmall Cluster Jewel'};
 assert.deepEqual(validateExperiment([op]),[op]);
 assert.deepEqual(validateExperiment([{...op,refundNodeIds:[]}]),[{...op,refundNodeIds:[]}]);
 for(const bad of [{...op,graph_sha256:'fake'},{...op,refundNodeIds:[65536,65536]},{...op,refundNodeIds:[131072]},{...op,slot:'Jewel 123'}])assert.throws(()=>validateExperiment([bad]),/CHANGE_NOT_ALLOWED/);
 assert.throws(()=>validateExperiment([op,equip]),/CLUSTER_INSTALL_MUST_BE_STANDALONE/);
});

test('unequip ordinary slot shares duplicate target guard with equip and rejects special slots',()=>{
 const op={type:'unequip_item',slot:'Weapon 2'};
 assert.deepEqual(validateExperiment([op]),[op]);
 for(const slot of ['Jewel 123','Flask 1','Weapon 2 Swap','Ring 3'])assert.throws(()=>validateExperiment([{...op,slot}]),/CHANGE_NOT_ALLOWED/);
 assert.throws(()=>validateExperiment([op,{...equip,slot:op.slot}]),/DUPLICATE_CHANGE_TARGET/);
 assert.throws(()=>validateExperiment([op,{type:'select_item_set',id:2}]),/UNEQUIP_COMBINATION_NOT_ALLOWED/);
});

test('auxiliary group edit contract is bounded and mode-specific',()=>{
 const gem={name:'Determination',level:1,quality:0,enabled:true};
 const op={type:'edit_aux_gem_group',mode:'create',groupIndex:3,slot:'Helmet',gems:[gem]};
 assert.deepEqual(validateExperiment([op]),[op]);
 const {slot,...base}=op;
 assert.deepEqual(validateExperiment([{...base,mode:'replace'}]),[{...base,mode:'replace'}]);
 assert.deepEqual(validateExperiment([{type:op.type,mode:'remove',groupIndex:3}]),[{type:op.type,mode:'remove',groupIndex:3}]);
 for(const bad of [{...op,slot:'Ring 1'},{...op,groupIndex:33},{...op,gems:[]},{...op,mode:'remove'},{...op,gems:[{...gem,enabled:false}]}])assert.throws(()=>validateExperiment([bad]),/CHANGE_NOT_ALLOWED/);
 assert.deepEqual(validateExperiment([equip,op]),[equip,op]);
 assert.throws(()=>validateExperiment([op,equip]),/AUX_GEM_EDIT_COMBINATION_NOT_ALLOWED/);
 const main={type:'replace_gem_group',groupIndex:1,gems:[{...gem,name:'Fireball'}]};
 assert.deepEqual(validateExperiment([equip,op,main]),[equip,op,main]);
 assert.throws(()=>validateExperiment([equip,main,op]),/GEM_GROUP_REPLACEMENT_COMBINATION_NOT_ALLOWED/);
 assert.throws(()=>validateExperiment([op,{...main,groupIndex:op.groupIndex}]),/DUPLICATE_CHANGE_TARGET/);
 assert.throws(()=>validateExperiment([op,{...op,groupIndex:4}]),/AUX_GEM_EDIT_COMBINATION_NOT_ALLOWED/);
 assert.throws(()=>validateExperiment([op,{type:'set_level',level:90}]),/AUX_GEM_EDIT_COMBINATION_NOT_ALLOWED/);
});

test('main skill selection is explicit, bounded, and standalone',()=>{
 const op={type:'select_main_skill',groupIndex:2,skillIndex:1,expectedName:'Ice Spear',skillPart:2};
 assert.deepEqual(validateExperiment([op]),[op]);
 for(const bad of [{...op,groupIndex:33},{...op,skillIndex:0},{...op,skillPart:-1},{...op,skillPart:33},{...op,expectedName:''},{...op,expectedName:' Ice Spear'},{...op,extra:true}])assert.throws(()=>validateExperiment([bad]),/CHANGE_NOT_ALLOWED/);
 assert.throws(()=>validateExperiment([op,equip]),/MAIN_SKILL_SELECTION_MUST_BE_STANDALONE/);
});

test('compound cluster allocation is tied to immediately preceding same-socket install',()=>{
 const install={type:'equip_cluster',socketNodeId:123,item_text:'Rarity: NORMAL\nSmall Cluster Jewel'};
 const alloc={type:'allocate_cluster',socketNodeId:123,graph_sha256:'a'.repeat(64),nodeIds:[65536]};
 const main={type:'replace_gem_group',groupIndex:1,gems:[{name:'Fireball',level:1,quality:0,enabled:true}]};
 assert.deepEqual(validateExperiment([install,alloc]),[install,alloc]);
 assert.deepEqual(validateExperiment([equip,install,alloc,main]),[equip,install,alloc,main]);
 assert.throws(()=>validateExperiment([install,{...alloc,socketNodeId:124}]),/CLUSTER_ALLOCATION_COMBINATION_NOT_ALLOWED/);
 assert.throws(()=>validateExperiment([alloc,install]),/CLUSTER_ALLOCATION_COMBINATION_NOT_ALLOWED/);
 assert.throws(()=>validateExperiment([install,alloc,{...alloc,socketNodeId:124}]),/CLUSTER_ALLOCATION_MUST_BE_STANDALONE/);
 assert.throws(()=>validateExperiment([install,{...alloc,type:'refund_cluster'}]),/CLUSTER_INSTALL_COMBINATION_NOT_ALLOWED/);
 assert.throws(()=>validateExperiment([install,main,alloc]),/GEM_GROUP_REPLACEMENT_COMBINATION_NOT_ALLOWED/);
});

test('Ignite config is an exact boolean standalone operation',()=>{
 const op=value=>({type:'set_config',key:'conditionEnemyIgnited',value});
 for(const value of [true,false])assert.deepEqual(validateExperiment([op(value)]),[{type:'set_config',config:{conditionEnemyIgnited:value}}]);
 for(const value of ['true',1,null,'__unset__'])assert.throws(()=>validateExperiment([op(value)]),/CHANGE_NOT_ALLOWED/);
 assert.throws(()=>validateExperiment([op(true),equip]),/IGNITE_CONFIG_MUST_BE_STANDALONE/);
 assert.throws(()=>validateExperiment([{...op(true),extra:1}]),/CHANGE_NOT_ALLOWED/);
});
test('Ignite readback distinguishes configured, effective and no-op',async()=>{
 const names=['Ignite','Chill','Freeze','Shock','Scorch','Brittle','Sap'];
 const client=(configured,effective)=>({getAilments:async()=>({enemyAilmentState:names.map((name,i)=>i===0?{name,configured,effective}:{name})})});
 const before=await readIgniteObservation(client(undefined,false),{});
 assert.deepEqual(before,{configured:null,effective:false});
 const on=await readIgniteObservation(client(true,true),{conditionEnemyIgnited:true});
 assert.equal(igniteChangeEvidence(before,on,true).effective_changed,true);
 const auto=await readIgniteObservation(client(false,true),{conditionEnemyIgnited:false});
 const evidence=igniteChangeEvidence(on,auto,false);
 assert.equal(evidence.status,'CONFIG_OFF_EFFECTIVE_ON');assert.equal(evidence.effective_changed,false);
 assert.equal(evidence.uptime,'UNVERIFIED');
 assert.equal(igniteChangeEvidence(on,on,true).configured_changed,false);
 await assert.rejects(()=>readIgniteObservation(client(false,true),{conditionEnemyIgnited:true}),/IGNITE_OBSERVATION_UNVERIFIED/);
 await assert.rejects(()=>readIgniteObservation(client(false,undefined),{conditionEnemyIgnited:false}),/IGNITE_OBSERVATION_UNVERIFIED/);
 assert.throws(()=>igniteChangeEvidence(before,{configured:true,effective:false},true),/IGNITE_EFFECTIVE_READBACK_MISMATCH/);
 assert.throws(()=>igniteChangeEvidence(before,auto,true),/IGNITE_OBSERVATION_UNVERIFIED/);
});
