import {readdir, lstat, realpath, copyFile, readFile, mkdtemp, rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {inspectPinnedXml} from './read-engine.mjs';
import {simulatePinnedXml,validateExperiment} from './simulation.mjs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// Preload only inside upstream's Lua subprocess, never into Windows globally.
const HEADLESS_COMPAT_LOADER = fileURLToPath(new URL('../scripts/lua/headless-compat.lua', import.meta.url));
import {safeBuildName,validateChanges} from './guards.mjs';
import {UpstreamClient} from './upstream.mjs';

export class Lab {
  constructor(config) { this.config=config;this.busy=false; }
  status() { if(this.config.readOnlyBridge) return {service:'pob-lab',status:'gateway_ready',engine:'pinned_headless_readonly',can_simulate:this.config.experimentsEnabled===true,adapter_revision:'330-audit-1',lua_enabled:true,security:'loopback_bearer_and_secure_tunnel',limitations:'GUI skill-part and 3.30 numerical parity are not verified; experiments only on isolated copies'};
  return {service:'pob-lab',status:'gateway_ready',engine:'unverified',engine_profile:this.config.approvedEngine || 'none',lua_enabled:this.config.luaEnabled,can_simulate:Boolean(this.config.luaEnabled && this.config.approvedEngine),warning:'A configured engine is NOT proof of PoB GUI parity'}; }
  async list() {
    const entries=await readdir(this.config.buildsDir,{withFileTypes:true});
    return (await Promise.all(entries.filter(x=>x.isFile() && x.name.toLowerCase().endsWith('.xml')).slice(0,150).map(async x=>{try{return safeBuildName(x.name);}catch{return null;}}))).filter(Boolean).sort();
  }
  async source(name) {
    const valid=safeBuildName(name), root=await realpath(this.config.buildsDir), file=path.join(root,valid);
    const stat=await lstat(file).catch(e=>{if(e.code==='ENOENT')throw Error('BUILD_NOT_FOUND');throw e;}); if(!stat.isFile() || stat.isSymbolicLink() || stat.size>5*1024*1024) throw new Error('BUILD_NOT_ALLOWED');
    if(path.dirname(await realpath(file))!==root) throw new Error('BUILD_OUTSIDE_ROOT');
    return file;
  }
  async withIsolatedBuild(name,fn) {
    if(this.busy) throw new Error('ENGINE_BUSY'); this.busy=true;
    let dir,client;
    try {
      const file=await this.source(name);
      dir=await mkdtemp(path.join(tmpdir(),'pob-lab-'));
      await copyFile(file,path.join(dir,safeBuildName(name)));
      client=new UpstreamClient({entry:this.config.upstreamEntry,timeoutMs:45000,env:{POB_DIRECTORY:dir,POB_LUA_ENABLED:this.config.luaEnabled?'true':'false',POE_TRADE_ENABLED:'false',...(this.config.luaEnabled?{LUA_INIT:'@'+HEADLESS_COMPAT_LOADER}:{}), ...(this.config.pobPath?{POB_PATH:this.config.pobPath}:{}),...(this.config.pobCmd?{POB_CMD:this.config.pobCmd}:{})}});
      await client.connect();return await fn(client);
    } finally {if(client)await client.close();if(dir)await rm(dir,{recursive:true,force:true});this.busy=false;}
  }
  async withRealHeadlessRead(name,operation=inspectPinnedXml) {
    if(this.busy)throw new Error('ENGINE_BUSY');
    this.busy=true;
    let dir;
    try{
      const file=await this.source(name);
      const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
      const original=await readFile(file);
      const expected=digest(original);
      dir=await mkdtemp(path.join(tmpdir(),'pob-lab-mcp-read-'));
      const copy=path.join(dir,'source.xml');
      await copyFile(file,copy);
      const copied=await readFile(copy);
      if(digest(copied)!==expected)throw new Error('ISOLATION_COPY_MISMATCH');
      let snapshot;
      try{snapshot=await operation({xml:copied.toString('utf8'),sourceName:name,config:this.config,scratchDir:dir});}
      finally{
        if(digest(await readFile(file))!==expected)throw new Error('SOURCE_CHANGED_DURING_INSPECTION');
        if(digest(await readFile(copy))!==expected)throw new Error('TEMP_COPY_CHANGED_DURING_INSPECTION');
      }
      return {...snapshot,source_file_unchanged:true};
    }finally{
      try{if(dir)await rm(dir,{recursive:true,force:true});}finally{this.busy=false;}
    }
  }
  async simulateCandidate(name,changes) {
    if(this.config.experimentsEnabled!==true)throw Error('EXPERIMENTS_DISABLED');
    validateExperiment(changes);
    return this.withRealHeadlessRead(name,args=>simulatePinnedXml({...args,changes}));
  }
  async inspect(name,query={}) {
    if(this.config.readOnlyBridge)return this.withRealHeadlessRead(name,args=>inspectPinnedXml({...args,query}));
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
