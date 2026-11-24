import test from 'node:test';
import assert from 'node:assert/strict';
import {validateExperiment,runExperiment} from '../src/simulation.mjs';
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
