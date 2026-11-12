// Operator-only, isolated measurements of source-observed gem hypotheses.
// Never touch the saved XML or expose mutations to the MCP gateway.
import {createHash} from 'node:crypto';
import {constants} from 'node:fs';
import {copyFile,lstat,readFile,realpath,mkdtemp,mkdir,rm,writeFile} from 'node:fs/promises';
import {dirname,extname,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {buildGemMeasurementCandidates} from './lib/audit-candidates.mjs';

const [fileArg,reportArg]=process.argv.slice(2);
if(!fileArg||!reportArg)throw new Error('Usage: measure-gem-trials.mjs <explicit saved XML> <workspace report path>');
const source=resolve(fileArg),dest=resolve(reportArg);
const project=fileURLToPath(new URL('../',import.meta.url));
const root=join(project,'workspace','gem-trials');
if(dirname(dest)!==root || !/^gem-trials-[\w-]+\.json$/.test(dest.slice(root.length+1)))
  throw new Error('OUTPUT_MUST_BE_LOCAL_GEM_TRIALS');
const st=await lstat(source);
if(!st.isFile()||st.isSymbolicLink()||extname(source).toLowerCase()!=='.xml'||st.size<15||st.size>5*1024*1024)
  throw new Error('INVALID_SOURCE_XML');
const content=await readFile(source);
if(!/<PathOfBuilding(?:\s|>)/.test(content.toString('utf8',0,512)))throw new Error('NOT_POB_XML');
const hash=b=>createHash('sha256').update(b).digest('hex');
const originalHash=hash(content);
const {POB_PATH:pob,POB_CMD:cli,POBLAB_UPSTREAM_ROOT:upstream,
  POB_DIRECTORY:tmp,POE_TRADE_ENABLED:trade,LUA_INIT:compat}=process.env;
if(!pob||!cli||!upstream||!tmp||trade!=='false'||!compat?.startsWith('@'))
  throw new Error('PINNED_OFFLINE_LUA_ENV_REQUIRED');
const scratch=await realpath(tmp);
const lock=JSON.parse(await readFile(join(project,'docs','UPSTREAM_LOCK.json'),'utf8'));
const {PoBLuaApiClient}=await import(pathToFileURL(join(upstream,'build','pobLuaBridge.js')).href);
const fields=['TotalDPS','CombinedDPS','Life','EnergyShield','Mana','TotalEHP',
  'Armour','Evasion','FireResist','ColdResist','LightningResist','ChaosResist',
  'BlockChance','SpellBlockChance'];
const num=x=>x===undefined||x===null||x===''?null:(Number.isFinite(Number(x))?Number(x):null);
const stats=async c=>{
  const r=await c.getStats(fields);
  return Object.fromEntries(fields.map(f=>[f,num(r?.[f])]));
};
const sameStats=(a,b)=>fields.every(f=>
  (a[f]===null&&b[f]===null)||
  (a[f]!==null&&b[f]!==null&&Math.abs(a[f]-b[f])<=Math.max(1e-7,Math.abs(a[f])*1e-9)));
const getGem=(skills,group,gemIndex)=>skills.groups?.find(x=>x.index===group)?.gems?.find(x=>x.index===gemIndex);
const diff=(base,after)=>Object.fromEntries(fields.map(f=>{
  const a=base[f],b=after[f];
  return [f,{before:a,after:b,delta:a===null||b===null?null:b-a,
    percent:a===null||b===null||a===0?null:100*(b-a)/Math.abs(a)}];
}));
const headline=s=>Object.fromEntries(['TotalDPS','CombinedDPS','Life','Mana','EnergyShield','TotalEHP'].map(k=>[k,s[k]]));
const triggerNames=/(cast when damage taken|cast on|cast while channel|trigger|arcanist brand|spellslinger)/i;
const limit=8; // hard cap on optional technical trials
let trialDir,report;
try{
  trialDir=await mkdtemp(join(scratch,'gemtrial-'));
  const tempXml=join(trialDir,'source-copy.xml');
  await copyFile(source,tempXml,constants.COPYFILE_EXCL);
  if(hash(await readFile(tempXml))!==originalHash)throw new Error('SCRATCH_COPY_HASH_MISMATCH');
  const xml=(await readFile(tempXml)).toString('utf8');

  // Each trial loads a byte-for-byte same XML in a brand-new PoB process.
  const run=async fn=>{
    const c=new PoBLuaApiClient({
      cwd:pob,cmd:cli,args:[join(upstream,'lua','vanilla_stdio_bridge.lua')],
      env:{POE_TRADE_ENABLED:'false',POB_API_STDIO:'0'},timeoutMs:90000
    });
    try{
      await c.start();
      await c.loadBuildXml(xml,'PoB Lab private gem trial');
      return await fn(c);
    }finally{
      await c.stop();
    }
  };
  const baseline=await run(async c=>({
    info:await c.getBuildInfo(),skills:await c.getSkills(),
    tree:await c.getTree(),stats:await stats(c)
  }));
  if(!baseline.info?.className||!Array.isArray(baseline.skills?.groups)||
     !Array.isArray(baseline.tree?.nodes)||baseline.stats.Life===null)
    throw new Error('INVALID_GEM_TRIAL_BASELINE');
  const control=await run(stats);
  if(!sameStats(baseline.stats,control))
    throw new Error('BASELINE_CONTROL_NONDETERMINISTIC');
  const choices=buildGemMeasurementCandidates(baseline.skills).slice(0,limit);
  const results=[];
  for(const candidate of choices){
    const e=candidate.evidence;
    const group=baseline.skills.groups.find(x=>x.index===e.groupIndex);
    const before=getGem(baseline.skills,e.groupIndex,e.gemIndex);
    if(!group||!before||!before.enabled || before.name!==e.gemName ||
       before[candidate.parameter]!==e.from)
      throw new Error('CANDIDATE_DOES_NOT_MATCH_SOURCE');
    const triggerReview=group.gems.some(g=>triggerNames.test(g.name||''));
    let record;
    try{
      record=await run(async c=>{
        if(!sameStats(await stats(c),baseline.stats))
          throw new Error('SESSION_BASELINE_DRIFT');
        const initial=await c.getSkills();
        const current=getGem(initial,e.groupIndex,e.gemIndex);
        if(!current||current.name!==e.gemName||current[candidate.parameter]!==e.from||
           initial.mainSocketGroup!==baseline.skills.mainSocketGroup)
          throw new Error('FRESH_GEM_STATE_DIFFERS');
        if(candidate.parameter==='level'){
          await c.setGemLevel({groupIndex:e.groupIndex,gemIndex:e.gemIndex,level:e.to});
        }else if(candidate.parameter==='quality'){
          await c.setGemQuality({groupIndex:e.groupIndex,gemIndex:e.gemIndex,quality:e.to});
        }else{
          throw new Error('UNSUPPORTED_GEM_PARAMETER');
        }
        const changed=await c.getSkills();
        const after=getGem(changed,e.groupIndex,e.gemIndex);
        if(!after||after.name!==before.name||after[candidate.parameter]!==e.to)
          throw new Error('GEM_MUTATION_NOT_CONFIRMED');
        if(changed.mainSocketGroup!==initial.mainSocketGroup)
          throw new Error('MAIN_SOCKET_GROUP_CHANGED');
        // Verify the engine didn't implicitly modify another gem's metadata.
        for(const originalGroup of initial.groups){
          const changedGroup=changed.groups.find(g=>g.index===originalGroup.index);
          if(!changedGroup||changedGroup.gems.length!==originalGroup.gems.length)
            throw new Error('OTHER_GEM_GROUP_STRUCTURE_CHANGED');
          for(const gem of originalGroup.gems){
            const now=changedGroup.gems.find(g=>g.index===gem.index);
            if(!now||now.name!==gem.name||now.enabled!==gem.enabled)
              throw new Error('OTHER_GEM_IDENTITY_CHANGED');
            if(originalGroup.index===e.groupIndex&&gem.index===e.gemIndex)continue;
            if(now.level!==gem.level||now.quality!==gem.quality||
              now.qualityId!==gem.qualityId)
              throw new Error('ANOTHER_GEM_LEVEL_OR_QUALITY_CHANGED');
          }
        }
        const calculated=await stats(c);
        if(calculated.Life===null)throw new Error('GEM_TRIAL_NO_VALID_STATS');
        const mainBefore=initial.groups.find(g=>g.index===initial.mainSocketGroup);
        const mainAfter=changed.groups.find(g=>g.index===changed.mainSocketGroup);
        return {
          status:'MEASURED_NOT_RECOMMENDED',changedValue:after[candidate.parameter],
          metrics:diff(baseline.stats,calculated),
          mainSkillListChanged:JSON.stringify(mainBefore?.skills||[])!==JSON.stringify(mainAfter?.skills||[]),
          linkedSkillNamesChanged:JSON.stringify(group.skills||[])!==
            JSON.stringify(changed.groups.find(g=>g.index===group.index)?.skills||[])
        };
      });
    }catch(error){
      // Skip this *one* candidate, but never call a failed mutation a success.
      const label=String(error?.message||error).split(':')[0].slice(0,90);
      record={status:'REJECTED_OR_UNVERIFIED',reason:'Engine rejected or changed unexpected state ('+label+')'};
    }
    const result={
      id:candidate.id,gemName:e.gemName,parameter:candidate.parameter,
      groupIndex:e.groupIndex,gemIndex:e.gemIndex,
      from:e.from,to:e.to,mainGroup:e.activeMainGroup,
      requiresTriggerOrLinkReview:triggerReview,
      interpretation:'Technical headless delta only; no upgrade or game legality claim',
      ...record
    };
    results.push(result);
    console.log('GEM_TRIAL_RESULT: '+JSON.stringify({
      id:result.id,gem:result.gemName,parameter:result.parameter,
      from:result.from,to:result.to,status:result.status,
      totalDpsDelta:result.metrics?.TotalDPS.delta??null,
      totalEhpDelta:result.metrics?.TotalEHP.delta??null,
      requiresTriggerOrLinkReview:result.requiresTriggerOrLinkReview,
      mainSkillListChanged:result.mainSkillListChanged??null,
      linkedSkillNamesChanged:result.linkedSkillNamesChanged??null
    }));
  }
  if(hash(await readFile(tempXml))!==originalHash)throw new Error('SCRATCH_XML_CHANGED');
  if(hash(await readFile(source))!==originalHash)throw new Error('SOURCE_XML_CHANGED');
  report={
    format:'pob-lab-isolated-gem-trials-v1',
    status:'TECHNICAL_GEM_MEASUREMENTS_ONLY__NOT_OPTIMIZATION',
    source:{sha256:originalHash,size_bytes:st.size,source_unchanged:true,scratch_copy_unchanged:true},
    pins:{pob:lock.pob_engine.commit,pob_mcp:lock.pob_mcp.commit,luajit:lock.luajit.commit},
    baseline:{className:baseline.info.className,
      ascendancy:baseline.info.ascendClassName??null,level:baseline.info.level,
      mainSocketGroup:baseline.skills.mainSocketGroup,
      treeNodeCount:baseline.tree.nodes.length,stats:baseline.stats},
    validation:{control_is_deterministic:true,independent_process_per_candidate:true,
      selected_count:choices.length,measured_count:results.filter(x=>x.status==='MEASURED_NOT_RECOMMENDED').length,
      rejected_count:results.filter(x=>x.status==='REJECTED_OR_UNVERIFIED').length},
    trials:results,
    caveats:{skill_part_gui_parity:'NOT_TESTED',trigger_link_requirements:'NOT_PROVEN_BY_STAT_DELTA',
      availability_and_price:'NOT_CHECKED',poe_330:'NOT_VERIFIED',
      items_mutations:'DISABLED_ISSUE_13',source_saved:'NO'}
  };
}finally{
  if(trialDir)await rm(trialDir,{recursive:true,force:true});
}
await mkdir(root,{recursive:true});
await writeFile(dest,JSON.stringify(report,null,2)+'\n',{encoding:'utf8',flag:'wx'});
console.log('GEM_TRIAL_SUMMARY: '+JSON.stringify({
  candidates:report.validation.selected_count,measured:report.validation.measured_count,
  rejected:report.validation.rejected_count,
  baselineDPS:report.baseline.stats.TotalDPS,baselineEHP:report.baseline.stats.TotalEHP,
  mainGroup:report.baseline.mainSocketGroup
}));
console.log('RESULT: ISOLATED_GEM_TRIALS_COMPLETED');
console.log('SOURCE_XML_UNCHANGED: true');
console.log('LOCAL_REPORT: '+dest);
