// SPDX-License-Identifier: GPL-3.0-only
// Windows qualification runtime. Offline entry retains its dedicated external
// isolation and Job Object requirements. The separate hosted entry exercises
// the same fixed 1.0 public cases; it does not attest network isolation.
// No production binding, network changes, request-controlled paths or commands.
import {readFile,writeFile,mkdir,cp,copyFile,lstat,rm} from 'node:fs/promises';
import {constants} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {networkInterfaces} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createPrivateScratch} from '../../src/private-directory.mjs';
import {PUBLIC_CAMPAIGN_PINS} from '../../src/public-ci-receipt.mjs';
import {GEMLING} from './public-endgame-result.mjs';
import {decodeNativeDeclarations} from './native-declarations.mjs';
import {readNativeProjection} from './native-projection.mjs';
import {prepareNativeFixture} from './native-import-check.mjs';
import {runInspectionChild} from './inspect-process.mjs';
import {windowsQualificationEnvironment} from './windows-qualification-config.mjs';
import {planBytes,planName,transferFiles,verifyPilotCapture} from './build-lab-ci.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url)),scriptDir=join(root,'research','poe2');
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
export async function openWindowsQualificationRuntime(revision){
 return openRuntime(revision);
}
async function migrationProfile(){
 const {MIGRATION_1_0_PROFILE}=await import('./migration-1_0-profile.mjs');
 const {MIGRATION_CASES,verifyMigrationSource}=await import('./migration-1_0-evidence.mjs');
 return {pins:MIGRATION_1_0_PROFILE.pins,cases:MIGRATION_CASES,verifySource:verifyMigrationSource};
}
export async function openWindowsMigrationRuntime(revision){
 return openRuntime(revision,await migrationProfile());
}
// Only the fixed public/synthetic CI harness calls this entry. Runner facts
// are accidental-use guards, not proof of isolation or a production trust gate.
export async function openWindowsHostedMigrationRuntime(revision){
 return openRuntime(revision,await migrationProfile(),true);
}
async function openRuntime(revision,migration,hostedPublic=false){
 requireMatch(process.platform==='win32'&&process.arch==='x64'&&/^[a-f0-9]{40}$/.test(revision??'')&&
  process.env.POB2_WIN_QUALIFICATION===revision,'POB2_WIN_ENV_INVALID');
 function assertEnvironment(){
  if(hostedPublic){
   requireMatch(process.env.GITHUB_ACTIONS==='true'&&process.env.RUNNER_ENVIRONMENT==='github-hosted'&&
    process.env.GITHUB_REPOSITORY==='telldrasilo/PoB-Lab'&&typeof process.env.GITHUB_WORKSPACE==='string'&&
    resolve(process.env.GITHUB_WORKSPACE).toLowerCase()===resolve(root).toLowerCase(),'POB2_WIN_HOSTED_PUBLIC_REQUIRED');
  }else{
   // Secondary observation only; external isolation is still required.
   requireMatch(Object.values(networkInterfaces()).flat().every(x=>x.internal),'POB2_WIN_NETWORK_PRESENT');
  }
 }
 assertEnvironment();
 requireMatch(git(['-C',root,'rev-parse','HEAD'])===revision&&
  git(['-C',root,'status','--porcelain'])==='','POB2_WIN_SOURCE_MISMATCH');
 const work=join(root,'workspace',migration?'poe2-win-migration-1_0':'poe2-win-qualification',revision);
 const template=join(work,'template'),native=join(work,'native');
 await checkDir(work);await checkDir(template);await checkDir(native);
 const pins=migration?.pins??PUBLIC_CAMPAIGN_PINS;
 for(const [name,pin] of Object.entries(pins)){
  const source=join(work,'sources',name);await checkDir(source);
  requireMatch(git(['-C',source,'rev-parse','HEAD'])===pin&&
   git(['-C',source,'status','--porcelain'])==='','POB2_WIN_SOURCE_MISMATCH');
 }
 verifySource(template,work);
 if(migration)migration.verifySource(template,pins.pob);
 const runtime=Object.fromEntries(await Promise.all(names.map(async name=>
  [name,sha256(await regularBytes(join(native,name),64*1024*1024))])));
 async function fresh(entry,{trial,prepared,syntheticInputs,migrationTrial,migrationInputs,gemInput}={}){
  assertEnvironment();
  const scratch=await createPrivateScratch(work,'case-');
  const tree=join(scratch,'inspect'),cwd=join(tree,'src'),bin=join(scratch,'native');
  await cp(template,tree,{recursive:true,force:false,errorOnExist:true});
  for(const dir of [bin,join(scratch,'home','AppData','Roaming'),join(scratch,'home','AppData','Local'),join(scratch,'tmp')])
   await mkdir(dir,{recursive:true});
  for(const name of names)await copyFile(join(native,name),join(bin,name),constants.COPYFILE_EXCL);
  verifySource(tree,work);
  // Validate the copied native binaries before executing them, not only after.
  for(const name of names)requireMatch(sha256(await regularBytes(join(bin,name),64*1024*1024))===runtime[name]);
  const bytes=prepared?Buffer.from(prepared.xml,'utf8'):null;
  const input=join(cwd,'pob2-inspect.xml');
  if(bytes)await writeFile(input,bytes,{flag:'wx'});
  if(migrationInputs)for(const key of migration.cases)
   await writeFile(join(cwd,'migration-'+key+'.xml'),migrationInputs[key],{flag:'wx'});
  if(syntheticInputs)for(const key of synthetic)await writeFile(join(cwd,key+'-synthetic.xml'),syntheticInputs[key],{flag:'wx'});
  const buildLabPlan=trial?planBytes():null;
  if(buildLabPlan)await writeFile(join(cwd,planName),buildLabPlan,{flag:'wx'});
  if(syntheticInputs)for(const name of transferFiles)
   await writeFile(join(cwd,name),syntheticInputs[name],{flag:'wx'});
  const sourceSha256=bytes?sha256(bytes):null;
  const env=windowsQualificationEnvironment({work:scratch,systemRoot:process.env.SystemRoot,
   compatLoader:join(root,'scripts','lua','headless-compat.lua'),trial,
   fixedGemling:sourceSha256===GEMLING.xmlSha256});
  if(migrationTrial)env.POB2_MIGRATION_TRIAL=migrationTrial;
  const cli=join(bin,'luajit.exe');
  async function verifyUnchanged(){
   verifySource(tree,work);
   if(migration)migration.verifySource(tree,pins.pob);
   for(const name of names)requireMatch(sha256(await regularBytes(join(bin,name),64*1024*1024))===runtime[name]);
   if(bytes)requireMatch((await regularBytes(input,5*1024*1024)).equals(bytes));
   if(migrationInputs)for(const key of migration.cases)
    requireMatch((await regularBytes(join(cwd,'migration-'+key+'.xml'),1024*1024)).equals(migrationInputs[key]));
   if(syntheticInputs)for(const key of synthetic)
    requireMatch((await regularBytes(join(cwd,key+'-synthetic.xml'),1024*1024)).equals(syntheticInputs[key]));
   if(buildLabPlan)requireMatch((await regularBytes(join(cwd,planName),1024*1024)).equals(buildLabPlan));
   if(syntheticInputs)for(const name of transferFiles)
    requireMatch((await regularBytes(join(cwd,name),1024*1024)).equals(syntheticInputs[name]));
  }
  let stdout;
  try{
   const abi=await runInspectionChild(cli,[join(scriptDir,'windows-abi-probe.lua')],{cwd,env,timeoutMs:15000});
   requireMatch(abi.trim()==='POB2_WINDOWS_ABI_OK','POB2_WIN_ABI_MISMATCH');
   stdout=await runInspectionChild(cli,[join(scriptDir,entry)],gemInput?
    {cwd,env,input:gemInput,inputLimit:2*1024*1024}:{cwd,env});
  }catch(e){
   if(e?.message!=='INSPECT_CLOSE_UNCONFIRMED')await verifyUnchanged();
   throw e;
  }
  await verifyUnchanged();
  let result;
  if(prepared)result=readNativeProjection(prepared,prepared.declarations,sourceSha256,stdout);
  else{
   const generated={};
   if(migrationTrial==='capture')for(const key of migration.cases)
    generated[key]=await regularBytes(join(cwd,'migration-'+key+'.xml'),1024*1024);
   if(trial==='1')for(const key of synthetic){
    const file=await regularBytes(join(cwd,key+'-synthetic.xml'),1024*1024);
    requireMatch(Buffer.from(prepareNativeFixture(file).xml,'utf8').equals(file));
    generated[key]=file;
   }
   if(trial==='1'){
    for(const name of transferFiles)generated[name]=await regularBytes(join(cwd,name),1024*1024);
    verifyPilotCapture(generated);
   }
   result={stdout,generated};
  }
  // Only clean a private root created by this run after confirmed child exit
  // and actual source/runtime readback. Failure roots remain for diagnosis.
  await rm(scratch,{recursive:true,force:false});
  return result;
 }
 let busy=false,quarantined=false;
 async function execute(entry,options){
  if(quarantined)throw Error('INSPECT_CLOSE_UNCONFIRMED');
  if(busy)throw Error('POB2_ENGINE_BUSY');
  busy=true;
  try{return await fresh(entry,options);}
  catch(e){if(e?.message==='INSPECT_CLOSE_UNCONFIRMED')quarantined=true;throw e;}
  finally{busy=false;}
 }
 async function verify(){
  if(busy||quarantined)throw Error('POB2_WIN_INVARIANCE');
  assertEnvironment();
  verifySource(template,work);
  for(const name of names)requireMatch(sha256(await regularBytes(join(native,name),64*1024*1024))===runtime[name]);
  requireMatch(git(['-C',root,'status','--porcelain'])===''&&git(['-C',root,'rev-parse','HEAD'])===revision);
 }
 if(migration)return Object.freeze({
  capture(){return execute('migration-1_0-smoke.lua',{migrationTrial:'capture'});},
  reimport(inputs){
   requireMatch(inputs&&Object.keys(inputs).length===migration.cases.length&&migration.cases.every(key=>
    Buffer.isBuffer(inputs[key])&&inputs[key].length>0&&inputs[key].length<=1024*1024),'POB2_WIN_ENV_INVALID');
   return execute('migration-1_0-smoke.lua',{migrationTrial:'reimport',migrationInputs:inputs});
  },
  async qualifyGemComparison(capture,reimport,files){
   const {qualifyMigrationGem}=await import('./migration-1_0-gem-qualification.mjs');
   return qualifyMigrationGem(capture,reimport,files,async (phase,gemInput)=>{
    const entry=phase==='summoner-fixture'?'migration-1_0-minion-fixture.lua':'migration-1_0-gem-worker.lua';
    return (await execute(entry,{gemInput})).stdout;
   });
  },
  verify,runtimeSha256:Object.freeze({...runtime})
 });
 return Object.freeze({
  inspect(input,format){return execute('inspect-once.lua',{prepared:decodeNativeDeclarations(input,format)});},
  synthetic(trial,syntheticInputs){
   requireMatch(['1','2'].includes(trial)&&(trial==='1'?syntheticInputs===undefined:
    [...synthetic,...transferFiles].every(key=>Buffer.isBuffer(syntheticInputs?.[key]))),'POB2_WIN_ENV_INVALID');
   return execute('r1-startup.lua',{trial,syntheticInputs});
  },
  verify,
  runtimeSha256:Object.freeze({...runtime})
 });
}
