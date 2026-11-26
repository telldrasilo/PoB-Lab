import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {pinnedBridgeEnvironment,isolatedUpstreamEnvironment} from '../src/child-env.mjs';

const secretKeys=['POBLAB_API_TOKEN','CONTROL_PLANE_API_KEY','POE_SESSION_ID','UNRELATED_PRIVATE_TOKEN',
  'NODE_OPTIONS','POB_DEBUG','HTTP_PROXY','NODE_V8_COVERAGE'];
function syntheticParent(){
  return {...process.env,...Object.fromEntries(secretKeys.map(k=>[k,'synthetic-secret'])),
    PoBlAb_ApI_ToKeN:'synthetic-alias',Lua_Path:'parent-alias',Poe_Trade_Enabled:'true',
    LUA_PATH:'parent-lua-path',LUA_CPATH:'parent-lua-cpath',POB_API_STDIO:'1',
    POE_TRADE_ENABLED:'true',POB_DIRECTORY:'owner-builds',LUA_INIT:'@untrusted-loader'};
}
function inspectChild(env){
  // Report only booleans and synthetic path markers; do not print inherited values.
  const code=`const keys=${JSON.stringify(secretKeys)};console.log(JSON.stringify({
    leaked:keys.filter(k=>Object.keys(process.env).some(actual=>actual.toUpperCase()===k)),
    trade:process.env.POE_TRADE_ENABLED,stdio:process.env.POB_API_STDIO,
    scratch:process.env.POB_DIRECTORY,loader:process.env.LUA_INIT,
    luaPath:process.env.LUA_PATH,luaCPath:process.env.LUA_CPATH,
    hasPath:Object.keys(process.env).some(k=>k.toUpperCase()==='PATH')
  }))`;
  const result=spawnSync(process.execPath,['-e',code],{env,encoding:'utf8',timeout:10000,windowsHide:true});
  assert.ifError(result.error);
  assert.equal(result.status,0,'synthetic child must start');
  return JSON.parse(result.stdout);
}

test('pinned merge masks inherited secrets while preserving generated Lua paths',()=>{
  const parent=syntheticParent(),before={...parent};
  const overrides=pinnedBridgeEnvironment({scratchDir:'scratch-fixture',compatLoader:'compat-fixture'},parent);
  // Exact merge order from pinned pobLuaBridge.ts start().
  const env={...parent,POB_API_STDIO:'1',LUA_PATH:'generated-lua',LUA_CPATH:'generated-cpath',...overrides};
  const result=inspectChild(env);
  assert.deepEqual(result.leaked,[]);
  assert.equal(result.trade,'false');
  assert.equal(result.stdio,'0');
  assert.equal(result.scratch,'scratch-fixture');
  assert.equal(result.loader,'@compat-fixture');
  assert.equal(result.luaPath,'generated-lua');
  assert.equal(result.luaCPath,'generated-cpath');
  assert.equal(result.hasPath,true);
  // Avoid dumping inherited environment values even if this assertion fails.
  assert.equal(Object.keys(parent).length===Object.keys(before).length&&
    Object.keys(before).every(k=>parent[k]===before[k]),true);
});

test('Windows runtime keys are case-insensitive and aliases cannot override pinned settings',()=>{
  const parent={Path:'system-path',SystemRoot:'system-root',PoBlAb_ApI_ToKeN:'secret',
    Lua_Path:'inherited',Poe_Trade_Enabled:'true',LUA_PATH:'inherited-canonical'};
  const mask=pinnedBridgeEnvironment({scratchDir:'scratch',compatLoader:'compat'},parent,'win32');
  assert.ok(!Object.hasOwn(mask,'Path'));
  assert.ok(!Object.hasOwn(mask,'SystemRoot'));
  for(const k of ['PoBlAb_ApI_ToKeN','Lua_Path','Poe_Trade_Enabled']){
    assert.ok(Object.hasOwn(mask,k));assert.equal(mask[k],undefined);
  }
  assert.ok(!Object.hasOwn(mask,'LUA_PATH'));
  assert.equal(mask.POE_TRADE_ENABLED,'false');
});

test('legacy child receives only runtime and approved local options, never Trade or secrets',()=>{
  const parent=syntheticParent();
  const env=isolatedUpstreamEnvironment({POB_DIRECTORY:'scratch-fixture',
    LUA_INIT:'@compat-fixture',POE_TRADE_ENABLED:'true'},parent);
  const result=inspectChild(env);
  assert.deepEqual(result.leaked,[]);
  assert.equal(result.trade,'false');
  assert.equal(result.scratch,'scratch-fixture');
  assert.equal(result.loader,'@compat-fixture');
  assert.equal(result.hasPath,true);
  assert.equal(result.luaPath,undefined);
  assert.equal(result.luaCPath,undefined);
  assert.throws(()=>isolatedUpstreamEnvironment({POBLAB_API_TOKEN:'synthetic-secret'},parent),
    /UNSAFE_CHILD_ENV_OVERRIDE/);
});
