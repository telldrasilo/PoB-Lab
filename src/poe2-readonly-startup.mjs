// SPDX-License-Identifier: GPL-3.0-only
// Optional local composition only. Enrolled identity is outside the checkout;
// no RPC selects a file, account, command, release or expected digest here.
import {lstatSync,realpathSync,openSync,fstatSync,readSync,closeSync} from 'node:fs';
import {join,resolve,dirname,isAbsolute} from 'node:path';
import {protectedReadFlags,sameFileSnapshot,sameFileIdentity} from './file-identity.mjs';
import {assertPrivateDirectory,assertPrivateFile} from './private-directory.mjs';
import {createPrimaryLab} from '../research/poe2/primary-lab.mjs';
import {createKnightImporter} from '../research/poe2/knight-stages.mjs';
import {createWindowsKnightTransport,createWindowsBuildLabTransport,createWindowsExperimentTransport,createWindowsMigrationTransport,createWindowsReadonlyImport} from '../research/poe2/windows-readonly-transport.mjs';
import {createBuildLabService} from '../research/poe2/build-lab-service.mjs';
import {createBuildExperimentService} from '../research/poe2/build-experiment-result.mjs';
import {createMigrationImportAdapter} from '../research/poe2/migration-1_0-gem.mjs';
import {createMigrationBuildLab} from '../research/poe2/migration-1_0-build-lab.mjs';

const CONFIG_NAME='poe2-readonly.json',MAX_CONFIG_BYTES=2048;
const BUILD_LAB_CONFIG_NAME='poe2-build-lab.json';
const EXPERIMENT_CONFIG_NAME='poe2-experiment.json';
const reasons=new Set(['POB2_WINDOWS_HOST_REQUIRED','POB2_HOST_CONFIG_MISSING','POB2_HOST_CONFIG_INVALID',
 'POB2_HOST_CONFIG_UNVERIFIED','POB2_HOST_COMPONENT_MISSING']);
const invalid=()=>{throw Error('POB2_HOST_CONFIG_INVALID');};
const unverified=()=>{throw Error('POB2_HOST_CONFIG_UNVERIFIED');};

function ordinary(path,directory){
 const stat=lstatSync(path,{bigint:true});
 if(stat.isSymbolicLink()||(directory?!stat.isDirectory():!stat.isFile()))unverified();
 const named=resolve(path),actual=resolve(realpathSync.native(path));
 if(process.platform==='win32'?named.toLowerCase()!==actual.toLowerCase():named!==actual)unverified();
 return stat;
}
function parents(path){
 for(let current=resolve(path);;){
  ordinary(current,true);const parent=dirname(current);if(parent===current)break;current=parent;
 }
}
const allowed=stat=>stat.isFile()&&!stat.isSymbolicLink()&&stat.nlink===1n&&
 stat.size>0n&&stat.size<=BigInt(MAX_CONFIG_BYTES);

// Root is trusted controller/test configuration, never a request parameter.
// Windows ACLs are checked without changing them. POSIX tests establish the
// bounded ordinary-file contract, not Windows owner/ACL/reparse acceptance.
export const readPoe2StartupConfiguration=stateRoot=>readStartupConfiguration(stateRoot,CONFIG_NAME);
export const readPoe2ExperimentStartupConfiguration=stateRoot=>readStartupConfiguration(stateRoot,EXPERIMENT_CONFIG_NAME);
// The existing private local file reader also admits the fixed draft publication config.
export const readDraftPublishStartupConfiguration=stateRoot=>readStartupConfiguration(stateRoot,'draft-publish.json');
async function readStartupConfiguration(stateRoot,name){
 let fd;
 try{
  if(typeof stateRoot!=='string'||!isAbsolute(stateRoot)||resolve(stateRoot)!==stateRoot)invalid();
  parents(stateRoot);const rootBefore=ordinary(stateRoot,true);
  const path=join(stateRoot,name),before=ordinary(path,false);
  if(!allowed(before))invalid();
  // Existing fixed helpers each have a 15-second bound. Settle both before
  // returning, without serially delaying the unrelated PoE1 listener.
  const checks=await Promise.allSettled([assertPrivateDirectory(stateRoot),assertPrivateFile(path)]);
  if(checks.some(check=>check.status!=='fulfilled'))unverified();
  parents(stateRoot);
  if(!sameFileIdentity(rootBefore,ordinary(stateRoot,true))||!sameFileSnapshot(before,ordinary(path,false)))unverified();
  fd=openSync(path,protectedReadFlags());const opened=fstatSync(fd,{bigint:true});
  if(!allowed(opened)||!sameFileSnapshot(before,opened))unverified();
  const bytes=Buffer.alloc(MAX_CONFIG_BYTES+1);let length=0;
  while(length<bytes.length){const n=readSync(fd,bytes,length,bytes.length-length,length);if(!n)break;length+=n;}
  const after=fstatSync(fd,{bigint:true}),named=ordinary(path,false);
  if(length!==Number(opened.size)||!allowed(after)||!allowed(named)||
     !sameFileSnapshot(opened,after)||!sameFileSnapshot(after,named)||
     !sameFileIdentity(rootBefore,ordinary(stateRoot,true)))unverified();
  let config;
  try{config=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,length)));}
  catch{invalid();}
  // The transport below owns the exact six-field/value admission. A file
  // read, even with protected ACLs, is not an independent deployment permit.
  return Object.freeze(config);
 }catch(error){
  if(error?.code==='ENOENT')throw Error('POB2_HOST_CONFIG_MISSING');
  throw Error(reasons.has(error?.message)?error.message:'POB2_HOST_CONFIG_UNVERIFIED');
 }finally{if(fd!==undefined)closeSync(fd);}
}

// Pure trusted composition, also used by fixture tests. The production entry
// below supplies its own Windows admission/reader/factory unconditionally.
export async function preparePoe2ReadonlyStartup({enabled=false,importsEnabled=false,loadImport}={}){
 const result=(poe2Import,state,reason=null)=>Object.freeze({poe2Import,state,reason});
 if(enabled!==true)return result(null,'DISABLED');
 if(importsEnabled!==true)return result(null,'DISABLED','POB2_IMPORTS_DISABLED');
 try{
  if(typeof loadImport!=='function')throw Error();
  const importer=await loadImport();
  if(typeof importer!=='function')throw Error();
  return result(importer,'CANDIDATE_BOUND');
 }catch(error){
  return result(null,'UNAVAILABLE',reasons.has(error?.message)?error.message:'POB2_STARTUP_UNVERIFIED');
 }
}

export function createPoe2ReadonlyStartup({enabled=false,importsEnabled=false,env=process.env}={}){
 return preparePoe2ReadonlyStartup({enabled,importsEnabled,loadImport:async()=>{
  if(process.platform!=='win32')throw Error('POB2_WINDOWS_HOST_REQUIRED');
  if(typeof env.LOCALAPPDATA!=='string'||!isAbsolute(env.LOCALAPPDATA))invalid();
  const config=await readPoe2StartupConfiguration(join(env.LOCALAPPDATA,'PoB-CI-Host'));
  return admitPoe2ArchiveImport(config,env);
 }});
}

export async function admitPoe2ArchiveImport(config,env=process.env){
 if(process.platform!=='win32')throw Error('POB2_WINDOWS_HOST_REQUIRED');
 await assertCalculationKey(env,'pob2-readonly-host');
 return createWindowsReadonlyImport({config,env});
}

export async function preparePoe2BuildLabStartup({enabled=false,loadTrial}={}){
 const result=(poe2BuildLab,state,reason=null)=>Object.freeze({poe2BuildLab,state,reason});
 if(enabled!==true)return result(null,'DISABLED');
 try{
  if(typeof loadTrial!=='function')invalid();
  const runIsolatedTrial=await loadTrial();
  return result(createBuildLabService({runIsolatedTrial}),'CANDIDATE_BOUND');
 }catch(error){
  return result(null,'UNAVAILABLE',reasons.has(error?.message)?error.message:'POB2_STARTUP_UNVERIFIED');
 }
}

async function loadBuildLabTransport(env,readConfig,createTransport){
 if(process.platform!=='win32')throw Error('POB2_WINDOWS_HOST_REQUIRED');
 if(typeof env.LOCALAPPDATA!=='string'||!isAbsolute(env.LOCALAPPDATA)||
    typeof env.USERPROFILE!=='string'||!isAbsolute(env.USERPROFILE))invalid();
 const config=await readConfig(join(env.LOCALAPPDATA,'PoB-CI-Host'));
 const key=join(env.USERPROFILE,'.ssh','pob2-build-lab-host');
 parents(dirname(key));ordinary(key,false);
 await assertPrivateFile(key);
 return createTransport({config,env});
}

export function createPoe2BuildLabStartup({enabled=false,env=process.env}={}){
 return preparePoe2BuildLabStartup({enabled,loadTrial:async()=>{
  if(process.platform!=='win32')throw Error('POB2_WINDOWS_HOST_REQUIRED');
  if(typeof env.LOCALAPPDATA!=='string'||!isAbsolute(env.LOCALAPPDATA)||
     typeof env.USERPROFILE!=='string'||!isAbsolute(env.USERPROFILE))invalid();
  const config=await readStartupConfiguration(join(env.LOCALAPPDATA,'PoB-CI-Host'),BUILD_LAB_CONFIG_NAME);
  return admitPoe2BuildLabTransport(config,env);
 }});
}

export async function preparePoe2ExperimentStartup({enabled=false,loadTrial}={}){
 const result=(poe2Experiment,state,reason=null)=>Object.freeze({poe2Experiment,state,reason});
 if(enabled!==true)return result(null,'DISABLED');
 try{
  if(typeof loadTrial!=='function')invalid();
  const runIsolatedTrial=await loadTrial();
  return result(createBuildExperimentService({runIsolatedTrial}),'CANDIDATE_BOUND');
 }catch(error){
  return result(null,'UNAVAILABLE',reasons.has(error?.message)?error.message:'POB2_STARTUP_UNVERIFIED');
 }
}

// Owner-local preflight uses a verified receipt before the binding exists.
export function admitPoe2ExperimentTransport(config,env=process.env){
 return loadBuildLabTransport(env,async()=>config,createWindowsExperimentTransport);
}
export function createPoe2ExperimentStartup({enabled=false,env=process.env}={}){
 return preparePoe2ExperimentStartup({enabled,
  loadTrial:()=>loadBuildLabTransport(env,readPoe2ExperimentStartupConfiguration,createWindowsExperimentTransport)});
}

// One approved manifest for ordinary use and explicit replay on the same pin.
export async function createPrimaryStartup(enabled){
 if(!enabled)return null;
 try{
  const run=await loadBuildLabTransport(process.env,root=>readStartupConfiguration(root,'poe2-primary.json'),
   createWindowsKnightTransport);
  return {lab:createPrimaryLab(run),replay:createKnightImporter(run)};
 }catch{return null;}
}

// The preactivation qualification uses this same key and host admission.
export async function admitPoe2BuildLabTransport(config,env=process.env){
 if(process.platform!=='win32')throw Error('POB2_WINDOWS_HOST_REQUIRED');
 await assertCalculationKey(env,'pob2-build-lab-host');
 return createWindowsBuildLabTransport({config,env});
}
async function assertCalculationKey(env,name){
 if(typeof env.USERPROFILE!=='string'||!isAbsolute(env.USERPROFILE))invalid();
 const key=join(env.USERPROFILE,'.ssh',name);
 parents(dirname(key));ordinary(key,false);
 await assertPrivateFile(key);
}


// Optional release binding, reusing the same calculation account and key.
// A missing 1.0 binding does not disable existing operations.
export async function preparePoe2MigrationStartup({enabled=false,historicalImport,loadTrial}={}){
 const result=(state,reason=null,poe2Import=historicalImport??null,poe2Migration=null)=>
  Object.freeze({state,reason,poe2Import,poe2Migration});
 if(enabled!==true)return result('DISABLED');
 try{
  if(typeof historicalImport!=='function'||typeof loadTrial!=='function')invalid();
  const runFresh=await loadTrial();
  return result('CANDIDATE_BOUND',null,createMigrationImportAdapter({runFresh,historicalImport}),
   createMigrationBuildLab(runFresh));
 }catch(error){return result('UNAVAILABLE',reasons.has(error?.message)?error.message:'POB2_STARTUP_UNVERIFIED');}
}
export function createPoe2MigrationStartup({enabled=false,historicalImport,env=process.env}={}){
 return preparePoe2MigrationStartup({enabled,historicalImport,
  loadTrial:()=>loadBuildLabTransport(env,root=>readStartupConfiguration(root,'poe2-migration-1_0.json'),
   createWindowsMigrationTransport)});
}
