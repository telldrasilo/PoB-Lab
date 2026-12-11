import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createHandler} from '../src/server.mjs';
import {createPoe2ImportAdapter} from '../research/poe2/import-adapter.mjs';
test('dual-game import is opt-in and legacy routing is unchanged',async()=>{
 for(const enabled of [false,true]){
  const calls=[],token='synthetic-dual-import-token-123456';
  const lab={async importBuild(...a){calls.push(['poe1',...a]);return {game:'poe1'};}};
  const poe2Import=enabled?async(...a)=>{calls.push(['poe2',...a]);return {game:'poe2'};}:null;
  const server=http.createServer(createHandler({lab,token,importsEnabled:true,experimentsEnabled:true,poe2Import}));
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const rpc=async(method,params)=>{const res=await fetch('http://127.0.0.1:'+server.address().port+'/mcp',{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});return res.json();};
  const args={input:'fixture',format:'code'},invoke=a=>rpc('tools/call',{name:'pob_import_build',arguments:a});
  try{
   const tool=(await rpc('tools/list')).result.tools.find(t=>t.name==='pob_import_build');
   assert.equal(Object.hasOwn(tool.inputSchema.properties,'game'),enabled);
   await invoke(args);
   assert.deepEqual(calls[0],['poe1','fixture','code',{query:undefined,changes:undefined}]);
   for(const bad of [{...args,game:null},{...args,game:'other'},{...args,game:'poe2',query:{}},{...args,game:'poe2',changes:[]},{...args,game:'poe2',path:'x'}])
    assert.equal((await invoke(bad)).error.message,'INVALID_TOOL_PARAMETERS_ARGUMENTS');
   const r=await invoke({...args,game:'poe2'});
   if(enabled){assert.equal(JSON.parse(r.result.content[0].text).game,'poe2');assert.deepEqual(calls[1],['poe2','fixture','code']);await invoke({...args,game:'poe1'});assert.equal(calls.length,3);}
   else{assert.equal(r.error.message,'INVALID_TOOL_PARAMETERS_ARGUMENTS');assert.equal(calls.length,1);}
  }finally{await new Promise(r=>server.close(r));}
 }
});
test('malformed or wrong-game builds never reach PoE2 supervisor',async()=>{
 let count=0;const a=createPoe2ImportAdapter({inspect:async()=>{count++;}});
 for(const x of ['<PathOfBuilding/>','<PathOfBuilding2/>','https://example.invalid/'])await assert.rejects(a(x,'xml'),/INVALID_POB2_IMPORT/);
 assert.equal(count,0);
});

import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {decodeNativeDeclarations} from '../research/poe2/native-declarations.mjs';
import {OBSERVATION_FIELDS,OBSERVATION_CONTEXT_FIELDS} from '../research/poe2/inspection-result.mjs';
import {readStructureRecord} from '../research/poe2/structure-result.mjs';
const input=await readFile(new URL('../research/poe2/fixtures/public/oracle25.pob.txt',import.meta.url),'utf8');
const p=decodeNativeDeclarations(input,'code'),obs=value=>({value,status:'OBSERVED'});
test('newer weapon declarations refuse public legacy-tree imports before native dispatch',async()=>{
 let count=0;const adapter=createPoe2ImportAdapter({inspect:async()=>{count++;return fixture();}});
 const cases=[
  p.xml.replace('<Items ','<Items weaponSet="3" '),
  p.xml.replace('<ItemSet ','<ItemSet weaponSet="3" '),
  p.xml.replace('</Spec>','<WeaponSet3 nodes=""/></Spec>'),
  p.xml.replace('<Skill ','<Skill set3="true" '),
  p.xml.replace('</ItemSet>','<Slot name="Weapon 1 Set 3" itemId="0"/></ItemSet>'),
 ];
 for(const xml of cases){
  await assert.rejects(adapter(xml,'xml'),/POB2_NATIVE_STRUCTURE_UNSUPPORTED/);
  await assert.rejects(adapter(deflateSync(xml).toString('base64url'),'code'),/POB2_NATIVE_STRUCTURE_UNSUPPORTED/);
 }
 assert.equal(count,0);
 assert.equal((await adapter(input,'code')).game,'poe2');assert.equal(count,1);
});
function fixture(){
 const context=Object.fromEntries(OBSERVATION_CONTEXT_FIELDS.map(k=>[k,{value:null,status:'MISSING'}]));
 for(const [k,v] of Object.entries({version:'0.23.1',targetVersion:p.expected.targetVersion,tree:p.expected.treeVersion,class:p.expected.className,level:p.expected.level,autoLevel:p.expected.autoLevel,activeSpec:p.expected.activeSpec,weaponSet:p.declarations.weaponSet,effective:true}))context[k]=obs(v);
 const stats=Object.fromEntries(OBSERVATION_FIELDS.map(k=>[k,{value:null,status:'MISSING'}]));
 stats.Life=obs(472);stats.TotalDPS=obs(284.89726637756576);
 const structure=readStructureRecord('POB2_STRUCTURE_V1\t'+JSON.stringify([1,p.declarations.skillSet,[1,0,0,0,0,0],[[4739,0,'Normal',false,false]],[],[[1,true,1,null,'UNBOUND',[[1,'Spark','SparkPlayer',2,0,true,'GEM',false]]]], [['Amulet',1,'Bloodstone Amulet','Amulet','NORMAL',0,18,0,0,0]],0]));
 structure.raw='not returned';
 return {structure,game:'poe2',sourceSha256:createHash('sha256').update(p.xml,'utf8').digest('hex'),observation:{game:'poe2',schemaVersion:1,context,stats},structuralVerification:'PARTIAL',declaredActiveStructure:'VERIFIED_NATIVE_ACTIVE_SUBSET',game1_0:'UNVERIFIED',raw:'not returned'};
}
test('bounded projection rejects wrong identity, source and nonfinite values; hides extras',async()=>{
 const good=createPoe2ImportAdapter({inspect:async()=>fixture()});
 const result=await good(input,'code');
 assert.equal(result.observation.stats.Life.value,472);assert.equal(result.raw,undefined);assert.equal(result.structure.raw,undefined);assert.equal(result.structure.skillGroups[0].gems[0].name,'Spark');assert.equal(result.structure.equipped[0].base,'Bloodstone Amulet');
 for(const change of [r=>r.game='poe1',r=>r.sourceSha256='wrong',r=>r.observation.context.class.value='Witch',r=>r.observation.stats.Life.value=Infinity,r=>r.declaredActiveStructure='UNKNOWN',r=>r.structure.activeSkillSet=999,r=>r.structure.tree.allocatedNodes[0].mode=9,r=>r.structure.equipped[0].requirements.level=Infinity]){
  const bad=createPoe2ImportAdapter({inspect:async()=>{const r=fixture();change(r);return r;}});
  await assert.rejects(bad(input,'code'),/POB2_IMPORT_FAILED/);
 }
});
test('busy and unconfirmed child quarantine are adapter-local',async()=>{
 let finish;
 const a=createPoe2ImportAdapter({inspect:()=>new Promise(r=>{finish=r;})});
 const pending=a(input,'code');await assert.rejects(a(input,'code'),/POB2_ENGINE_BUSY/);finish(fixture());await pending;
 let count=0;const b=createPoe2ImportAdapter({inspect:async()=>{count++;throw Error('INSPECT_CLOSE_UNCONFIRMED');}});
 await assert.rejects(b(input,'code'),/POB2_ENGINE_QUARANTINED/);
 await assert.rejects(b(input,'code'),/POB2_ENGINE_QUARANTINED/);assert.equal(count,1);
 const independent=createPoe2ImportAdapter({inspect:async()=>fixture()});assert.equal((await independent(input,'code')).game,'poe2');
});

import {decodeBuildImport} from '../src/import-build.mjs';
import {deflateSync} from 'node:zlib';
import {verifyCandidateProjection} from '../research/poe2/check-import-candidate.mjs';
const legacyXml='<PathOfBuilding><Build level="87" className="Duelist"/><Tree/><Skills/></PathOfBuilding>';
const legacyCode=deflateSync(legacyXml).toString('base64url');
test('fixed native gateway harness exercises real handler without a listener',async()=>{
 let calls=0;
 const r=fixture();delete r.structure.raw;
 assert.deepEqual(await verifyCandidateProjection(input,async(code,format)=>{
  calls++;assert.equal(code,input);assert.equal(format,'code');return r;
 }),r);
 assert.equal(calls,1);
 const failure=Error('INSPECT_ENGINE_FAILED');
 await assert.rejects(verifyCandidateProjection(input,async()=>{throw failure;}),e=>e===failure);
});
test('PoE2 busy, wrong-game and quarantine leave legacy import and status independent',async()=>{
 const token='synthetic-cross-game-token-123456';
 let calls=0,poe1Calls=0,release,entered;
 const started=new Promise(r=>{entered=r;});
 const adapter=createPoe2ImportAdapter({inspect:async()=>{
  calls++;entered();await new Promise(r=>{release=r;});throw Error('INSPECT_CLOSE_UNCONFIRMED');
 }});
 // The legacy decoder is real; its numerical executor is deliberately NOT
 // substituted for native PoE1 acceptance by this contract test.
 const lab={status:()=>({status:'gateway_ready',can_import:true}),async importBuild(code,format){
  const parsed=decodeBuildImport(code,format);poe1Calls++;return {game:'poe1',identity:parsed.expected};
 }};
 const server=http.createServer(createHandler({lab,token,importsEnabled:true,poe2Import:adapter}));
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const call=async(name,args)=>{
  const res=await fetch('http://127.0.0.1:'+server.address().port+'/mcp',{method:'POST',
   headers:{Authorization:'Bearer '+token},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})});
  const reply=await res.json();return reply.result;
 };
 const read=result=>JSON.parse(result.content[0].text);
 const invoke=args=>call('pob_import_build',args);
 const legacy={input:legacyCode,format:'code'},modern={input,format:'code',game:'poe2'};
 try{
  const before=read(await invoke(legacy));
  assert.deepEqual(before,{game:'poe1',identity:{level:87,className:'Duelist'}});
  const wrong=await invoke({...legacy,game:'poe2'});
  assert.equal(wrong.isError,true);assert.equal(wrong.content[0].text,'INVALID_POB2_IMPORT');assert.equal(calls,0);
  const wrongBack=await invoke({input,format:'code'});
  assert.equal(wrongBack.isError,true);assert.equal(wrongBack.content[0].text,'INVALID_POB_IMPORT');
  const pending=invoke(modern);await started;
  const busy=await invoke(modern);assert.equal(busy.content[0].text,'POB2_ENGINE_BUSY');
  assert.deepEqual(read(await invoke({...legacy,game:'poe1'})),before);
  assert.equal(read(await call('pob_status',{})).can_import,true);
  release();const refused=await pending;assert.equal(refused.content[0].text,'POB2_ENGINE_QUARANTINED');
  assert.equal((await invoke(modern)).content[0].text,'POB2_ENGINE_QUARANTINED');
  assert.deepEqual(read(await invoke(legacy)),before);
  assert.equal(read(await call('pob_status',{})).can_import,true);
  assert.equal(calls,1);assert.equal(poe1Calls,3);
 }finally{release?.();server.closeAllConnections();await new Promise(r=>server.close(r));}
});

import {createReadonlyWorker,createReadonlyWorkerClient,encodeWorkerRequest,MAX_WORKER_REQUEST,MAX_WORKER_REPLY} from '../research/poe2/readonly-worker.mjs';
import {createPreparedLinuxReadonlyWorker} from '../research/poe2/linux-readonly-worker.mjs';
test('one-shot worker accepts only a bounded typed inspect request and hides native extras',async()=>{
 let calls=0;
 const make=()=>createReadonlyWorker({inspect:async()=>{calls++;return fixture();}});
 const request=encodeWorkerRequest(input,'code'),w=make();
 const response=JSON.parse((await w(request)).toString('utf8'));
 assert.equal(response.status,'OK');assert.equal(response.result.game,'poe2');
 assert.equal(response.result.raw,undefined);assert.equal(response.result.structure.raw,undefined);
 await assert.rejects(w(request),/POB2_WORKER_PROTOCOL_INVALID/);
 for(const patch of [{game:'poe1'},{operation:'simulate'},{path:'/tmp/other'},{revision:'a'.repeat(40)},{format:'url'}]){
  const bad=Buffer.from(JSON.stringify({...JSON.parse(request),...patch}));
  await assert.rejects(make()(bad),/POB2_WORKER_PROTOCOL_INVALID/);
 }
 await assert.rejects(make()(Buffer.alloc(MAX_WORKER_REQUEST+1)),/POB2_WORKER_PROTOCOL_INVALID/);
 await assert.rejects(make()(Buffer.from([255])),/POB2_WORKER_PROTOCOL_INVALID/);
 const wrong=JSON.parse(await make()(encodeWorkerRequest(legacyCode,'code')));
 assert.equal(wrong.error,'INVALID_POB2_IMPORT');assert.equal(calls,1);
});
test('worker client revalidates source and refuses unconfirmed replies without another dispatch',async()=>{
 const real=createReadonlyWorker({inspect:async()=>fixture()});
 const client=createReadonlyWorkerClient({exchange:real});
 assert.equal((await client(input,'code')).observation.stats.Life.value,472);
 for(const reply of [Buffer.alloc(MAX_WORKER_REPLY+1),Buffer.from('bad'),Buffer.from(JSON.stringify({version:1,game:'poe1',status:'OK',result:{}}))]){
  let calls=0;const a=createReadonlyWorkerClient({exchange:async()=>{calls++;return reply;}});
  await assert.rejects(a(input,'code'),/POB2_ENGINE_QUARANTINED/);
  await assert.rejects(a(input,'code'),/POB2_ENGINE_QUARANTINED/);assert.equal(calls,1);
 }
 const invalid=createReadonlyWorkerClient({exchange:async bytes=>{
  const r=JSON.parse(await createReadonlyWorker({inspect:async()=>fixture()})(bytes));
  r.result.sourceSha256='wrong';return Buffer.from(JSON.stringify(r));
 }});
 await assert.rejects(invalid(input,'code'),/POB2_IMPORT_FAILED/);
 const failed=createReadonlyWorkerClient({exchange:createReadonlyWorker({inspect:async()=>{throw Error('INSPECT_CLOSE_UNCONFIRMED');}})});
 await assert.rejects(failed(input,'code'),/POB2_ENGINE_QUARANTINED/);
});
test('prepared Linux worker without actual isolated snapshot cannot calculate',async()=>{
 const w=createPreparedLinuxReadonlyWorker({work:'/nonexistent-pob-worker-test',parentNamespace:'net:[1]',outerUid:1});
 const r=JSON.parse(await w(encodeWorkerRequest(input,'code')));
 assert.equal(r.status,'ERROR');assert.equal(r.error,'POB2_IMPORT_FAILED');
});
