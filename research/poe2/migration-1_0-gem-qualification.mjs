// SPDX-License-Identifier: GPL-3.0-only
// Fixed, synthetic qualification for the existing disposable guest. It can
// consume only the Witch fixture from the completed three-case M1 proof.
import {readFileSync,lstatSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {deflateSync,inflateSync} from 'node:zlib';
import {isDeepStrictEqual} from 'node:util';
import {MIGRATION_CASES,compareMigrationRecords} from './migration-1_0-evidence.mjs';
import {createMigrationImportAdapter} from './migration-1_0-gem.mjs';
import {createMigrationBuildLab} from './migration-1_0-build-lab.mjs';
import {EXPERIMENT,rangerRequirements} from './build-experiment-contract.mjs';
import {DESIGN} from './build-lab-service.mjs';
import {qualifyMigrationSummoner,summonerPhases} from './migration-1_0-summoner.mjs';
import {createHandler} from '../../src/server.mjs';
import {encodeMigrationFrame} from './migration-1_0-wire.mjs';
import {invokeMigrationGuest} from './ssh-readonly-entry.mjs';
import {importThroughHandler,callThroughHandler} from './check-import-candidate.mjs';

const rangerPhases=['ranger-design','ranger-baseline','ranger-edit','ranger-repeat','ranger-cold'];
const dotPhases=['dot-baseline','dot-edit','dot-repeat','dot-cold','dot-refuse'];
const supportPhases=['support-baseline','support-edit','support-repeat','support-cold',
 'support-noop-baseline','support-noop-edit','support-noop-repeat','opaque-item'];
const phases=['baseline','edit','repeat','cold','refuse','import','import-repeat','import-cold',
 ...rangerPhases,...dotPhases,...supportPhases,...summonerPhases];
const check=(ok,code)=>{if(!ok)throw Error('POB2_MIGRATION_QUALIFICATION_'+code);};
export async function qualifyMigrationGem(capture,reimport,files,runFresh) {
 const proof=compareMigrationRecords(capture,reimport,files);
 const witch=proof.records.find(row=>row.case==='witch');
 const xml=new TextDecoder('utf-8',{fatal:true}).decode(files.witch);
 const input=deflateSync(files.witch).toString('base64url');
 let count=0,trialError;
 async function run(wire){
  try{
   const stdout=await runFresh(phases[count++],wire);
   // Reuse the actual fixed native response to qualify the guest wire.
   // This does not attest SSH or OS sandbox execution.
   const identity={version:1,projectRevision:'a'.repeat(40),codeDigest:'b'.repeat(64),runtimeDigest:'c'.repeat(64)};
   return (await invokeMigrationGuest({command:'migration-1_0-v1',manifest:identity,
    input:encodeMigrationFrame(identity,wire),createRuntime:async()=>async bytes=>{
     check(bytes.equals(wire),'WIRE_BYTES');return stdout;
    }})).toString('utf8');
  }catch(error){trialError=error;throw error;}
 }
 const wrongProfile=()=>{throw Error('WRONG_PROFILE');};
 const adapter=createMigrationImportAdapter({runFresh:run,historicalImport:wrongProfile});
 const handler=createHandler({token:'synthetic-native-gateway-qualification',importsEnabled:true,experimentsEnabled:true,
  poe2Import:adapter,poe2BuildLab:{call:wrongProfile},poe2Experiment:wrongProfile,
  poe2Migration:createMigrationBuildLab(run),lab:{importBuild:wrongProfile}});
 const action={skillId:'SparkPlayer',sourceGroup:witch.mainGroup,weaponSet:witch.selectedSet};
 const report=await callThroughHandler(handler,EXPERIMENT,{version:1,game:'poe2',profileId:proof.profileId,
  input,format:'code',action,operations:[{type:'setGemLevel',group:action.sourceGroup,skillId:action.skillId,level:2}],
  scenarios:[{}],exportScenario:1}).catch(error=>{throw trialError??error;});
 check(count===4&&report.status==='REIMPORT_VERIFIED'&&report.sourceSha256===witch.xmlSha256&&
  report.baseline.gemLevel===1&&report.candidate.gemLevel===2&&report.delta.TotalDPS>0,'SPARK_DELTA');
 for(const key of ['Life','Mana','EnergyShield','TotalDPS','AverageDamage','Speed','ManaCost'])
  check(report.baseline.stats[key]===witch.stats[key],'M1_DRIFT');
 // Exercise a rejected no-op in a separate root. Only the fixed refusal code
 // may be returned. A numeric result or export here is a qualification failure.
 const rejected=await run(Buffer.from(JSON.stringify({xml,skillId:'SparkPlayer',level:1})));
 const marker='POB2_MIGRATION_GEM_TRIAL_V1\t';
 const lines=rejected.trimEnd().split(/\r?\n/);
 check(lines.filter(line=>line.startsWith(marker)).length===1&&lines.at(-1).startsWith(marker)&&
  isDeepStrictEqual(JSON.parse(lines.at(-1).slice(marker.length)),{status:'REJECTED',reason:'MIGRATION_GEM_LEVEL'}),'REFUSAL');
 const shadow=proof.records.find(row=>row.case==='shadow');
 const imported=await importThroughHandler(handler,{game:'poe2',format:'code',input:deflateSync(files.shadow).toString('base64url')})
  .catch(error=>{throw trialError??error;});
 check(imported.sourceSha256===shadow.xmlSha256&&imported.independentReimport==='VERIFIED'&&
  imported.context.className==='Shadow'&&imported.stats.TotalDPS===shadow.stats.TotalDPS,'GATEWAY_IMPORT');
 const ranger=await callThroughHandler(handler,DESIGN,{profileId:proof.profileId,briefId:'ranger-lightning-arrow-campaign',available:rangerRequirements})
  .catch(error=>{throw trialError??error;});
 const dot=await qualifyContagion(handler,proof.profileId,run).catch(error=>{throw trialError??error;});
 const support=await qualifySupport(handler,proof.profileId,xml).catch(error=>{throw trialError??error;});
 const summoner=await qualifyMigrationSummoner(runFresh);
 return {result:'POB2_MIGRATION_1_0_GEM_REIMPORT_PASS',scope:report.scope,profileId:report.profileId,
  pins:proof.pins,platform:process.platform,sourceSha256:report.sourceSha256,artifactSha256:report.artifact.sha256,
  baseline:report.baseline,candidate:report.candidate,delta:report.delta,negative:'MIGRATION_GEM_LEVEL',
  imported:{className:imported.context.className,sourceSha256:imported.sourceSha256,
   exportSha256:imported.exportSha256,context:imported.context,stats:imported.stats},
  ranger:{briefId:ranger.briefId,campaign:ranger.campaign,source:ranger.sourceSha256,artifact:ranger.artifact.sha256,
   baseline:ranger.baseline,candidate:ranger.candidate,delta:ranger.delta,equipment:ranger.equipment},
  dot,support,summoner,gui:'NOT_RUN',live:'NOT_RUN'};
}

// Add one existing, disabled Rapid Casting I to the fixed three-case proof's
// level-one Spark. Check the support's native application to that exact gem.
export async function qualifySupport(handler,profileId,witchXml) {
 const sparks=[...witchXml.matchAll(/<Gem [^>]*\bskillId="SparkPlayer"[^>]*\/>/g)];
 check(sparks.length===1&&!witchXml.includes('SupportRapidCastingPlayer'),'SUPPORT_FIXTURE');
 const line='<Gem corruptLevel="0" corrupted="false" count="1" enableGlobal1="true" enableGlobal2="true" '+
  'enabled="false" gemId="Metadata/Items/Gems/SupportGemArcaneTempo" level="1" nameSpec="Rapid Casting I" '+
  'quality="0" skillId="SupportRapidCastingPlayer" variantId="RapidCastingSupport"/>';
 const source=witchXml.replace(sparks[0][0],m=>m+'\n\t\t\t\t'+line);
 const operation={type:'toggleSupport',group:1,skillId:'SupportRapidCastingPlayer',enabled:true};
 const base={version:1,game:'poe2',profileId,format:'code',scenarios:[{}],exportScenario:1};
 const args={...base,input:deflateSync(source).toString('base64url'),action:{sourceGroup:1,weaponSet:1,skillId:'SparkPlayer'}};
 const result=await callThroughHandler(handler,EXPERIMENT,{...args,operations:[operation]});
 check(result.status==='REIMPORT_VERIFIED'&&result.baseline.support.applied===false&&
  result.candidate.support.applied===true&&result.delta.Speed>0&&result.delta.TotalDPS>0,'SUPPORT_EFFECT');
 const noChange=await callThroughHandler(handler,EXPERIMENT,{...args,operations:[{...operation,enabled:false}]});
 check(noChange.status==='REFUSED'&&noChange.reason==='MIGRATION_SUPPORT_NO_CHANGE'&&noChange.artifact===null,'SUPPORT_NOOP');
 // This native-saved magic bow retains an unparsed explicit line through
 // SaveDB/loadBuildFromXML. PoB ignores that line when calculating damage.
 const opaque=bounded(fileURLToPath(new URL('./fixtures/public/ranger12-unparsed-mod-0250.pob.txt',import.meta.url))).toString('ascii').trim();
 const skillId='LightningArrowPlayer';
 const rejected=await callThroughHandler(handler,EXPERIMENT,{...base,input:opaque,
  action:{sourceGroup:1,weaponSet:1,skillId},operations:[{type:'setGemLevel',group:1,skillId,level:2}]});
 check(rejected.status==='REFUSED'&&rejected.sourceSha256==='f88568b2772cee1a873f069a95d8351d6519163b68764bfdc0728e041f58eaf6'&&
  rejected.reason==='MIGRATION_UNPARSED_ITEM_MOD'&&rejected.baseline===null&&rejected.artifact===null,'OPAQUE_ITEM');
 return {sourceSha256:result.sourceSha256,artifactSha256:result.artifact.sha256,baseline:result.baseline,candidate:result.candidate,
  delta:result.delta,noChange:noChange.reason,unparsedItem:rejected.reason};
}

// One 1.0 synthetic Lich. Swift Affliction I is linked to Contagion and the
// active second weapon set contains a Splintered Tower Shield. Its explicit
// attributes meet the two gem levels; a level-20 request exceeds native Int.
export async function qualifyContagion(handler,profileId,runFresh) {
 const code=bounded(fileURLToPath(new URL('./fixtures/public/lich90-contagion-0250.pob.txt',import.meta.url))).toString('ascii').trim();
 const action={sourceGroup:1,weaponSet:2,skillId:'ContagionPlayer'};
 const result=await callThroughHandler(handler,EXPERIMENT,{version:1,game:'poe2',profileId,
  input:code,format:'code',action,operations:[{type:'setGemLevel',group:1,skillId:action.skillId,level:13}],scenarios:[{}],exportScenario:1});
 check(result.status==='REIMPORT_VERIFIED'&&result.sourceSha256==='41c873b62758495bbe4dda2e7d822cb9c26e4be1f2d7f5a675f3ab02b32e59e0'&&
  result.baseline.gemLevel===12&&result.candidate.gemLevel===13&&result.delta.ChaosDot>0&&result.delta.TotalDot>0&&
  result.delta.TotalDPS===0&&result.delta.ManaCost===4&&result.baseline.context.characterLevel===90&&
  result.baseline.context.enemyLevel===82&&result.baseline.context.boss==='Pinnacle'&&result.baseline.context.effectiveSet===2,'CONTAGION');
 const xml=inflateSync(Buffer.from(code,'base64url'),{maxOutputLength:32768}).toString('utf8');
 const rejected=await runFresh(Buffer.from(JSON.stringify({xml,skillId:action.skillId,level:20})));
 const marker='POB2_MIGRATION_GEM_TRIAL_V1\t';
 const lines=rejected.trimEnd().split(/\r?\n/);
 check(lines.filter(line=>line.startsWith(marker)).length===1&&lines.at(-1).startsWith(marker)&&
  isDeepStrictEqual(JSON.parse(lines.at(-1).slice(marker.length)),{status:'REJECTED',reason:'MIGRATION_GEM_REQUIREMENTS'}),'CONTAGION_REQUIREMENTS');
 return {sourceSha256:result.sourceSha256,artifactSha256:result.artifact.sha256,baseline:result.baseline,candidate:result.candidate,
  delta:result.delta,refusal:'MIGRATION_GEM_REQUIREMENTS',uptime:result.uptime};
}

function bounded(path) {
 const st=lstatSync(path);
 check(st.isFile()&&!st.isSymbolicLink()&&st.nlink===1&&st.size>0&&st.size<=1024*1024,'FILE');
 const bytes=readFileSync(path);
 check(st.size===bytes.length,'FILE');
 return bytes;
}
// The Bash harness stages and tears down each engine root sequentially. Replay
// only the earlier fixed replies and prepare the next exact request on disk.
async function nextFixedTrial(dir,phase) {
 check(phases.includes(phase)||phase==='finish','PHASE');
 const files=Object.fromEntries(MIGRATION_CASES.map(key=>[key,bounded(join(dir,'migration-'+key+'.xml'))]));
 const waiting=Symbol('prepared');
 try {
  const report=await qualifyMigrationGem(bounded(join(dir,'capture.out')).toString('utf8'),
   bounded(join(dir,'reimport.out')).toString('utf8'),files,(step,wire)=>{
    if(step===phase) {
     writeFileSync(join(dir,'gem-'+step+'.in'),wire??Buffer.alloc(0),{flag:'wx',mode:0o600});
     throw waiting;
    }
    return bounded(join(dir,'gem-'+step+'.out')).toString('utf8');
   });
  check(phase==='finish','PHASE');
  console.log(JSON.stringify(report));
 } catch(error) {if(error!==waiting)throw error;}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
 const [dir,phase,...extra]=process.argv.slice(2);
 check(dir&&extra.length===0,'ARGUMENT');
 await nextFixedTrial(dir,phase);
}
