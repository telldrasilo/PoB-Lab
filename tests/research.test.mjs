import test from 'node:test';
import assert from 'node:assert/strict';
import {validateQuery,research} from '../src/research.mjs';
import {validateExperiment} from '../src/simulation.mjs';
test('strict bounded research contract',()=>{
 for(const q of [{path:'x'},{stat_fields:['__proto__']},{stat_fields:['Life','Life']},{node_search:{keyword:'',limit:500}},{ailments:'true'}])assert.throws(()=>validateQuery(q));
 assert.deepEqual(validateQuery({node_search:{keyword:'life',limit:20}}),{node_search:{keyword:'life',limit:20}});
});
test('numeric query returns missing as null and strips nonnumeric values',async()=>{
 assert.deepEqual(await research({}, {Life:123,Secret:'never'}, {stat_fields:['Life','Missing','Secret']}),{stats:{Life:123,Missing:null,Secret:null}});
});
test('node query returns bounded projected nodes',async()=>{
 const c={searchNodes:async()=>[{id:1,name:'Life',type:'notable',stats:['life'],allocated:false,raw:'do not expose'}]};
 const r=await research(c,{}, {node_search:{keyword:'Life'}});
 assert.equal(r.nodes[0].id,1);assert.ok(!JSON.stringify(r).includes('raw'));
});
test('expanded config and gem allowlist',()=>{
 assert.equal(validateExperiment([{type:'set_config',key:'enemyIsBoss',value:'Uber'}])[0].config.enemyIsBoss,'Uber');
 assert.equal(validateExperiment([{type:'set_gem_level',groupIndex:1,gemIndex:1,level:20}])[0].level,20);
 assert.throws(()=>validateExperiment([{type:'set_config',key:'enemyIsBoss',value:'Fake'}]));
 assert.throws(()=>validateExperiment([{type:'set_gem_quality',groupIndex:1,gemIndex:1,quality:24}]));
});

test('tree paths are bounded, exact-order, fail-closed engine observations',async()=>{
 for(const q of [{tree_paths:[]},{tree_paths:[1,1]},{tree_paths:[65536]},{tree_paths:['1']},{tree_paths:Array(13).fill(1)}])assert.throws(()=>validateQuery(q),/INVALID_TREE_PATH_QUERY/);
 const ids=[42,43,44],rows=[{nodeId:42,status:'ENGINE_PATH_OBSERVED',pathIds:[42,12,13],requiredIds:[42,13],cost:2,requiresMasterySelection:true,raw:'private'},{nodeId:43,status:'ALREADY_ALLOCATED',pathIds:{},requiredIds:{},cost:0,requiresMasterySelection:false},{nodeId:44,status:'UNKNOWN_NODE'}];
 const out=(await research({treePaths:async()=>rows},{},{tree_paths:ids})).tree_paths;
 assert.equal(out.paths[0].point_cost,2);assert.deepEqual(out.paths[0].required_node_ids,[42,13]);assert.equal(out.paths[1].point_cost,0);assert.equal(out.paths[2].point_cost,null);assert.ok(!JSON.stringify(out).includes('private'));
 for(const bad of [{...rows[0],cost:3},{...rows[0],pathIds:[12,42]},{...rows[0],requiredIds:[42,99]},{...rows[0],nodeId:43},{...rows[0],status:'fake'}])await assert.rejects(()=>research({treePaths:async()=>[bad,...rows.slice(1)]},{},{tree_paths:ids}),/INVALID_TREE_PATH_RESULT/);
});

test('cluster graph research exposes only bounded generated nodes and socket identity',async()=>{
 const q={cluster_graphs:true},n={id:65536,name:'Life',type:'Normal',allocated:true,stats:['4% increased maximum Life'],links:[123],raw:'private'},g={socketNodeId:123,baseName:'Small Cluster Jewel',size:'Small',nodes:[n]};
 const raw={outerSockets:[{nodeId:123,allocated:true,occupied:true}],graphs:[g]};
 const items=[{slot:'Jewel 123',id:1,baseName:'Small Cluster Jewel',canonicalRaw:'synthetic jewel raw'}];
 const r=(await research({clusterGraphs:async()=>raw,getItems:async()=>items},{},q)).cluster_graphs;
 assert.equal(r.graphs[0].nodes[0].id,65536);assert.equal(r.outer_sockets[0].occupied,true);assert.ok(!JSON.stringify(r).includes('private'));
 assert.deepEqual((await research({clusterGraphs:async()=>({outerSockets:{},graphs:{}}),getItems:async()=>[]},{},q)).cluster_graphs.graphs,[]);
 for(const bad of [{...raw,graphs:[g,g]},{...raw,graphs:[{...g,nodes:[n,n]}]},{...raw,graphs:[{...g,baseName:'wrong'}]},{...raw,graphs:[{...g,nodes:[{...n,links:[0]}]}]},{...raw,outerSockets:[{nodeId:0,allocated:true,occupied:true}]}])await assert.rejects(()=>research({clusterGraphs:async()=>bad,getItems:async()=>items},{},q),/INVALID_CLUSTER_GRAPH_RESULT/);
 assert.match(r.graph_tokens[123],/^[a-f0-9]{64}$/);
 const changed=(await research({clusterGraphs:async()=>raw,getItems:async()=>[{...items[0],canonicalRaw:'different jewel'}]},{},q)).cluster_graphs;
 assert.notEqual(changed.graph_tokens[123],r.graph_tokens[123]);
 await assert.rejects(()=>research({clusterGraphs:async()=>raw,getItems:async()=>[]},{},q),/LAB_CLUSTER_ITEM_READBACK/);
 assert.throws(()=>validateQuery({cluster_graphs:1}),/INVALID_RESEARCH_QUERY/);
});


test('enemy ailment observations distinguish unset, false, effective and magnitude',async()=>{
 const names=['Ignite','Chill','Freeze','Shock','Scorch','Brittle','Sap'];
 const rows=names.map(name=>({name}));
 rows[0]={name:'Ignite',configured:false,effective:true,raw:'private'};
 rows[3]={name:'Shock',configured:true,effective:true,configuredMagnitude:20,appliedMagnitude:35};
 rows[2]={name:'Freeze',effective:false};
 const read=async r=>research({getAilments:async()=>({ailments:[],enemyAilmentState:r})},{},{ailments:true});
 const out=await read(rows);
 assert.deepEqual(out.enemy_ailment_state[0],{name:'Ignite',configured:false,effective:true,configured_magnitude:null,applied_magnitude:null});
 assert.equal(out.enemy_ailment_state[1].effective,null);
 assert.equal(out.enemy_ailment_state[2].effective,false);
 assert.equal(out.enemy_ailment_state[3].configured_magnitude,20);
 assert.equal(out.enemy_ailment_state[3].applied_magnitude,35);
 assert.ok(!JSON.stringify(out).includes('private'));
 for(const bad of [undefined,rows.slice(1),[...rows].reverse(),[{...rows[0],effective:'false'},...rows.slice(1)],[{...rows[0],configuredMagnitude:2},...rows.slice(1)],rows.map((r,i)=>i===3?{...r,appliedMagnitude:NaN}:r)])await assert.rejects(()=>read(bad),/INVALID_ENEMY_AILMENT_STATE/);
});


test('Ignite application observes active attack hands independently and never infers zero',async()=>{
 const enemyAilmentState=['Ignite','Chill','Freeze','Shock','Scorch','Brittle','Sap'].map(name=>({name}));
 const read=async igniteApplication=>(await research({getAilments:async()=>({ailments:[],enemyAilmentState,igniteApplication})},{},{ailments:true})).ignite_application;
 const main={scope:'attack',mainHandActive:true,offHandActive:false,mainHand:{outputPresent:true,chanceOnHit:0,chanceOnCrit:0,raw:'private'}};
 assert.deepEqual(await read(main),{scope:'attack',status:'OBSERVED',passes:[{source:'main_hand',chance_on_hit:0,chance_on_crit:0}]});
 const dual={...main,offHandActive:true,offHand:{outputPresent:true,chanceOnHit:23,chanceOnCrit:100}};
 assert.deepEqual((await read(dual)).passes,[{source:'main_hand',chance_on_hit:0,chance_on_crit:0},{source:'off_hand',chance_on_hit:23,chance_on_crit:100}]);
 assert.deepEqual(await read({...main,mainHand:{outputPresent:true,chanceOnHit:0}}),{scope:'attack',status:'UNOBSERVED',passes:[{source:'main_hand',chance_on_hit:0,chance_on_crit:null}]});
 assert.equal((await read({scope:'attack',mainHandActive:false,offHandActive:false})).status,'UNOBSERVED');
 assert.equal((await read({...main,mainHand:{outputPresent:false}})).status,'UNOBSERVED');
 assert.deepEqual(await read({scope:'skill',skill:{outputPresent:true,chanceOnHit:3,chanceOnCrit:100}}),{scope:'skill',status:'OBSERVED',passes:[{source:'skill',chance_on_hit:3,chance_on_crit:100}]});
 assert.deepEqual(await read(undefined),{scope:null,status:'UNOBSERVED',passes:[]});
 for(const bad of [{...main,mainHand:{}},{...main,mainHand:{outputPresent:false,chanceOnHit:0}},null,{scope:'unknown'},{...main,mainHandActive:'true'},{...main,mainHand:undefined},{...main,offHand:{outputPresent:true,chanceOnHit:0}},{...main,skill:{outputPresent:true}},{...main,mainHand:{outputPresent:true,chanceOnHit:-1}},{...main,mainHand:{outputPresent:true,chanceOnCrit:101}},{...main,mainHand:{outputPresent:true,chanceOnHit:'0'}},{scope:'skill',skill:{outputPresent:true,chanceOnCrit:NaN}},{scope:'skill',skill:{outputPresent:true},mainHandActive:false}])
  await assert.rejects(()=>read(bad),/INVALID_IGNITE_APPLICATION/);
});
