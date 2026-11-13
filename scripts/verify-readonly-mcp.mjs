// Real Streamable HTTP-style MCP acceptance probe.
// --ci: in-process endpoint and pinned PUBLIC XML fixture; no user builds.
// --live: test already-running owner's local-only MCP using local secret file.
// Never prints credentials, raw XML, equipped item raw mod lines or source paths.
import assert from 'node:assert/strict';
import http from 'node:http';
import {createHash} from 'node:crypto';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {extractEquipmentSignals} from '../src/item-signals.mjs';
import {fileURLToPath} from 'node:url';
import {createHandler,configFromEnv} from '../src/server.mjs';
import {Lab} from '../src/lab.mjs';

const project=fileURLToPath(new URL('../',import.meta.url));
const ci=process.argv.includes('--ci');
const live=process.argv.includes('--live');
if(Number(ci)+Number(live)!==1)throw new Error('Choose --ci or --live');
const token=ci?'mcp-ci-validation-only-123456789abcdef0123456789':
  (await readFile(join(project,'workspace','secrets','mcp-authorization.txt'),'utf8')).trim().replace(/^Bearer /,'');
const acceptedOrigin='https://chatgpt.com';
const headers={Authorization:'Bearer '+token,
  Accept:'application/json, text/event-stream','Content-Type':'application/json'};
let server;
let endpoint;
if(ci){
  const env={...process.env,
    POBLAB_READONLY_MODE:'true',POBLAB_API_TOKEN:token,
    POB_LUA_ENABLED:'true',POBLAB_BUILDS_DIR:process.env.POBLAB_UPSTREAM_ROOT
  };
  const config=configFromEnv(env);
  const lab=new Lab(config);
  server=http.createServer(createHandler({lab,token,allowedOrigin:acceptedOrigin}));
  await new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen(0,'127.0.0.1',resolve);
  });
  endpoint='http://127.0.0.1:'+server.address().port+'/mcp';
}else{
  endpoint='http://127.0.0.1:'+(process.env.POBLAB_PORT||'8765')+'/mcp';
}
const post=async(body,auth=true,extra={})=>{
  const r=await fetch(endpoint,{method:'POST',
    headers:{...headers,...(auth?{}:{Authorization:''}),...extra},
    body:JSON.stringify(body)});
  return {status:r.status,body:r.status===202?null:await r.json()};
};
// Exercise the actual connector-style MCP request metadata on every tool call.
const rpc=(id,method,params)=>({
  jsonrpc:'2.0',id,method,
  params:method==='tools/call'
    ?{...params,_meta:{progressToken:'probe-'+id}}:params
});
try{
  const health=await fetch(endpoint.replace('/mcp','/health'));
  assert.equal(health.status,200,'Local health endpoint unreachable');
  assert.equal((await fetch(endpoint)).status,405,'MCP GET must be 405');
  const unauth=await post(rpc(1,'tools/list'),false);
  assert.equal(unauth.status,401,'MCP endpoint permits unauthenticated calls');
  const origin=await post(rpc(2,'tools/list'),true,{Origin:'https://attacker.invalid'});
  assert.equal(origin.status,403,'Unapproved Origin was accepted');
  const initialized=await post(rpc(3,'initialize',{
    protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'pob-lab-probe',version:'1'}
  }));
  assert.equal(initialized.status,200);
  assert.equal(initialized.body.result.protocolVersion,'2025-03-26');
  const note=await post({jsonrpc:'2.0',method:'notifications/initialized'});
  assert.equal(note.status,202);
  const list=await post(rpc(4,'tools/list',{}));
  assert.equal(list.status,200);
  assert.deepEqual(list.body.result.tools.map(x=>x.name),
    ['pob_status','pob_list_builds','pob_inspect_build']);
  assert.ok(list.body.result.tools.every(x=>x.annotations?.readOnlyHint===true));
  const mutation=await post(rpc(5,'tools/call',{name:'pob_simulate',arguments:{
    build_name:'1.xml',changes:[{type:'level',level:96}]
  }}));
  assert.equal(mutation.body.error?.message,'UNKNOWN_TOOL');
  const invalid=await post(rpc(6,'tools/call',{name:'pob_inspect_build',
    arguments:{build_name:'../user.xml'}}));
  assert.equal(invalid.body.error?.message,'INVALID_BUILD_NAME');
  const status=await post(rpc(7,'tools/call',{name:'pob_status',arguments:{}}));
  assert.equal(status.body.result?.content?.length,1);
  const s=JSON.parse(status.body.result.content[0].text);
  assert.equal(s.can_simulate,false);
  const listing=await post(rpc(8,'tools/call',{name:'pob_list_builds',arguments:{}}));
  const allowed=JSON.parse(listing.body.result.content[0].text).builds;
  assert.ok(Array.isArray(allowed));
  let target;
  if(ci)target='example-build.xml';
  else target=allowed.includes('1.xml')?'1.xml':allowed[0];
  if(!target)throw new Error('NO_BUILD_TO_INSPECT');
  const inputBefore=ci?createHash('sha256').update(await readFile(
    join(process.env.POBLAB_UPSTREAM_ROOT,target))).digest('hex'):null;
  const inspection=await post(rpc(9,'tools/call',{
    name:'pob_inspect_build',arguments:{build_name:target}
  }));
  if(inspection.body.result?.isError)
    throw new Error('REAL_HEADLESS_INSPECTION_TOOL_ERROR: '+inspection.body.result.content[0].text);
  const response=JSON.parse(inspection.body.result.content[0].text);
  assert.equal(response.source,'real_pinned_headless');
  assert.equal(response.source_file_unchanged,true);
  assert.ok(response.build.className);
  assert.ok(Number(response.stats.Life)>0);
  assert.ok(Array.isArray(response.socketGroups)&&Array.isArray(response.equipment.items));
  assert.ok(Object.hasOwn(response.stats,'CritChance'));
  assert.ok(Object.hasOwn(response.stats,'LifeRegen'));
  assert.ok(Array.isArray(response.diagnostics.missingStats));
  assert.ok(Number.isInteger(response.diagnostics.skillGroups));
  assert.ok(response.diagnostics.masteryEntries===null||
    Number.isInteger(response.diagnostics.masteryEntries));
  assert.ok(response.equipment.items.every(item=>Array.isArray(item.modSignals)&&
    item.modSignals.length<=16&&item.modSignals.every(signal=>
      /^[A-Za-z]+$/.test(signal.stat)&&Number.isInteger(signal.value)&&signal.value>0)));
  assert.ok(!JSON.stringify(response.equipment).includes('"raw"'));
  assert.ok(!JSON.stringify(response.diagnostics).includes('"raw"'));
  assert.equal(response.limitations.item_mutations,'DISABLED');
  if(ci){
    const inputAfter=createHash('sha256').update(await readFile(
      join(process.env.POBLAB_UPSTREAM_ROOT,target))).digest('hex');
    assert.equal(inputAfter,inputBefore,'Pinned fixture was changed');
  }
  if(ci){
    // The minimal example-build.xml does not equip its sample Item text in PoB.
    // Use a second, real stock PoB XML with equipped items to test the frozen
    // getItems().raw contract; never log any raw text or write the fixture.
    const source=join(process.env.POBLAB_UPSTREAM_ROOT,'tests','fixtures','occ-vortex.xml');
    const original=await readFile(source);
    const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
    const before=digest(original);
    const scratch=await mkdtemp(join(tmpdir(),'pob-affix-public-ci-'));
    const {PoBLuaApiClient}=await import(pathToFileURL(
      join(process.env.POBLAB_UPSTREAM_ROOT,'build','pobLuaBridge.js')).href);
    const client=new PoBLuaApiClient({
      cwd:process.env.POB_PATH,cmd:process.env.POB_CMD,
      args:[join(process.env.POBLAB_UPSTREAM_ROOT,'lua','vanilla_stdio_bridge.lua')],
      env:{POE_TRADE_ENABLED:'false',POB_API_STDIO:'0',POB_DIRECTORY:scratch,
        LUA_INIT:'@'+process.env.POBLAB_COMPAT_LOADER},
      timeoutMs:90000
    });
    try{
      await client.start();
      await client.loadBuildXml(original.toString('utf8'),'PoB Lab public affix regression');
      const equipped=await client.getItems();
      assert.ok(equipped.some(item=>
        extractEquipmentSignals(item.raw).some(signal=>signal.stat==='flatLife')),
        'Pinned real headless bridge did not return an equipped numeric life affix');
      assert.equal(digest(await readFile(source)),before,
        'Public item-affix fixture was modified');
    }finally{
      await client.stop();
      await rm(scratch,{recursive:true,force:true});
    }
    console.log('PUBLIC_EQUIPMENT_AFFIX_BRIDGE_PASSED');
  }
  console.log('READONLY_MCP_SNAPSHOT: '+JSON.stringify({
    className:response.build.className,ascendancy:response.build.ascendancy,
    level:response.build.level,mainSkill:response.skillSelection.mainSkillNames,
    totalDps:response.stats.TotalDPS,life:response.stats.Life,
    mana:response.stats.Mana,ehp:response.stats.TotalEHP,
    socketGroups:response.socketGroups.length,equippedVisibleSlots:response.equipment.equippedVisibleSlots,
    simulationToolExposed:false,sourceUnchanged:true
  }));
  console.log('RESULT: '+(ci?'READONLY_MCP_REAL_ENGINE_CI_PASSED':'READONLY_LOCAL_MCP_PASSED'));
}finally{
  if(server)await new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()));
}
