// SPDX-License-Identifier: GPL-3.0-only
import {strict as assert} from 'node:assert';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {test} from 'node:test';
import {createHandler} from '../../src/server.mjs';
import {EXPERIMENT,experimentProfile} from './build-experiment-contract.mjs';
import {LOOKUP,DESIGN} from './build-lab-service.mjs';
import {createMigrationBuildLab} from './migration-1_0-build-lab.mjs';
import {MIGRATION_1_0_PROFILE} from './migration-1_0-profile.mjs';

const invalid=-32602;
const secret='candidate-qualification-loopback-token';
const call=(name,args)=>['tools/call',{name,arguments:args}];
async function gateway(overrides,body) {
 const originalImport=[];
 const lab={importBuild:(input,format)=>{originalImport.push({input,format});return {game:'poe1'};}};
 const poe2BuildLab={call:name=>({original:name})};
 const server=createServer(createHandler({lab,token:secret,importsEnabled:true,poe2BuildLab,...overrides}));
 server.listen(0,'127.0.0.1');
 await once(server,'listening');
 async function rpc(method,params,token=secret) {
  const response=await fetch('http://127.0.0.1:'+server.address().port+'/mcp',{
   method:'POST',headers:{authorization:'Bearer '+token},
   body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),
  });
  return response.json();
 }
 try {await body(rpc,originalImport);} finally {await new Promise(resolve=>server.close(resolve));}
}
const read=body=>JSON.parse(body.result.content[0].text);
const profileId=experimentProfile.id;
const lookup={profileId,query:'Minion Pact',kind:'techniques'};
const experiment={version:1,game:'poe2',profileId,input:'synthetic',format:'code',
 action:{sourceGroup:1,weaponSet:1,skillId:'ArcPlayer'},operations:[],scenarios:[{}]};

test('the isolated 1.0 binding admits only its own design and gem operation',async()=>{
 const profileId=MIGRATION_1_0_PROFILE.id;
 const design={briefId:'ranger-lightning-arrow-campaign',profileId,available:[]};
 const args={...experiment,profileId,operations:[{type:'setGemLevel',group:1,skillId:'ArcPlayer',level:2}]};
 const actual=createMigrationBuildLab(()=>{throw Error('UNEXPECTED_NATIVE_CALL');});
 await gateway({poe2Import:()=>({}),poe2Experiment:()=>({historical:true})},async rpc=>{
  assert.equal((await rpc(...call(DESIGN,design))).error.code,invalid);
  assert.equal((await rpc(...call(EXPERIMENT,args))).error.code,invalid);
 });
 await gateway({experimentsEnabled:true,poe2Import:()=>({}),poe2Experiment:()=>({historical:true}),
  poe2Migration:(name,request)=>name===DESIGN?actual(name,request):{group:request.action.sourceGroup}},async rpc=>{
  const list=(await rpc('tools/list')).result.tools;
  for(const name of [EXPERIMENT,DESIGN])assert.equal(list.find(t=>t.name===name).inputSchema.oneOf.length,2);
  assert.equal(read(await rpc(...call(DESIGN,design))).status,'NEEDS_COMPONENTS');
  assert.equal(read(await rpc(...call(EXPERIMENT,experiment))).historical,true);
  assert.equal(read(await rpc(...call(EXPERIMENT,args))).group,1);
  const toggle={type:'toggleSupport',group:1,skillId:'SupportRapidCastingPlayer',enabled:true};
  assert.equal(read(await rpc(...call(EXPERIMENT,{...args,operations:[toggle]}))).group,1);
  for(const change of [{operations:[{...toggle,skillId:'OtherSupport'}]},
   {operations:[{...toggle,group:2}]},
   {action:{...args.action,skillId:toggle.skillId},operations:[toggle]}])
   assert.equal((await rpc(...call(EXPERIMENT,{...args,...change}))).error.code,invalid);
  for(const change of [{scenarios:[{leeching:true}]},{operations:[]},{action:{...args.action,sourceGroup:2}},
   {action:{...args.action,skillPart:2}},{exportScenario:2}])
   assert.equal((await rpc(...call(EXPERIMENT,{...args,...change}))).error.code,invalid);
  assert.equal((await rpc(...call(DESIGN,design),'invalid')).error,'UNAUTHORIZED');
 });
});

test('explicit PoE2 import relays only recognized migration refusal codes',async()=>{
 let message='POB2_MIGRATION_MIXED_PROFILE';
 await gateway({poe2Import:()=>{throw Error(message);}},async rpc=>{
  const invoke=()=>rpc(...call('pob_import_build',{game:'poe2',input:'fixture',format:'code'}));
  for(const reason of ['POB2_MIGRATION_MIXED_PROFILE','POB2_0250_DECLARATION_UNSUPPORTED','POB2_MIGRATION_LOSSY_IMPORT']){
   message=reason;
   assert.equal((await invoke()).result.content[0].text,reason);
  }
  message='POB2_MIGRATION_UNLISTED_PRIVATE_DETAIL';
  assert.equal((await invoke()).result.content[0].text,'OPERATION_FAILED');
 });
});

test('default catalog keeps legacy Build Lab and rejects candidate tools and lookup arguments',async()=>{
 await gateway({},async rpc=>{
  const names=(await rpc('tools/list')).result.tools.map(tool=>tool.name);
  assert.ok(names.includes(LOOKUP)&&names.includes(DESIGN));
  assert.ok(!names.includes(EXPERIMENT));
  assert.equal((await rpc(...call(EXPERIMENT,experiment))).error.code,invalid);
  assert.equal((await rpc(...call(LOOKUP,lookup))).error.code,invalid);
  assert.deepEqual(read(await rpc(...call(LOOKUP,{profileId,query:'shock'}))),{original:LOOKUP});
 });
});

test('authenticated candidate admits the versioned PoE2 experiment and isolated technique kind',async()=>{
 const observed=[];
 await gateway({poe2Experiment:args=>{observed.push(args);return {scope:'candidate'};},
  poe2Import:()=>({game:'poe2'})},async (rpc,originalImport)=>{
  const tools=(await rpc('tools/list')).result.tools;
  assert.ok(tools.some(tool=>tool.name===EXPERIMENT));
  assert.equal(tools.find(tool=>tool.name===LOOKUP).inputSchema.properties.kind.const,'techniques');
  assert.equal((await rpc(...call(EXPERIMENT,experiment),'invalid')).error,'UNAUTHORIZED');
  assert.equal((await rpc(...call(EXPERIMENT,{...experiment,game:'poe1'}))).error.code,invalid);
  assert.equal((await rpc(...call(LOOKUP,{...lookup,relation:'uses'}))).error.code,invalid);
  assert.deepEqual(read(await rpc(...call(EXPERIMENT,experiment))),{scope:'candidate'});
  const techniques=read(await rpc(...call(LOOKUP,lookup)));
  assert.ok(JSON.stringify(techniques).includes('expendable-minion-roles'));
  assert.deepEqual(read(await rpc(...call(LOOKUP,{profileId,query:'shock'}))),{original:LOOKUP});
  assert.equal(read(await rpc(...call('pob_import_build',{input:'old',format:'code'}))).game,'poe1');
  assert.equal(read(await rpc(...call('pob_import_build',{input:'archive',format:'code',game:'poe2'}))).game,'poe2');
  assert.deepEqual(observed,[experiment]);
  assert.deepEqual(originalImport,[{input:'old',format:'code'}]);
 });
});
