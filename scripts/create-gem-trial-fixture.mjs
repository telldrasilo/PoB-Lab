// Build a fresh synthetic, ephemeral fixture for real Windows engine CI.
// NOT based on any user-owned XML. Exercise the gem mutation path in frozen PoB.
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const project=fileURLToPath(new URL('../',import.meta.url));
const upstream=process.env.POBLAB_UPSTREAM_ROOT;
const pob=process.env.POB_PATH,cli=process.env.POB_CMD;
if(!upstream||!pob||!cli||process.env.POE_TRADE_ENABLED!=='false')throw new Error('PINNED_OFFLINE_CI_ENV_REQUIRED');
const {PoBLuaApiClient}=await import(pathToFileURL(join(upstream,'build','pobLuaBridge.js')).href);
const client=new PoBLuaApiClient({
  cwd:pob,cmd:cli,args:[join(upstream,'lua','vanilla_stdio_bridge.lua')],
  env:{POE_TRADE_ENABLED:'false',POB_API_STDIO:'0'},timeoutMs:90000
});
const out=join(project,'workspace','test-fixtures','gem-trial-fixture.xml');
try{
  await client.start();
  await client.loadBuildXml(await readFile(join(upstream,'example-build.xml'),'utf8'),'synthetic gem trial fixture');
  await client.createSocketGroup({label:'Independent Arc CI fixture',slot:'Weapon 1'});
  const group=(await client.getSkills()).groups.at(-1);
  if(!group||!Number.isInteger(group.index))throw new Error('NEW_SOCKET_GROUP_MISSING');
  await client.addGem({groupIndex:group.index,gemName:'Arc',level:10,quality:0});
  await client.setMainSelection({mainSocketGroup:group.index});
  const skills=await client.getSkills();
  const created=skills.groups.find(g=>g.index===group.index)?.gems?.find(g=>g.name==='Arc');
  if(!created||created.level!==10||created.quality!==0)throw new Error('ARC_CI_FIXTURE_NOT_CREATED');
  const xml=await client.exportBuildXml();
  if(!xml||!xml.includes('<PathOfBuilding'))throw new Error('POB_CI_XML_EXPORT_FAILED');
  await mkdir(join(project,'workspace','test-fixtures'),{recursive:true});
  await writeFile(out,xml,{encoding:'utf8',flag:'wx'});
  console.log('RESULT: SYNTHETIC_GEM_TRIAL_FIXTURE_READY');
  console.log('CI_FIXTURE_PATH: '+out);
}finally{await client.stop();}
