// Real PoB Lab headless acceptance: a strict, bounded subset of pinned
// ianderse/pob-mcp actions needed for read-only build analysis and numeric
// experiments. Runs on the stock PoB checkout with pinned LuaJIT.
// Does NOT exercise upstream add_item (currently incompatible on the pinned
// engine); see docs/COMPATIBILITY.md. Never writes fixture or user builds.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const upstream = process.cwd(); // smoke-headless.ps1 explicitly enters pob-mcp
const sourceDir = process.env.POB_PATH;
const cli = process.env.POB_CMD;
if (!sourceDir || !cli || !existsSync(join(sourceDir, 'HeadlessWrapper.lua'))) {
  throw new Error('Missing pinned PoB source directory or LuaJIT CLI');
}
if (process.env.POE_TRADE_ENABLED !== 'false') {
  throw new Error('Trade access must be disabled for a headless smoke');
}
const {PoBLuaApiClient} = await import(
  pathToFileURL(resolve(upstream,'build/pobLuaBridge.js')).href
);
const bridge = resolve(upstream,'lua/vanilla_stdio_bridge.lua');
const fixture = resolve(upstream,'example-build.xml');
const original = await readFile(fixture,'utf8');
const digest = (s) => createHash('sha256').update(s).digest('hex');
const before = digest(original);
const client = new PoBLuaApiClient({
  cwd:sourceDir,
  cmd:cli,
  args:[bridge],
  env:{POB_API_STDIO:'0',POE_TRADE_ENABLED:'false'},
  timeoutMs:90000
});

try {
  await client.start();
  const capabilities = await client.getCapabilities();
  for (const action of ['get_stats','get_tree','load_build_xml','add_gem','set_main_selection']) {
    if (!capabilities.actions?.includes(action)) {
      throw new Error('Headless engine missing required action '+action);
    }
  }

  await client.loadBuildXml(original,'pob-lab-smoke');
  const info=await client.getBuildInfo();
  assert.ok(info.className, 'Missing PoB class name after loading XML');
  const baseline=await client.getStats(['Life','TotalEHP','TotalDPS']);
  assert.ok(Number.isFinite(Number(baseline.Life)), 'PoB did not calculate a numeric Life stat');
  const tree=await client.getTree();
  assert.ok(Array.isArray(tree.nodes),'PoB passive tree not accessible');
  const initialNodes=[...tree.nodes];

  // The upstream fixture's existing DPS may be cached, so add a real Arc
  // spell and require live PoB to return a strictly positive DPS.
  await client.createSocketGroup({label:'PoB Lab Arc',slot:'Weapon 1'});
  const groups=await client.getSkills();
  const newGroup=groups.groups.length;
  assert.ok(newGroup>0,'No socket group created');
  await client.addGem({groupIndex:newGroup,gemName:'Arc',level:20,quality:0});
  await client.setMainSelection({mainSocketGroup:newGroup});
  const live=await client.getStats();
  for(const field of ['TotalDPS','CombinedDPS','AverageDamage']){
    assert.ok(Number.isFinite(Number(live[field])),field+' is not a numeric live PoB calculation');
  }
  assert.ok(Number(live.TotalDPS)>0,'Live Arc TotalDPS must be positive');

  // Restore the original passive tree in the ephemeral Lua process.
  const changed=await client.setTree({...tree,ascendClassId:0,nodes:[]});
  assert.ok(Array.isArray(changed.nodes),'Tree mutation did not return nodes');
  assert.ok(changed.nodes.length<initialNodes.length,'Tree was not changed');
  const restored=await client.setTree(tree);
  assert.deepEqual(restored.nodes,initialNodes,'Tree restoration differs from original');

  console.log('HEADLESS_STATS: '+JSON.stringify({
    className:info.className,
    ascendancy:info.ascendClassName,
    level:info.level,
    life:baseline.Life,
    lifeDps:live.TotalDPS,
    combinedDps:live.CombinedDPS,
    averageDamage:live.AverageDamage,
    initialNodes:initialNodes.length,
    restoredNodes:restored.nodes.length,
    engine:'pinned-real-headless'
  }));
} finally {
  await client.stop();
}
const after = digest(await readFile(fixture,'utf8'));
assert.equal(after,before,'Upstream XML fixture was modified by the smoke test');
console.log('RESULT: HEADLESS_CORE_STATS_AND_TREE_PASSED');
