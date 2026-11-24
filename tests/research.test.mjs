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
