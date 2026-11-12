// Structured, read-only inventory of one explicitly chosen saved PoB XML.
// All equipment/gem/item details remain LOCAL in gitignored workspace/inventory.
// Console prints only aggregate counts and a limited, evidence-derived
// measurement queue (NOT optimization claims). No save/mutation methods called.
import {createHash} from 'node:crypto';
import {lstat,readFile,mkdir,writeFile} from 'node:fs/promises';
import {dirname,extname,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const [sourceArg,reportArg]=process.argv.slice(2);
if(!sourceArg||!reportArg) throw new Error('Usage: inspect-inventory.mjs <local source.xml> <local workspace/inventory/inventory-*.json>');
const source=resolve(sourceArg), destination=resolve(reportArg);
const project=resolve(fileURLToPath(new URL('../',import.meta.url)));
const root=join(project,'workspace','inventory');
if(dirname(destination)!==root || !/^inventory-[a-zA-Z0-9-]+\.json$/.test(destination.slice(root.length+1)))
  throw new Error('OUTPUT_MUST_BE_LOCAL_INVENTORY_WORKSPACE');
const st=await lstat(source);
if(!st.isFile()||st.isSymbolicLink()||extname(source).toLowerCase()!=='.xml'||st.size<15||st.size>5*1024*1024)
  throw new Error('SOURCE_NOT_REGULAR_XML_UNDER_5MB');
const original=await readFile(source);
if(!/<PathOfBuilding(?:\s|>)/.test(original.toString('utf8',0,512)))throw new Error('NOT_A_POB_XML');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const sourceHash=sha(original);

const {POB_PATH:pobPath,POB_CMD:pobCmd,POBLAB_UPSTREAM_ROOT:upstream,
  POB_DIRECTORY:scratch,POE_TRADE_ENABLED:trade,LUA_INIT:init}=process.env;
if(!pobPath||!pobCmd||!upstream||!scratch||trade!=='false'||!init?.startsWith('@'))
  throw new Error('PINNED_OFFLINE_ENV_REQUIRED');
const lock=JSON.parse(await readFile(join(project,'docs','UPSTREAM_LOCK.json'),'utf8'));
const {PoBLuaApiClient}=await import(pathToFileURL(join(upstream,'build','pobLuaBridge.js')).href);
const client=new PoBLuaApiClient({
  cwd:pobPath,cmd:pobCmd,args:[join(upstream,'lua','vanilla_stdio_bridge.lua')],
  env:{POE_TRADE_ENABLED:'false',POB_API_STDIO:'0'},timeoutMs:90000
});
let data;
try{
  await client.start();
  await client.loadBuildXml(original.toString('utf8'),'PoB Lab structured audit');
  const info=await client.getBuildInfo();
  const tree=await client.getTree();
  const skills=await client.getSkills();
  const items=await client.getItems();
  const specs=await client.listSpecs();
  const itemSets=await client.listItemSets();
  const config=await client.getConfig();
  const stats=await client.getStats();
  // This method is supplied by the frozen bridge. An unsupported future
  // bridge revision should fail loudly, not silently lose mastery evidence.
  const masteries=await client.getMasteryOptions();
  if(!info?.className||!Array.isArray(tree?.nodes)||!Array.isArray(skills?.groups)||
     !Array.isArray(items)||!Array.isArray(specs?.specs)||!Array.isArray(itemSets?.itemSets)||
     !Array.isArray(masteries?.masteries))
    throw new Error('INCOMPLETE_UPSTREAM_STRUCTURED_DATA');

  // Show real equipped items only: hidden slots are not "missing" gear.
  const visible=items.filter(item=>item.shown!==false);
  const equipped=visible.filter(item=>Number(item.id)>0 && (item.name||item.baseName));
  const empty=visible.filter(item=>!Number(item.id));
  const groups=skills.groups;
  const active=groups.find(g=>Number(g.index)===Number(skills.mainSocketGroup));
  const enabledGroups=groups.filter(g=>g.enabled!==false);
  const gemCount=groups.reduce((n,g)=>n+(g.gems?.length||0),0);
  const candidates=[];
  const emit=(g,gem,kind,proposal)=>{
    const evidence={groupIndex:g.index,gemIndex:gem.index,
      gemName:gem.name,from:kind==='level'?gem.level:gem.quality,
      to:proposal,activeMainGroup:g.index===skills.mainSocketGroup,
      qualityId:gem.qualityId??null};
    candidates.push({
      id:'gem_'+kind+'_'+g.index+'_'+gem.index,
      type:'ONE_GEM_PARAMETER_MEASUREMENT',parameter:kind,
      evidence,priority:g.index===skills.mainSocketGroup?'main_group':'other_group',
      status:'PROPOSED_NOT_EXECUTED',
      warning:'Gem name and displayed level/quality only. This is not a predicted DPS improvement, availability or cost estimate.'
    });
  };
  // Preserve the exact gem and socket indices given by the frozen bridge.
  // Generic supported bounds only, NOT an assertion of an obtainable upgrade.
  // Avoid altering inactive sockets and overlevelled/exceptional gems.
  for(const g of enabledGroups){
    for(const gem of g.gems||[]){
      if(gem.enabled===false || typeof gem.name!=='string'||!gem.name)continue;
      if(Number.isInteger(gem.level)&&gem.level>=1&&gem.level<20)
        emit(g,gem,'level',gem.level+1);
      if(Number.isInteger(gem.quality)&&gem.quality>=0&&gem.quality<20)
        emit(g,gem,'quality',gem.quality+1);
    }
  }
  // Main group first. In-group order deterministic, never fabricated ranking
  // by damage since none of these candidate permutations have been measured.
  candidates.sort((a,b)=>
    Number(b.evidence.activeMainGroup)-Number(a.evidence.activeMainGroup) ||
    a.evidence.groupIndex-b.evidence.groupIndex ||
    a.evidence.gemIndex-b.evidence.gemIndex ||
    a.parameter.localeCompare(b.parameter));
  const finite=value=>{
    if(value===null||value===undefined||value==='')return null;
    const v=Number(value);return Number.isFinite(v)?v:null;
  };
  data={
    schema:'pob-lab-structured-audit-v1',created_utc:new Date().toISOString(),
    status:'READ_ONLY_OBSERVED__CANDIDATES_UNMEASURED',
    source:{sha256:sourceHash,size_bytes:st.size,original_unchanged:null},
    pins:{pob:lock.pob_engine.commit,pob_mcp:lock.pob_mcp.commit,luajit:lock.luajit.commit},
    build:{className:info.className,ascendancy:info.ascendClassName??null,level:info.level??null,
      treeVersion:info.treeVersion??null},
    selection:{mainSocketGroup:skills.mainSocketGroup??null,
      activeSkillNames:active?.skills??[],calcsSkillNumber:skills.calcsSkillNumber??null,
      activeSpecIndex:specs.activeSpec??null,activeItemSetId:itemSets.activeItemSetId??null},
    counts:{allocatedTreeNodes:tree.nodes.length,masteryEntries:masteries.masteries.length,
      socketGroups:groups.length,gems:gemCount,
      visibleSlots:visible.length,equippedSlots:equipped.length,emptyVisibleSlots:empty.length,
      hiddenSlots:items.length-visible.length,measurementHypotheses:candidates.length},
    // Detailed local-only source-derived fields, not transmitted to GitHub.
    tree:{classId:tree.classId,ascendClassId:tree.ascendClassId,
      secondaryAscendClassId:tree.secondaryAscendClassId,
      treeVersion:tree.treeVersion??null,nodes:tree.nodes,
      masteryEffects:tree.masteryEffects,ascendancyPointsUsed:tree.ascendancyPointsUsed??null},
    allocatedMasteries:masteries.masteries,
    skills,
    equipment:{
      // Frozen get_items provides item.raw; preserve it privately for later
      // evidence-based gear analysis. Do NOT print or attach this JSON publicly.
      slots:items.map(({slot,id,name,baseName,type,rarity,shown,active,raw})=>
        ({slot,id,name:name??null,baseName:baseName??null,type:type??null,
          rarity:rarity??null,shown:shown!==false,active:active??null,
          raw:raw??null})),
      visibleEmptySlots:empty.map(x=>x.slot),
      hiddenSlots:items.filter(x=>x.shown===false).map(x=>x.slot)
    },
    specs,itemSets,config,
    topline:{TotalDPS:finite(stats?.TotalDPS),CombinedDPS:finite(stats?.CombinedDPS),
      Life:finite(stats?.Life),EnergyShield:finite(stats?.EnergyShield),
      Mana:finite(stats?.Mana),TotalEHP:finite(stats?.TotalEHP)},
    candidate_queue:candidates,
    caveats:{
      research_scope:'Only observed frozen PoB configuration; no 3.30 support assumed.',
      candidate_validation:'A listed gem +1 is a test hypothesis, not an obtainable, affordable or optimal upgrade. No mutations made.',
      passive_nodes:'Numeric allocated IDs preserved; no node names invented or pathing assumed.',
      equipment:'Raw equipment lines are local-only, item mutation remains disabled (issue #13).',
      scenario:'No skill-part numerical equivalence or guaranteed shock uptime asserted.'
    }
  };
}finally{
  await client.stop();
}
if(sha(await readFile(source))!==sourceHash)
  throw new Error('ORIGINAL_XML_CHANGED__REPORT_NOT_WRITTEN');
data.source.original_unchanged=true;
await mkdir(root,{recursive:true});
await writeFile(destination,JSON.stringify(data,null,2)+'\n',{encoding:'utf8',flag:'wx'});
console.log('BUILD_AUDIT_SUMMARY: '+JSON.stringify({
  className:data.build.className,ascendancy:data.build.ascendancy,
  level:data.build.level,mainSkills:data.selection.activeSkillNames,
  counts:data.counts,topline:data.topline,
  candidatePreview:data.candidate_queue.slice(0,6).map(c=>({
    id:c.id,gem:c.evidence.gemName,parameter:c.parameter,
    before:c.evidence.from,after:c.evidence.to,group:c.evidence.groupIndex
  }))
}));
console.log('RESULT: STRUCTURED_BUILD_AUDIT_PASSED');
console.log('SOURCE_XML_UNCHANGED: true');
console.log('LOCAL_REPORT: '+destination);
console.log('LOCAL_ONLY_NOTE: raw item details and tree IDs are kept in ignored workspace/inventory.');
