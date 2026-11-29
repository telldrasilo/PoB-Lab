import {lstat, realpath, open, writeFile, readFile, rm} from 'node:fs/promises';
import {TextDecoder} from 'node:util';
import {createHash} from 'node:crypto';
import {inspectPinnedXml} from './read-engine.mjs';
import {decodeBuildImport} from './import-build.mjs';
import {simulatePinnedXml,validateExperiment} from './simulation.mjs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// Preload only inside upstream's Lua subprocess, never into Windows globally.
const HEADLESS_COMPAT_LOADER = fileURLToPath(new URL('../scripts/lua/headless-compat.lua', import.meta.url));
import {safeBuildName,validateChanges,assertPobXml,MAX_XML_BYTES} from './guards.mjs';
import {UpstreamClient} from './upstream.mjs';
import {listBuildNames} from './build-catalog.mjs';
import {validateQuery} from './research.mjs';
import {sameFileSnapshot,protectedReadFlags} from './file-identity.mjs';
import {createPrivateScratch} from './private-directory.mjs';
import {saveVerifiedVariant,assertSeparateVariantWorkspace} from './variant-store.mjs';
import {inspectVerifiedVariant,listStoredVariants} from './variant-inspect.mjs';

// Read through one handle, bounded even if the file grows after lstat.
// Compare pathname and opened-file identity before and after reading. On
// Windows this is defense in depth, not a guarantee against hostile reparse races.
const allowedFile=s=>s.isFile()&&!s.isSymbolicLink()&&s.nlink===1n&&s.size<=BigInt(MAX_XML_BYTES);
async function readBoundedXml(file){
 const before=await lstat(file,{bigint:true});
 if(!allowedFile(before)||await realpath(file)!==file)throw Error('BUILD_NOT_ALLOWED');
 const handle=await open(file,protectedReadFlags());
 try{
  const opened=await handle.stat({bigint:true});
  if(!allowedFile(opened)||!sameFileSnapshot(before,opened)||await realpath(file)!==file)throw Error('BUILD_CHANGED_DURING_READ');
  // Size conversion is safe only after the exact bounded check above.
  const buf=Buffer.alloc(Number(opened.size)+1);
  let total=0;
  while(total<buf.length){
   const {bytesRead}=await handle.read(buf,total,buf.length-total,null);
   if(!bytesRead)break;
   total+=bytesRead;
  }
  const after=await handle.stat({bigint:true}),named=await lstat(file,{bigint:true});
  if(BigInt(total)!==opened.size||!allowedFile(after)||!allowedFile(named)||!sameFileSnapshot(opened,after)||!sameFileSnapshot(after,named)||await realpath(file)!==file)throw Error('BUILD_CHANGED_DURING_READ');
  const bytes=buf.subarray(0,total);
  let xml;
  try{xml=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{throw Error('INVALID_POB_XML');}
  assertPobXml(xml);
  return bytes;
 }finally{await handle.close();}
}

export class Lab {
  constructor(config) { this.config=config;this.busy=false;this.engineQuarantined=false; }
  status() { if(this.engineQuarantined)return {service:'pob-lab',status:'ENGINE_QUARANTINED',can_simulate:false,can_import:false,warning:'Previous child close was not confirmed; owner-local service recovery required.'}; if(this.config.readOnlyBridge) return {service:'pob-lab',status:'gateway_ready',engine:'pinned_headless_readonly',can_simulate:this.config.experimentsEnabled===true,can_import:this.config.importsEnabled===true,adapter_revision:'330-bounded-import-1',lua_enabled:true,security:'loopback_bearer_and_secure_tunnel',limitations:'GUI skill-part and 3.30 numerical parity are not verified; experiments only on isolated copies'};
  return {service:'pob-lab',status:'gateway_ready',engine:'unverified',engine_profile:this.config.approvedEngine || 'none',lua_enabled:this.config.luaEnabled,can_simulate:Boolean(this.config.luaEnabled && this.config.approvedEngine),warning:'A configured engine is NOT proof of PoB GUI parity'}; }
  async list() {
    return listBuildNames(this.config.buildsDir);
  }
  async source(name) {
    const valid=safeBuildName(name), root=await realpath(this.config.buildsDir), file=path.join(root,valid);
    const stat=await lstat(file).catch(e=>{if(e.code==='ENOENT')throw Error('BUILD_NOT_FOUND');throw e;}); if(!stat.isFile() || stat.isSymbolicLink() || stat.nlink!==1 || stat.size>MAX_XML_BYTES) throw new Error('BUILD_NOT_ALLOWED');
    if(path.dirname(await realpath(file))!==root) throw new Error('BUILD_OUTSIDE_ROOT');
    return file;
  }
  async withIsolatedBuild(name,fn) {
    if(this.engineQuarantined)throw Error('ENGINE_QUARANTINED');
    if(this.busy) throw new Error('ENGINE_BUSY'); this.busy=true;
    let dir,client;
    try {
      const file=await this.source(name);
      dir=await createPrivateScratch(await realpath(tmpdir()),'pob-lab-');
      const original=await readBoundedXml(file);
      await writeFile(path.join(dir,safeBuildName(name)),original,{flag:'wx',mode:0o600});
      client=new UpstreamClient({entry:this.config.upstreamEntry,timeoutMs:45000,env:{POB_DIRECTORY:dir,POB_LUA_ENABLED:this.config.luaEnabled?'true':'false',POE_TRADE_ENABLED:'false',...(this.config.luaEnabled?{LUA_INIT:'@'+HEADLESS_COMPAT_LOADER}:{}), ...(this.config.pobPath?{POB_PATH:this.config.pobPath}:{}),...(this.config.pobCmd?{POB_CMD:this.config.pobCmd}:{})}});
      await client.connect();return await fn(client);
    } finally {if(client)await client.close();if(dir)await rm(dir,{recursive:true,force:true});this.busy=false;}
  }
  async withRealHeadlessRead(name,operation=inspectPinnedXml) {
    if(this.engineQuarantined)throw Error('ENGINE_QUARANTINED');
    if(this.busy)throw new Error('ENGINE_BUSY');
    this.busy=true;
    let dir;
    try{
      const file=await this.source(name);
      const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
      const original=await readBoundedXml(file);
      const expected=digest(original);
      dir=await createPrivateScratch(await realpath(tmpdir()),'pob-lab-mcp-read-');
      // Windows TEMP can be an 8.3 alias or differ in canonical casing.
      // Canonicalize the newly created directory, not the untrusted file.
      dir=await realpath(dir);
      const copy=path.join(dir,'source.xml');
      await writeFile(copy,original,{flag:'wx',mode:0o600});
      const copied=await readBoundedXml(copy);
      if(digest(copied)!==expected)throw new Error('ISOLATION_COPY_MISMATCH');
      let snapshot;
      try{snapshot=await operation({xml:copied.toString('utf8'),sourceName:name,config:this.config,scratchDir:dir,sourceSha256:expected});}
      catch(e){if(e?.message==='BRIDGE_CLOSE_TIMEOUT')this.engineQuarantined=true;throw e;}
      finally{
        if(digest(await readBoundedXml(file))!==expected)throw new Error('SOURCE_CHANGED_DURING_INSPECTION');
        if(digest(await readBoundedXml(copy))!==expected)throw new Error('TEMP_COPY_CHANGED_DURING_INSPECTION');
      }
      return {...snapshot,source_sha256:expected,source_file_unchanged:true};
    }finally{
      // Never recursively delete the work directory of a child whose close
      // was not confirmed. Keep it private for local operator recovery.
      try{if(dir&&!this.engineQuarantined)await rm(dir,{recursive:true,force:true});}finally{this.busy=false;}
    }
  }
  // Imported source is immutable request data, not a named Builds file.
  // Share the same engine admission/quarantine and never persist the payload.
  async importBuild(input,format,{query,changes}={}) {
    if(this.config.readOnlyBridge!==true||this.config.importsEnabled!==true)throw Error('IMPORTS_DISABLED');
    if(this.engineQuarantined)throw Error('ENGINE_QUARANTINED');
    if(this.busy)throw Error('ENGINE_BUSY');
    if(changes!==undefined){
      if(this.config.experimentsEnabled!==true)throw Error('EXPERIMENTS_DISABLED');
      if(query!==undefined)throw Error('INVALID_IMPORT_OPERATION');
      validateExperiment(changes);changes=structuredClone(changes);
    }else{validateQuery(query);query=structuredClone(query??{});}
    const {xml,expected}=decodeBuildImport(input,format);
    const digest=createHash('sha256').update(xml,'utf8').digest('hex');
    this.busy=true;
    let dir;
    try{
      dir=await createPrivateScratch(await realpath(tmpdir()),'pob-lab-import-');
      const args={xml,expectedImport:expected,sourceName:'Imported.xml',config:this.config,scratchDir:dir,sourceSha256:digest};
      let result;
      try{result=changes===undefined?await inspectPinnedXml({...args,query}):await simulatePinnedXml({...args,changes});}
      catch(e){if(e?.message==='BRIDGE_CLOSE_TIMEOUT')this.engineQuarantined=true;throw e;}
      return {...result,source_kind:'supplied_import',source_sha256:digest,source_payload_unchanged:true,source_saved:false};
    }finally{try{if(dir&&!this.engineQuarantined)await rm(dir,{recursive:true,force:true});}finally{this.busy=false;}}
  }
  async simulateCandidate(name,changes) {
    if(this.config.experimentsEnabled!==true)throw Error('EXPERIMENTS_DISABLED');
    // Freeze the validated request before the first asynchronous file read.
    validateExperiment(changes);changes=structuredClone(changes);
    return this.withRealHeadlessRead(name,args=>simulatePinnedXml({...args,changes}));
  }
  // Owner-local internal operation, intentionally absent from the public MCP catalog.
  // Do not write until fresh-engine parity and source immutability both succeed.
  async saveCandidateVariant(name,changes,{signal}={}) {
    if(this.config.experimentsEnabled!==true||this.config.privateVariantsEnabled!==true)
      throw Error('PRIVATE_VARIANTS_DISABLED');
    validateExperiment(changes);changes=structuredClone(changes);
    if(signal?.aborted)throw Error('VARIANT_CANCELLED');
    await assertSeparateVariantWorkspace(this.config.buildsDir);
    const result=await this.withRealHeadlessRead(name,async args=>{
      const verified=await simulatePinnedXml({...args,changes,captureXml:true});
      return {...verified,_internal_source_sha256:args.sourceSha256};
    });
    const lock=JSON.parse(await readFile(new URL('../docs/UPSTREAM_LOCK.json',import.meta.url),'utf8'));
    const enginePins={pob_engine:lock?.pob_engine?.commit,pob_mcp:lock?.pob_mcp?.commit,luajit:lock?.luajit?.commit};
    if(signal?.aborted)throw Error('VARIANT_CANCELLED');
    await assertSeparateVariantWorkspace(this.config.buildsDir);
    return await saveVerifiedVariant({verified:result,sourceSha256:result._internal_source_sha256,changes,enginePins,signal});
  }
  // Trusted internal retrieval only: verify checksum before returning a
  // sanitized manifest summary. No public MCP export/list/read operation.
  async inspectStoredCandidate(id) {
    if(this.config.experimentsEnabled!==true||this.config.privateVariantsEnabled!==true)
      throw Error('PRIVATE_VARIANTS_DISABLED');
    await assertSeparateVariantWorkspace(this.config.buildsDir);
    return inspectVerifiedVariant(id);
  }
  async listStoredCandidates(limit=20) {
    if(this.config.experimentsEnabled!==true||this.config.privateVariantsEnabled!==true)
      throw Error('PRIVATE_VARIANTS_DISABLED');
    await assertSeparateVariantWorkspace(this.config.buildsDir);
    return listStoredVariants({limit});
  }
  async inspect(name,query={}) {
    if(this.config.readOnlyBridge){
      // Capture the validated query before awaiting source or engine work.
      validateQuery(query);query=structuredClone(query);
      return this.withRealHeadlessRead(name,args=>inspectPinnedXml({...args,query}));
    }
    return this.withIsolatedBuild(name, async client => {
      const xml=await client.tool('analyze_build',{build_name:name});
      if(!this.config.luaEnabled) return {source:'xml_only',build_name:name,result:xml,warning:'XML stats may be cached; not a recalculation'};
      await client.tool('lua_start');await client.tool('lua_load_build',{build_name:name});
      const caps=await client.tool('lua_get_capabilities');const stats=await client.tool('lua_get_stats',{category:'all'});
      return {source:'pob_lua',build_name:name,capabilities:caps,stats,summary:xml,engine_profile:this.config.approvedEngine||'unverified'};
    });
  }
  async simulate(name,changes) {
    if(!this.config.luaEnabled || !this.config.approvedEngine) throw new Error('ENGINE_NOT_APPROVED_FOR_SIMULATION');
    const operations=validateChanges(changes);
    return this.withIsolatedBuild(name,async client=>{
      await client.tool('lua_start');await client.tool('lua_load_build',{build_name:name});
      const baseline=await client.tool('lua_get_stats',{category:'all'});
      const steps=[];
      for(const op of operations){steps.push({tool:op.tool,result:await client.tool(op.tool,op.arguments)});}
      const candidate=await client.tool('lua_get_stats',{category:'all'});
      return {build_name:name,engine_profile:this.config.approvedEngine,baseline,candidate,operations:operations.map(x=>x.tool),warning:'Comparison valid only with identical enemy/skill scenario; no GUI parity claimed. No source file modified.'};
    });
  }
}
