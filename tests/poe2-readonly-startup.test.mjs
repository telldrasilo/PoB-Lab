// SPDX-License-Identifier: GPL-3.0-only
// Local files, pure composition and a real temporary gateway process. No VM,
// SSH, native engine, enrollment, installed launcher or owner config is used.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {renameSync} from 'node:fs';
import {writeFile,readFile,rm,link,symlink,realpath,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createPrivateScratch,ensurePrivateDirectory} from '../src/private-directory.mjs';
import {readPoe2StartupConfiguration,preparePoe2ReadonlyStartup,createPoe2ReadonlyStartup,
 readPoe2ExperimentStartupConfiguration,preparePoe2ExperimentStartup,createPoe2ExperimentStartup,
 preparePoe2MigrationStartup} from '../src/poe2-readonly-startup.mjs';
import {createHandler} from '../src/server.mjs';

const config={vmId:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',mac:'00155D000001',hostKeyAlias:'pob-ci',
 projectRevision:'a'.repeat(40),codeDigest:'b'.repeat(64),runtimeDigest:'c'.repeat(64)};
const token='synthetic-startup-token-123456789';
async function fixture(){
 const root=await realpath(await createPrivateScratch(await realpath(tmpdir()),'pob-poe2-startup-'));
 const state=join(root,'state');await ensurePrivateDirectory(state);
 const path=join(state,'poe2-readonly.json');await writeFile(path,JSON.stringify(config),{mode:0o600});
 return {root,state,path};
}

test('optional startup is disabled by default and cannot load anything through an inherited-looking value',async()=>{
 let loads=0;const loadImport=async()=>{loads++;return async()=>({game:'poe2'});};
 for(const enabled of [undefined,false,'true',1]){
  assert.deepEqual(await preparePoe2ReadonlyStartup({enabled,importsEnabled:true,loadImport}),
   {poe2Import:null,state:'DISABLED',reason:null});
 }
 assert.deepEqual(await preparePoe2ReadonlyStartup({enabled:true,importsEnabled:false,loadImport}),
  {poe2Import:null,state:'DISABLED',reason:'POB2_IMPORTS_DISABLED'});
 const env=new Proxy({}, {get(){throw Error('unexpected environment access');}});
 assert.equal((await createPoe2ReadonlyStartup({env})).state,'DISABLED');
 assert.equal(loads,0);
});

test('startup publishes only a function from admitted composition and bounded local refusal reasons',async()=>{
 let calls=0;const importer=async()=>{calls++;return {game:'poe2'};};
 const bound=await preparePoe2ReadonlyStartup({enabled:true,importsEnabled:true,loadImport:async()=>importer});
 assert.deepEqual(bound,{poe2Import:importer,state:'CANDIDATE_BOUND',reason:null});
 assert(Object.isFrozen(bound));assert.equal(calls,0);
 for(const failure of ['POB2_HOST_CONFIG_MISSING','POB2_HOST_CONFIG_INVALID','POB2_HOST_CONFIG_UNVERIFIED',
  'POB2_HOST_COMPONENT_MISSING','private synthetic path or secret']){
  const result=await preparePoe2ReadonlyStartup({enabled:true,importsEnabled:true,loadImport:async()=>{throw Error(failure);}});
  assert.deepEqual(result,{poe2Import:null,state:'UNAVAILABLE',
   reason:failure.startsWith('POB2_')?failure:'POB2_STARTUP_UNVERIFIED'});
  assert(!JSON.stringify(result).includes('private synthetic'));
 }
 assert.equal((await preparePoe2ReadonlyStartup({enabled:true,importsEnabled:true,loadImport:async()=>({})})).reason,
  'POB2_STARTUP_UNVERIFIED');
 // The production entry has no platform, reader or factory override.
 const real=await createPoe2ReadonlyStartup({enabled:true,importsEnabled:true,env:{},platform:'win32',
  loadImport:async()=>importer,createImport:()=>importer});
 assert.equal(real.poe2Import,null);assert.equal(real.state,'UNAVAILABLE');
 assert.equal(real.reason,process.platform==='win32'?'POB2_HOST_CONFIG_INVALID':'POB2_WINDOWS_HOST_REQUIRED');
});

test('experiment startup is independently gated, lazy and reports bounded local failures',async()=>{
 let loads=0,runs=0;
 const transport=async()=>{runs++;throw Error('unexpected engine call');};
 const loadTrial=async()=>{loads++;return transport;};
 for(const enabled of [undefined,false,'true',1]){
  assert.deepEqual(await preparePoe2ExperimentStartup({enabled,loadTrial}),
   {poe2Experiment:null,state:'DISABLED',reason:null});
 }
 const env=new Proxy({}, {get(){throw Error('unexpected environment access');}});
 assert.equal((await createPoe2ExperimentStartup({env})).state,'DISABLED');
 assert.equal(loads,0);
 const bound=await preparePoe2ExperimentStartup({enabled:true,loadTrial});
 assert.equal(bound.state,'CANDIDATE_BOUND');assert.equal(typeof bound.poe2Experiment,'function');
 assert(Object.isFrozen(bound));assert.equal(loads,1);assert.equal(runs,0);
 for(const [message,reason] of [['POB2_HOST_CONFIG_MISSING','POB2_HOST_CONFIG_MISSING'],
  ['private local detail','POB2_STARTUP_UNVERIFIED']]){
  assert.deepEqual(await preparePoe2ExperimentStartup({enabled:true,loadTrial:async()=>{throw Error(message);}}),
   {poe2Experiment:null,state:'UNAVAILABLE',reason});
 }
 const real=await createPoe2ExperimentStartup({enabled:true,env:{},platform:'win32',loadTrial});
 assert.equal(real.poe2Experiment,null);assert.equal(real.state,'UNAVAILABLE');
 assert.equal(real.reason,process.platform==='win32'?'POB2_HOST_CONFIG_INVALID':'POB2_WINDOWS_HOST_REQUIRED');
 assert.equal(loads,1);assert.equal(runs,0);
});

test('the experiment reader requires its own ordinary private host configuration',async()=>{
 const f=await fixture();
 try{
  // A Build Lab config with valid identity fields cannot admit experiments.
  await writeFile(join(f.state,'poe2-build-lab.json'),JSON.stringify(config),{mode:0o600});
  await assert.rejects(readPoe2ExperimentStartupConfiguration(f.state),/POB2_HOST_CONFIG_MISSING/);
  const path=join(f.state,'poe2-experiment.json');
  await writeFile(path,JSON.stringify({...config,projectRevision:'d'.repeat(40)}),{mode:0o600});
  const result=await readPoe2ExperimentStartupConfiguration(f.state);
  assert.deepEqual(result,{...config,projectRevision:'d'.repeat(40)});assert(Object.isFrozen(result));
  assert.deepEqual(await readPoe2StartupConfiguration(f.state),config);
 }finally{await rm(f.root,{recursive:true,force:true});}
});

test('configuration read is bounded, stable and immutable without writing private state',async()=>{
 const f=await fixture();
 try{
  const bytes=Buffer.from('\ufeff'+JSON.stringify(config,null,2)+'\r\n');
  await writeFile(f.path,bytes);
  const before=await readdir(f.state),loaded=await readPoe2StartupConfiguration(f.state);
  assert.deepEqual(loaded,config);assert(Object.isFrozen(loaded));
  assert.deepEqual(await readFile(f.path),bytes);assert.deepEqual(await readdir(f.state),before);
 }finally{await rm(f.root,{recursive:true,force:true});}
});

test('configuration refuses missing, malformed, oversized and linked files without exposing their contents',async()=>{
 const f=await fixture();
 try{
  for(const bytes of [Buffer.alloc(0),Buffer.alloc(2049,32),Buffer.from([255]),Buffer.from('private synthetic invalid JSON')]){
   await writeFile(f.path,bytes);
   await assert.rejects(readPoe2StartupConfiguration(f.state),{message:'POB2_HOST_CONFIG_INVALID'});
  }
  await writeFile(f.path,JSON.stringify(config));
  await link(f.path,join(f.state,'second-name'));
  await assert.rejects(readPoe2StartupConfiguration(f.state),{message:'POB2_HOST_CONFIG_INVALID'});
  await rm(join(f.state,'second-name'));
  const alias=join(f.root,'alias');await symlink(f.state,alias,process.platform==='win32'?'junction':'dir');
  await assert.rejects(readPoe2StartupConfiguration(alias),{message:'POB2_HOST_CONFIG_UNVERIFIED'});
  await rm(f.path);
  await assert.rejects(readPoe2StartupConfiguration(f.state),{message:'POB2_HOST_CONFIG_MISSING'});
  await assert.rejects(readPoe2StartupConfiguration('relative'),{message:'POB2_HOST_CONFIG_INVALID'});
 }finally{await rm(f.root,{recursive:true,force:true});}
});

test('configuration identity change while ACL checks settle refuses the replacement',async()=>{
 const f=await fixture();
 try{
  const replacement=join(f.state,'replacement.json');
  await writeFile(replacement,JSON.stringify({...config,codeDigest:'d'.repeat(64)}));
  const pending=readPoe2StartupConfiguration(f.state);
  renameSync(replacement,f.path);
  await assert.rejects(pending,{message:'POB2_HOST_CONFIG_UNVERIFIED'});
  assert.equal(JSON.parse(await readFile(f.path,'utf8')).codeDigest,'d'.repeat(64));
 }finally{await rm(f.root,{recursive:true,force:true});}
});

test('optional binding keeps legacy import/status and advertises the existing game schema only when admitted',async()=>{
 for(const mode of ['DISABLED','UNAVAILABLE','CANDIDATE_BOUND']){
  const calls=[];
  const prepared=await preparePoe2ReadonlyStartup({enabled:mode!=='DISABLED',importsEnabled:true,loadImport:async()=>{
   if(mode==='UNAVAILABLE')throw Error('POB2_HOST_CONFIG_MISSING');
   return async(input,format)=>{calls.push(['poe2',input,format]);return {game:'poe2'};};
  }});
  const lab={status:()=>({status:'legacy-ready'}),async importBuild(...args){calls.push(['poe1',...args]);return {game:'poe1'};}};
  const server=http.createServer(createHandler({lab,token,importsEnabled:true,poe2Import:prepared.poe2Import}));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const rpc=async(method,params)=>{
   const r=await fetch('http://127.0.0.1:'+server.address().port+'/mcp',{method:'POST',headers:{Authorization:'Bearer '+token},
    body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(3000)});
   return r.json();
  };
  const invoke=args=>rpc('tools/call',{name:'pob_import_build',arguments:args}),args={input:'fixture',format:'code'};
  try{
   const catalog=(await rpc('tools/list')).result.tools;
   assert.equal(Object.hasOwn(catalog.find(tool=>tool.name==='pob_import_build').inputSchema.properties,'game'),mode==='CANDIDATE_BOUND');
   assert.deepEqual(JSON.parse((await rpc('tools/call',{name:'pob_status',arguments:{}})).result.content[0].text),{status:'legacy-ready'});
   assert.equal(calls.length,0);
   assert.equal(JSON.parse((await invoke(args)).result.content[0].text).game,'poe1');
   const modern=await invoke({...args,game:'poe2'});
   if(mode==='CANDIDATE_BOUND'){
    assert.equal(JSON.parse(modern.result.content[0].text).game,'poe2');
    assert.equal(JSON.parse((await invoke({...args,game:'poe1'})).result.content[0].text).game,'poe1');
    assert.deepEqual(calls.map(call=>call[0]),['poe1','poe2','poe1']);
   }else{
    assert.equal(modern.error.message,'INVALID_TOOL_PARAMETERS_ARGUMENTS');
    assert.deepEqual(calls.map(call=>call[0]),['poe1']);
   }
  }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
 }
});

test('real server main remains available when optional PoE2 startup is disabled or unconfigured',{timeout:30000},async()=>{
 const root=await realpath(await createPrivateScratch(await realpath(tmpdir()),'pob-main-startup-'));
 const entry=fileURLToPath(new URL('../src/server.mjs',import.meta.url));
 try{
  for(const enabled of ['false','true']){
   const reservation=http.createServer();await new Promise(resolve=>reservation.listen(0,'127.0.0.1',resolve));
   const port=reservation.address().port;await new Promise(resolve=>reservation.close(resolve));
   const env={...process.env,LOCALAPPDATA:root,POBLAB_READONLY_MODE:'true',POBLAB_API_TOKEN:token,
    POBLAB_BUILDS_DIR:root,POBLAB_UPSTREAM_ROOT:root,POB_PATH:root,POB_CMD:process.execPath,
    POBLAB_COMPAT_LOADER:join(root,'unused.lua'),POB_LUA_ENABLED:'true',POBLAB_ENABLE_IMPORTS:'true',
    POBLAB_ENABLE_EXPERIMENTS:'false',POBLAB_ENABLE_LOCAL_CI:'false',POBLAB_ENABLE_POE2_IMPORTS:enabled,
    POBLAB_PORT:String(port),POBLAB_ALLOWED_ORIGIN:''};
   for(const name of ['NODE_OPTIONS','NODE_PATH','POBLAB_LIFECYCLE_EPOCH'])delete env[name];
   const child=spawn(process.execPath,[entry],{env,stdio:['ignore','pipe','pipe']});
   let output='',errorText='',readyTimer,closeTimer;
   const closed=new Promise(resolve=>child.once('close',resolve));
   const ready=new Promise((resolve,reject)=>{
    readyTimer=setTimeout(()=>reject(Error('FIXTURE_GATEWAY_START_TIMEOUT')),10000);
    child.once('error',reject);child.once('close',()=>reject(Error('FIXTURE_GATEWAY_EARLY_EXIT')));
    child.stdout.on('data',bytes=>{
     output+=bytes.toString();if(output.length>8192)reject(Error('FIXTURE_GATEWAY_OUTPUT_LIMIT'));
     if(output.includes('PoB Lab secure MCP')){clearTimeout(readyTimer);resolve();}
    });
    child.stderr.on('data',bytes=>{errorText+=bytes.toString();if(errorText.length>8192)reject(Error('FIXTURE_GATEWAY_OUTPUT_LIMIT'));});
   });
   try{
    await ready;
    const rpc=async(method,params)=>{
     const r=await fetch('http://127.0.0.1:'+port+'/mcp',{method:'POST',headers:{Authorization:'Bearer '+token},
      body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(3000)});
     return r.json();
    };
    const catalog=(await rpc('tools/list')).result.tools;
    assert.equal(Object.hasOwn(catalog.find(tool=>tool.name==='pob_import_build').inputSchema.properties,'game'),false);
    const status=JSON.parse((await rpc('tools/call',{name:'pob_status',arguments:{}})).result.content[0].text);
    assert.equal(status.status,'gateway_ready');assert.equal(status.can_import,true);
    const modern=await rpc('tools/call',{name:'pob_import_build',arguments:{input:'fixture',format:'code',game:'poe2'}});
    assert.equal(modern.error.message,'INVALID_TOOL_PARAMETERS_ARGUMENTS');
    assert.equal(output.includes('PoE2 read-only binding UNAVAILABLE'),enabled==='true');
    assert.equal(errorText,'');assert(!output.includes(root));assert(!output.includes(token));
   }finally{
    clearTimeout(readyTimer);if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');
    try{await Promise.race([closed,new Promise((_,reject)=>{closeTimer=setTimeout(()=>reject(Error('FIXTURE_GATEWAY_CLOSE_UNCONFIRMED')),5000);})]);}
    finally{clearTimeout(closeTimer);}
   }
  }
 }finally{await rm(root,{recursive:true,force:true});}
});

test('1.0 startup preserves historical import if the new binding is unavailable',async()=>{
 const old=async()=>({game:'poe2',profile:'historical'});
 let loads=0,executions=0;
 const loadTrial=async()=>{loads++;return async()=>{executions++;throw Error('NOT_EXPECTED');};};
 const disabled=await preparePoe2MigrationStartup({historicalImport:old,loadTrial});
 assert.equal(disabled.state,'DISABLED');assert.equal(disabled.poe2Import,old);
 assert.equal(disabled.poe2Migration,null);assert.equal(loads,0);
 const missing=await preparePoe2MigrationStartup({enabled:true,historicalImport:old,
  loadTrial:async()=>{throw Error('POB2_HOST_CONFIG_MISSING');}});
 assert.equal(missing.state,'UNAVAILABLE');assert.equal(missing.poe2Import,old);assert.equal(missing.poe2Migration,null);
 const bound=await preparePoe2MigrationStartup({enabled:true,historicalImport:old,loadTrial});
 assert.equal(bound.state,'CANDIDATE_BOUND');assert.equal(typeof bound.poe2Import,'function');
 assert.equal(typeof bound.poe2Migration,'function');assert.equal(loads,1);assert.equal(executions,0);
});
