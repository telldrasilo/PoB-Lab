// Capture an offline, read-only baseline from a user-selected PoB XML.
// The ONLY output file contains numeric stats and scenario metadata, never
// equipment mod text, account cookies, the XML itself, or file system paths.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {lstat,readFile,writeFile,mkdir} from 'node:fs/promises';
import {basename,dirname,join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const [selectedPath,outputPath] = process.argv.slice(2);
if (!selectedPath || !outputPath) {
  throw new Error('Usage: node capture-parity.mjs <PoB XML path> <workspace report path>');
}
const source = resolve(selectedPath);
const destination = resolve(outputPath);
const stat = await lstat(source);
if (!stat.isFile() || stat.isSymbolicLink() || stat.size<15 || stat.size>5*1024*1024 ||
    !source.toLowerCase().endsWith('.xml')) {
  throw new Error('Source must be a regular, non-symlink PoB XML file under 5 MiB');
}
const sourceBuffer = await readFile(source);
assert.match(sourceBuffer.toString('utf8',0,512),/<PathOfBuilding(?:\s|>)/,'Not a PoB XML file');
const sha256 = (value)=>createHash('sha256').update(value).digest('hex');
const originalSha = sha256(sourceBuffer);

const project = resolve(new URL('..',import.meta.url).pathname); // provenance only; no output paths exposed
const pobDir = process.env.POB_PATH;
const pobCmd = process.env.POB_CMD;
const upstream = process.env.POBLAB_UPSTREAM_ROOT;
if (!pobDir || !pobCmd || !upstream || process.env.POE_TRADE_ENABLED!=='false' ||
    !process.env.LUA_INIT || !process.env.POB_DIRECTORY) {
  throw new Error('Pinned headless environment not configured for isolated parity');
}
const lock = JSON.parse(await readFile(new URL('../docs/UPSTREAM_LOCK.json',import.meta.url),'utf8'));
const {PoBLuaApiClient} = await import(pathToFileURL(join(upstream,'build','pobLuaBridge.js')).href);
const bridge = join(upstream,'lua','vanilla_stdio_bridge.lua');

const numericalFields = [
  'TotalDPS','CombinedDPS','FullDPS','AverageDamage','Speed','CritChance','CritMultiplier',
  'Life','EnergyShield','Mana','ManaUnreserved','Ward','TotalEHP',
  'Armour','Evasion','PhysicalDamageReduction',
  'FireResist','ColdResist','LightningResist','ChaosResist',
  'BlockChance','SpellBlockChance','SpellSuppressionChance',
  'LifeRegen','ManaRegen','EffectiveMovementSpeedMod',
  'PhysicalMaximumHitTaken','FireMaximumHitTaken','ColdMaximumHitTaken',
  'LightningMaximumHitTaken','ChaosMaximumHitTaken',
];
const normalize = value=>{
  if(value===undefined || value===null || value==='')return null;
  const n=Number(value);
  return Number.isFinite(n)?n:null;
};
const client = new PoBLuaApiClient({
  cwd:pobDir,cmd:pobCmd,args:[bridge],
  env:{POE_TRADE_ENABLED:'false',POB_API_STDIO:'0'},
  timeoutMs:90000
});
let report;
try {
  await client.start();
  const xml = sourceBuffer.toString('utf8');
  await client.loadBuildXml(xml,'PoB Lab read-only parity');
  const info = await client.getBuildInfo();
  const tree = await client.getTree();
  const skills = await client.getSkills();
  const config = await client.getConfig();
  const specs = await client.listSpecs();
  const itemSets = await client.listItemSets();
  const raw = await client.getStats(numericalFields);
  if (!info?.className || !Array.isArray(tree?.nodes) || !Number.isFinite(normalize(raw.Life))) {
    throw new Error('PoB did not load build information, tree, and numerical Life');
  }
  const activeSocket = skills.groups?.find(g=>g.index===skills.mainSocketGroup);
  const stats = Object.fromEntries(numericalFields.map(field=>[field,normalize(raw[field])]));
  const chosenSpec = specs?.specs?.find(s=>s.active);
  const chosenItems = itemSets?.itemSets?.find(s=>s.active);
  report = {
    report_format:'pob-lab-readonly-baseline-v1',
    status:'HEADLESS_MEASURED__GUI_PARITY_UNVERIFIED',
    created_utc:new Date().toISOString(),
    source:{sha256:originalSha,size_bytes:stat.size,original_unchanged:null},
    pins:{pob:lock.pob_engine.commit,pob_mcp:lock.pob_mcp.commit,luajit:lock.luajit.commit},
    build:{className:info.className,ascendancy:info.ascendClassName??null,
      level:info.level??null,treeVersion:info.treeVersion??null,
      treeNodeCount:tree.nodes.length,activeSpec:chosenSpec?.title??null,
      activeSpecIndex:specs?.activeSpec??null,
      activeItemSet:chosenItems?.title??null,activeItemSetId:itemSets?.activeItemSetId??null},
    skill_selection:{
      mainSocketGroup:skills.mainSocketGroup??null,
      selectedGroupIndex:activeSocket?.index??null,
      selectedGroupLabel:activeSocket?.label??null,
      mainActiveSkillIndex:activeSocket?.mainActiveSkill??null,
      availableSkills:activeSocket?.skills??[],
      selectedGemNames:activeSocket?.gems?.map(g=>g.name)??[],
      note:'Check the precise active skill/part in the desktop Calcs tab; indexes alone are not proof'
    },
    configuration:config,
    stats,
    missing_stats:Object.keys(stats).filter(k=>stats[k]===null),
    parity:{
      gui_verified:false,
      gui_required:'Open the exact same XML in desktop PoB; match skill/part, tree, item set, enemy, charges and configs before comparing numerical values',
      warning:'TotalEHP is not maximum hit taken. Missing stats are null, never assumed zero.'
    }
  };
} finally {
  await client.stop();
}
const newSha=sha256(await readFile(source));
if(newSha!==originalSha) throw new Error('SOURCE_CHANGED_DURING_INSPECTION; no report written');
report.source.original_unchanged=true;

// Force local output to the repo's ignored workspace. Never persist source XML.
const workspaceRoot=resolve(new URL('../workspace/parity/',import.meta.url).pathname);
if(dirname(destination)!==workspaceRoot) throw new Error('OUTPUT_MUST_BE_PROJECT_WORKSPACE_PARITY');
await mkdir(workspaceRoot,{recursive:true});
await writeFile(destination,JSON.stringify(report,null,2)+'\n',{encoding:'utf8',flag:'wx'});
const summary={className:report.build.className,ascendancy:report.build.ascendancy,
  level:report.build.level,treeNodeCount:report.build.treeNodeCount,
  mainSocketGroup:report.skill_selection.mainSocketGroup,
  selectedSkills:report.skill_selection.availableSkills,
  TotalDPS:report.stats.TotalDPS,CombinedDPS:report.stats.CombinedDPS,
  Life:report.stats.Life,Mana:report.stats.Mana,TotalEHP:report.stats.TotalEHP,
  guiParity:'UNVERIFIED'};
console.log('HEADLESS_PARITY_SNAPSHOT: '+JSON.stringify(summary));
console.log('RESULT: REAL_BUILD_BASELINE_CAPTURED');
console.log('LOCAL_REPORT: '+destination);
