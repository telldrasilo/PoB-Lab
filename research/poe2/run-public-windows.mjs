// SPDX-License-Identifier: GPL-3.0-only
// Fixed operator-only Windows qualification, NOT a deployed import service.
// Use run-public-windows.ps1 in an approved disposable offline environment.
// No supplied build, arbitrary input path, network fetch or tool registration.
import {readFile,writeFile,mkdir,cp,copyFile,lstat,rm} from 'node:fs/promises';
import {constants} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {networkInterfaces} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual as same} from 'node:util';
import {createPrivateScratch} from '../../src/private-directory.mjs';
import {PUBLIC_CAMPAIGN_PINS} from '../../src/public-ci-receipt.mjs';
import {CAMPAIGN_KEYS,preparePublicCampaign} from './public-campaign-fixture.mjs';
import {preparePublicEndgame,verifyPublicEndgameRepeat,GEMLING} from './public-endgame-result.mjs';
import {verifyPublicCampaignRepeat} from './public-campaign-result.mjs';
import {verifyPlatformPublicBaselines} from './platform-public-baseline.mjs';
import {decodeNativeDeclarations} from './native-declarations.mjs';
import {readNativeProjection} from './native-projection.mjs';
import {prepareNativeFixture,verifyNativeFixture} from './native-import-check.mjs';
import {compareSmokeRecords} from './smoke-result.mjs';
import {runInspectionChild} from './inspect-process.mjs';
import {windowsQualificationEnvironment} from './windows-qualification-config.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url)),scriptDir=join(root,'research','poe2');
const [revision,...extra]=process.argv.slice(2);
const names=['luajit.exe','lua51.dll','lua-utf8.dll'];
const synthetic=['r1','r2','r3s','r3w'];
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
const requireMatch=(ok,code='POB2_WIN_INVARIANCE')=>{if(!ok)throw Error(code);};
const checkDir=async p=>{const s=await lstat(p);requireMatch(s.isDirectory()&&!s.isSymbolicLink());};
async function regularBytes(p,max){
 const s=await lstat(p);requireMatch(s.isFile()&&!s.isSymbolicLink()&&s.nlink===1&&s.size>0&&s.size<=max);
 const bytes=await readFile(p);requireMatch(bytes.length===s.size);return bytes;
}
function git(args){
 try{return execFileSync('git.exe',['-c','core.autocrlf=false',...args],
  {encoding:'utf8',windowsHide:true,timeout:60000,maxBuffer:1024*1024,stdio:['ignore','pipe','pipe']}).trim();}
 catch{throw Error('POB2_WIN_SOURCE_MISMATCH');}
}
function verifySource(workTree,work){
 git(['--git-dir='+join(work,'sources','pob','.git'),'--work-tree='+workTree,'diff','--quiet','HEAD','--']);
}
let stageName='preflight';
try{
 requireMatch(process.platform==='win32'&&process.arch==='x64'&&/^[a-f0-9]{40}$/.test(revision??'')&&
  extra.length===0&&process.env.POB2_WIN_QUALIFICATION===revision,'POB2_WIN_ENV_INVALID');
 // Secondary observation only: the operator's approved disconnected,
 // disposable environment remains the actual isolation boundary.
 requireMatch(Object.values(networkInterfaces()).flat().every(x=>x.internal),'POB2_WIN_NETWORK_PRESENT');
 requireMatch(git(['-C',root,'rev-parse','HEAD'])===revision&&
  git(['-C',root,'status','--porcelain'])==='','POB2_WIN_SOURCE_MISMATCH');
 const work=join(root,'workspace','poe2-win-qualification',revision);
 const template=join(work,'template'),native=join(work,'native');
 await checkDir(work);await checkDir(template);await checkDir(native);
 for(const [name,pin] of Object.entries(PUBLIC_CAMPAIGN_PINS)){
  const source=join(work,'sources',name);await checkDir(source);
  requireMatch(git(['-C',source,'rev-parse','HEAD'])===pin&&
   git(['-C',source,'status','--porcelain'])==='','POB2_WIN_SOURCE_MISMATCH');
 }
 verifySource(template,work);
 const runtime=Object.fromEntries(await Promise.all(names.map(async name=>
  [name,sha256(await regularBytes(join(native,name),64*1024*1024))])));
 const fixtureUrl=key=>new URL('./fixtures/public/'+key+'.pob.txt',import.meta.url);
 const baseline=async key=>JSON.parse((await regularBytes(fileURLToPath(new URL('./fixtures/public/'+key+'.baseline.json',import.meta.url)),65536)).toString('utf8'));
 async function fresh(label,entry,{trial,prepared,syntheticInputs}={}){
  stageName=label;
  const scratch=await createPrivateScratch(work,'case-');
  const tree=join(scratch,'inspect'),cwd=join(tree,'src'),bin=join(scratch,'native');
  await cp(template,tree,{recursive:true,force:false,errorOnExist:true});
  for(const dir of [bin,join(scratch,'home','AppData','Roaming'),join(scratch,'home','AppData','Local'),join(scratch,'tmp')])
   await mkdir(dir,{recursive:true});
  for(const name of names)await copyFile(join(native,name),join(bin,name),constants.COPYFILE_EXCL);
  verifySource(tree,work);
  const bytes=prepared?Buffer.from(prepared.xml,'utf8'):null;
  const input=join(cwd,'pob2-inspect.xml');
  if(bytes)await writeFile(input,bytes,{flag:'wx'});
  if(syntheticInputs)for(const key of synthetic)await writeFile(join(cwd,key+'-synthetic.xml'),syntheticInputs[key],{flag:'wx'});
  const sourceSha256=bytes?sha256(bytes):null;
  const env=windowsQualificationEnvironment({work:scratch,systemRoot:process.env.SystemRoot,
   compatLoader:join(root,'scripts','lua','headless-compat.lua'),trial,
   fixedGemling:sourceSha256===GEMLING.xmlSha256});
  const cli=join(bin,'luajit.exe');
  async function verifyUnchanged(){
   verifySource(tree,work);
   for(const name of names)requireMatch(sha256(await regularBytes(join(bin,name),64*1024*1024))===runtime[name]);
   if(bytes)requireMatch((await regularBytes(input,5*1024*1024)).equals(bytes));
   if(syntheticInputs)for(const key of synthetic)
    requireMatch((await regularBytes(join(cwd,key+'-synthetic.xml'),1024*1024)).equals(syntheticInputs[key]));
  }
  let stdout;
  try{
   const abi=await runInspectionChild(cli,[join(scriptDir,'windows-abi-probe.lua')],{cwd,env,timeoutMs:15000});
   requireMatch(abi.trim()==='POB2_WINDOWS_ABI_OK','POB2_WIN_ABI_MISMATCH');
   stdout=await runInspectionChild(cli,[join(scriptDir,entry)],{cwd,env});
  }catch(e){
   if(e?.message!=='INSPECT_CLOSE_UNCONFIRMED')await verifyUnchanged();
   throw e;
  }
  await verifyUnchanged();
  let result;
  if(prepared)result=readNativeProjection(prepared,prepared.declarations,sourceSha256,stdout);
  else{
   const generated={};
   if(trial==='1')for(const key of synthetic){
    const file=await regularBytes(join(cwd,key+'-synthetic.xml'),1024*1024);
    requireMatch(Buffer.from(prepareNativeFixture(file).xml,'utf8').equals(file));
    generated[key]=file;
   }
   result={stdout,generated};
  }
  // Only clean a private root created by this run after confirmed child exit
  // and actual source/runtime readback. Failure roots remain for diagnosis.
  await rm(scratch,{recursive:true,force:false});
  return result;
 }
 const first=await fresh('synthetic-first','r1-startup.lua',{trial:'1'});
 const second=await fresh('synthetic-second','r1-startup.lua',{trial:'2',syntheticInputs:first.generated});
 const smoke=compareSmokeRecords(first.stdout,second.stdout);
 requireMatch(same(smoke,{version:'0.23.1',tree:'0_5',characterClass:'Ranger',skill:'Chaos Bolt',life:65,dps:9.986666666666666}),'SMOKE_REPEAT_MISMATCH');
 for(const key of synthetic)verifyNativeFixture(first.generated[key],first.stdout,second.stdout,key.toUpperCase());
 const campaign=[];
 for(const key of CAMPAIGN_KEYS){
  const path=fileURLToPath(fixtureUrl(key)),bytes=await regularBytes(path,60000);
  const f=preparePublicCampaign(bytes,key),prepared=decodeNativeDeclarations(f.code,'code');
  const a=await fresh(key+'-first','inspect-once.lua',{prepared});
  const b=await fresh(key+'-second','inspect-once.lua',{prepared});
  requireMatch((await regularBytes(path,60000)).equals(bytes));
  campaign.push({...verifyPublicCampaignRepeat(f.fixture,a,b),declaredScenario:f.declaredScenario});
 }
 const path=fileURLToPath(fixtureUrl(GEMLING.key)),bytes=await regularBytes(path,60000);
 const prepared=preparePublicEndgame(bytes);
 const a=await fresh('gemling100-first','inspect-once.lua',{prepared});
 const b=await fresh('gemling100-second','inspect-once.lua',{prepared});
 requireMatch((await regularBytes(path,60000)).equals(bytes));
 const cases=verifyPlatformPublicBaselines(campaign,verifyPublicEndgameRepeat(prepared,a,b),
  await baseline('campaign'),await baseline('gemling100'));
 verifySource(template,work);
 for(const name of names)requireMatch(sha256(await regularBytes(join(native,name),64*1024*1024))===runtime[name]);
 requireMatch(git(['-C',root,'status','--porcelain'])==='');
 // Separate local receipt: original baseline row fields remain unchanged
 // for comparison. They are NOT Windows flags inside the Linux wire schema.
 console.log(JSON.stringify({result:'POB2_WIN_FIXED_PUBLIC_READONLY_PASS_PARTIAL',revision,
  pins:PUBLIC_CAMPAIGN_PINS,platform:'win32-x64',runtimeSha256:runtime,smoke,
  fixedPublicCases:cases.map(x=>({...x,windows:'PASS_FIXED_READONLY'})),
  gui:'NOT_RUN',live:'NOT_RUN',fullWindowsEngine:'NOT_ESTABLISHED',
  independentReimport:'NOT_RUN',game1_0:'UNVERIFIED'}));
}catch(e){
 const safe=new Set(['POB2_WIN_ENV_INVALID','POB2_WIN_NETWORK_PRESENT','POB2_WIN_SOURCE_MISMATCH',
  'POB2_WIN_ABI_MISMATCH','POB2_WIN_INVARIANCE','POB2_CAMPAIGN_BASELINE_MISMATCH',
  'POB2_PUBLIC_ENDGAME_REPEAT_MISMATCH','POB2_PUBLIC_FIXTURE_MISMATCH','POB2_PUBLIC_REPEAT_MISMATCH',
  'POB2_NATIVE_STRUCTURE_UNSUPPORTED','POB2_IMPORT_STRUCTURE_MISMATCH','SMOKE_REPEAT_MISMATCH',
  'SMOKE_RECORD_INVALID','SMOKE_MARKER_COUNT','INSPECT_ENGINE_FAILED','INSPECT_TIMEOUT',
  'INSPECT_OUTPUT_LIMIT','INSPECT_SPAWN_FAILED','INSPECT_CLOSE_UNCONFIRMED','PRIVATE_ACL_UNSAFE']);
 console.error(JSON.stringify({result:'POB2_WIN_QUALIFICATION_FAILED',stage:stageName,
  reason:safe.has(e?.message)?e.message:'POB2_WIN_CHECK_FAILED',
  phase:['ENGINE_PHASE_BOOTSTRAP','ENGINE_PHASE_IMPORT','ENGINE_PHASE_EVIDENCE'].includes(e?.phase)?e.phase:null,
  component:['TREE','GEM','ITEM','SELECTION','DECLARATION','RECORD'].includes(e?.component)?e.component:null}));
 process.exitCode=1;
}
