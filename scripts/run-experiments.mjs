// Controlled, offline, one-variable-at-a-time PoB experiments.
// Runs ONLY from the operator's local Windows shell, never from the MCP gateway.
// Each candidate gets a new LuaJIT process and a private copy of an explicit XML.
// Input XML, source paths and raw gear/skills are NEVER written to the report.
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {constants} from 'node:fs';
import {copyFile,lstat,readFile,realpath,mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,extname,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const [sourceArg,outputArg] = process.argv.slice(2);
if(!sourceArg || !outputArg) throw new Error('Usage: node run-experiments.mjs <source.xml> <workspace report.json>');
const source=resolve(sourceArg);
const destination=resolve(outputArg);
const project=resolve(fileURLToPath(new URL('../',import.meta.url)));
const permittedOutputDir=join(project,'workspace','experiments');
if(dirname(destination)!==permittedOutputDir || !/^experiments-[a-zA-Z0-9-]+\.json$/.test(destination.slice(permittedOutputDir.length+1))){
  throw new Error('OUTPUT_MUST_BE_LOCAL_WORKSPACE_EXPERIMENTS');
}
if(extname(source).toLowerCase()!=='.xml') throw new Error('SOURCE_MUST_BE_XML');
const sourceStat=await lstat(source);
if(!sourceStat.isFile() || sourceStat.isSymbolicLink() || sourceStat.size<15 || sourceStat.size>5*1024*1024)
  throw new Error('SOURCE_MUST_BE_REGULAR_XML_UNDER_5MB');
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
const original=await readFile(source);
if(!/<PathOfBuilding(?:\s|>)/.test(original.toString('utf8',0,512))) throw new Error('NOT_A_POB_XML');
const inputSha=sha256(original);

const {POB_PATH:pobDir,POB_CMD:luaCmd,POBLAB_UPSTREAM_ROOT:upstream,
  POB_DIRECTORY:scratchParent,POE_TRADE_ENABLED:tradeState,LUA_INIT:initLoader}=process.env;
if(!pobDir || !luaCmd || !upstream || !scratchParent || tradeState!=='false' || !initLoader?.startsWith('@'))
  throw new Error('PINNED_OFFLINE_HEADLESS_ENV_REQUIRED');
const scratchRoot=await realpath(scratchParent);
const lock=JSON.parse(await readFile(join(project,'docs','UPSTREAM_LOCK.json'),'utf8'));
const {PoBLuaApiClient}=await import(pathToFileURL(join(upstream,'build','pobLuaBridge.js')).href);
const bridge=join(upstream,'lua','vanilla_stdio_bridge.lua');
const fields=[
  'TotalDPS','CombinedDPS','FullDPS','AverageDamage',
  'Life','EnergyShield','Mana','ManaUnreserved','TotalEHP',
  'Armour','Evasion','FireResist','ColdResist','LightningResist','ChaosResist',
  'BlockChance','SpellBlockChance','SpellSuppressionChance'
];
const finite=value=>{
  if(value===null || value===undefined || value==='')return null;
  const n=Number(value);return Number.isFinite(n)?n:null;
};
const readStats=async client=>{
  const raw=await client.getStats(fields);
  return Object.fromEntries(fields.map(f=>[f,finite(raw?.[f])]));
};
const equalStats=(a,b)=>{
  for(const f of fields){
    if(a[f]===null && b[f]===null)continue;
    if(a[f]===null || b[f]===null)return false;
    if(Math.abs(a[f]-b[f])>Math.max(1e-7,Math.abs(a[f])*1e-9))return false;
  }
  return true;
};
const differences=(base,other)=>Object.fromEntries(fields.map(f=>{
  const a=base[f],b=other[f];
  return [f,{before:a,after:b,
    delta:a===null||b===null?null:b-a,
    percent:a===null||b===null||a===0?null:100*(b-a)/Math.abs(a)}];
}));
const brief=s=>Object.fromEntries(['TotalDPS','CombinedDPS','Life','EnergyShield','Mana','TotalEHP']
  .map(k=>[k,s[k]]));
const freshClient=()=>new PoBLuaApiClient({
  cwd:pobDir,cmd:luaCmd,args:[bridge],
  env:{POB_API_STDIO:'0',POE_TRADE_ENABLED:'false'},timeoutMs:90000
});

let caseDir,report;
try {
  // The copied XML is the only build input to each Lua process.
  caseDir=await mkdtemp(join(scratchRoot,'experiment-'));
  const copy=join(caseDir,'input.xml');
  await copyFile(source,copy,constants.COPYFILE_EXCL);
  const cloned=await readFile(copy);
  if(sha256(cloned)!==inputSha)throw new Error('SCRATCH_COPY_DOES_NOT_MATCH_SOURCE');
  const xml=cloned.toString('utf8');

  // New process for each scenario. No mutation can bleed into another trial.
  const run=async fn=>{
    const client=freshClient();
    try {
      await client.start();
      await client.loadBuildXml(xml,'PoB Lab isolated experimental copy');
      return await fn(client);
    } finally {
      await client.stop();
    }
  };

  const baseline=await run(async client=>{
    const info=await client.getBuildInfo();
    const tree=await client.getTree();
    const config=await client.getConfig();
    const skills=await client.getSkills();
    const stats=await readStats(client);
    if(!info?.className || !Number.isInteger(info.level) || info.level<2 ||
       !Array.isArray(tree?.nodes) || stats.Life===null)
       throw new Error('INVALID_BASELINE_BUILD_STATE');
    return {info,tree,config,skills,stats};
  });
  const control=await run(readStats);
  if(!equalStats(baseline.stats,control))
    throw new Error('REPEATED_BASELINE_NOT_DETERMINISTIC');

  const experiments=[];
  const perform=async({id,label,key,before,after,kind})=>{
    if(before===after || typeof after!=='number' || !Number.isFinite(after))return;
    const observation=await run(async client=>{
      const freshStats=await readStats(client);
      if(!equalStats(baseline.stats,freshStats))throw new Error('ISOLATED_SESSION_BASELINE_DRIFT');
      let actual,applied;
      if(kind==='level'){
        const infoBefore=await client.getBuildInfo();
        if(infoBefore.level!==before)throw new Error('LEVEL_BASELINE_MISMATCH');
        await client.setLevel(after);
        actual=(await client.getBuildInfo()).level;
        applied=actual===after;
      }else{
        const cfgBefore=await client.getConfig();
        if(Number(cfgBefore[key])!==before)throw new Error('CONFIG_BASELINE_MISMATCH_'+key);
        const mutation=await client.setConfig({[key]:after});
        if(mutation.rejected?.[key] || Number(mutation.applied?.[key])!==after)
          throw new Error('CONFIG_MUTATION_REJECTED_'+key);
        actual=Number((await client.getConfig())[key]);
        applied=actual===after;
      }
      if(!applied)throw new Error('EXPERIMENT_MUTATION_NOT_APPLIED_'+id);
      const stats=await readStats(client);
      if(stats.Life===null)throw new Error('EXPERIMENT_STATS_NOT_RETURNED_'+id);
      // No changes saved; even a failure closes this child process.
      return {actual,stats};
    });
    experiments.push({
      id,label,parameter:key,original:before,candidate:after,
      verified_applied_value:observation.actual,
      status:'CALCULATED_ON_PRIVATE_COPY',metrics:differences(baseline.stats,observation.stats),
      has_numeric_difference:fields.some(f=>observation.stats[f]!==baseline.stats[f])
    });
    console.log('EXPERIMENT_RESULT: '+JSON.stringify({
      id,parameter:key,original:before,candidate:after,
      baseline:brief(baseline.stats),candidate_stats:brief(observation.stats),
      totalDpsDelta:experiments.at(-1).metrics.TotalDPS.delta,
      totalEhpDelta:experiments.at(-1).metrics.TotalEHP.delta,
      numericChange:experiments.at(-1).has_numeric_difference
    }));
  };

  // Must succeed on both genuine user builds and the frozen CI fixture.
  await perform({id:'one_level_less',label:'Character level minus one',
    key:'level',before:baseline.info.level,after:baseline.info.level-1,kind:'level'});

  // Real user PoB shows 50% configured shock. Never invent that value;
  // only run this variant when the saved XML explicitly carries the key.
  const shock=baseline.config?.conditionShockEffect;
  const enemyShocked=baseline.config?.conditionEnemyShocked;
  if(typeof shock==='number' && Number.isFinite(shock) && shock>=10 && shock<=100 &&
      enemyShocked===true){
    await perform({id:'shock_effect_minus_10',label:'Configured enemy shock effect minus 10 points',
      key:'conditionShockEffect',before:shock,after:shock-10,kind:'config'});
  }else{
    experiments.push({id:'shock_effect_minus_10',status:'SKIPPED_SAVED_CONFIG_NOT_EXPLICIT',
      note:'No explicit active conditionEnemyShocked=true plus numeric conditionShockEffect >= 10 in this saved XML.'});
  }

  if(experiments.filter(x=>x.status==='CALCULATED_ON_PRIVATE_COPY').length<1)
    throw new Error('NO_EXPERIMENTS_CALCULATED');

  if(sha256(await readFile(copy))!==inputSha)throw new Error('SCRATCH_INPUT_CHANGED');
  if(sha256(await readFile(source))!==inputSha)throw new Error('ORIGINAL_XML_CHANGED_ABORT_REPORT');

  const active=baseline.skills?.groups?.find(x=>x.index===baseline.skills.mainSocketGroup);
  report={
    report_format:'pob-lab-isolated-experiments-v1',
    status:'HEADLESS_COMPARISONS_COMPLETED__NOT_BUILD_RECOMMENDATIONS',
    source:{sha256:inputSha,size_bytes:sourceStat.size,copy_identical:true,
      scratch_copy_unchanged:true,original_unchanged:true},
    pins:{pob:lock.pob_engine.commit,pob_mcp:lock.pob_mcp.commit,luajit:lock.luajit.commit},
    scenario:{className:baseline.info.className,ascendancy:baseline.info.ascendClassName??null,
      level:baseline.info.level,treeNodeCount:baseline.tree.nodes.length,
      mainSocketGroup:baseline.skills.mainSocketGroup??null,
      selectedSkillNames:active?.skills??[],
      enemyIsBoss:baseline.config?.enemyIsBoss??null,
      conditionEnemyShocked:enemyShocked??null,
      conditionShockEffect:typeof shock==='number'?shock:null,
      note:'No skill-part equivalence claim; all candidates start from the same saved XML.'},
    baseline:{metrics:baseline.stats},
    control:{repeat_baseline_deterministic:true},
    experiments,
    safety:{separate_lua_process_per_variant:true,no_xml_saves:true,original_unchanged:true,
      no_trade:true,gui_parity_for_variants:'UNVERIFIED',poe_330_compatible:'UNVERIFIED',
      item_optimizations:'DISABLED_UPSTREAM_ISSUE_13',
      caveat:'A config or level perturbation demonstrates technical repeatability; it is not a practical build upgrade.'}
  };
}finally{
  if(caseDir)await rm(caseDir,{recursive:true,force:true});
}
// Important: no report until all trials pass AND the user XML is unchanged.
await mkdir(permittedOutputDir,{recursive:true});
await writeFile(destination,JSON.stringify(report,null,2)+'\n',{encoding:'utf8',flag:'wx'});
console.log('RESULT: ISOLATED_EXPERIMENTS_PASSED');
console.log('SOURCE_XML_UNCHANGED: true');
console.log('LOCAL_REPORT: '+destination);
