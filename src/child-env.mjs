// Child environment isolation for the pinned PoB bridge and legacy stdio client.
// The pinned upstream start() spreads process.env, generated Lua search paths,
// then options.env. Undefined entries in the final Node spawn env are omitted.
const runtimeKeys=new Set([
  'PATH','SYSTEMROOT','WINDIR','SYSTEMDRIVE','COMSPEC','PATHEXT','TEMP','TMP','TMPDIR',
  'HOME','USERPROFILE','HOMEDRIVE','HOMEPATH','APPDATA','LOCALAPPDATA','PROGRAMDATA',
  'PROGRAMFILES','PROGRAMFILES(X86)','PROGRAMW6432','COMMONPROGRAMFILES',
  'COMMONPROGRAMFILES(X86)','COMMONPROGRAMW6432','PROCESSOR_ARCHITECTURE',
  'PROCESSOR_ARCHITEW6432','NUMBER_OF_PROCESSORS','OS','LANG','LC_ALL','LC_CTYPE','TZ'
]);
const generatedBridgeKeys=new Set(['LUA_PATH','LUA_CPATH','POB_API_STDIO']);
const legacyOverrideKeys=new Set([
  'POB_DIRECTORY','POB_LUA_ENABLED','POE_TRADE_ENABLED','LUA_INIT','POB_PATH','POB_CMD'
]);
const isRuntime=(key,platform)=>runtimeKeys.has(platform==='win32'?key.toUpperCase():key);

// Called after adapter preparation, immediately before constructing/starting
// the pinned client. The gateway does not change process.env during requests.
// Never mutate global process.env. This is not an OS sandbox, and the merge
// behavior must be rechecked if the pinned upstream implementation changes.
export function pinnedBridgeEnvironment({scratchDir,compatLoader},parent=process.env,platform=process.platform){
  const mask=Object.fromEntries(Object.keys(parent)
    .filter(key=>!isRuntime(key,platform)&&!generatedBridgeKeys.has(key))
    .map(key=>[key,undefined]));
  return {...mask,
    NODE_V8_COVERAGE:undefined,
    POE_TRADE_ENABLED:'false',POB_API_STDIO:'0',
    POB_DIRECTORY:scratchDir,LUA_INIT:'@'+compatLoader};
}

// The older stdio client controls spawn directly; no upstream merge needed.
// Accept only the existing trusted local overrides and always disable Trade.
export function isolatedUpstreamEnvironment(overrides={},parent=process.env,platform=process.platform){
  for(const [key,value] of Object.entries(overrides)){
    if(!legacyOverrideKeys.has(key)||typeof value!=='string')throw Error('UNSAFE_CHILD_ENV_OVERRIDE');
  }
  const runtime=Object.fromEntries(Object.entries(parent).filter(([key])=>isRuntime(key,platform)));
  return {...runtime,...overrides,POE_TRADE_ENABLED:'false',NODE_V8_COVERAGE:undefined};
}

// Primary transport directly owns spawn; never inherit arbitrary variables.
export function isolatedPinnedEnvironment({scratchDir,compatLoader,luaPath,luaCPath},parent=process.env,platform=process.platform){
 const runtime=Object.fromEntries(Object.entries(parent).filter(([key,value])=>isRuntime(key,platform)&&typeof value==='string'));
 return {...runtime,POE_TRADE_ENABLED:'false',POB_API_STDIO:'0',POB_DIRECTORY:scratchDir,LUA_INIT:'@'+compatLoader,LUA_PATH:luaPath,LUA_CPATH:luaCPath};
}
