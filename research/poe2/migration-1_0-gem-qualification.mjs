// SPDX-License-Identifier: GPL-3.0-only
// Fixed, synthetic qualification for the existing disposable guest. It can
// consume only the Witch fixture from the completed three-case M1 proof.
import {readFileSync,lstatSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {deflateSync} from 'node:zlib';
import {isDeepStrictEqual} from 'node:util';
import {MIGRATION_CASES,compareMigrationRecords} from './migration-1_0-evidence.mjs';
import {compareMigrationGemLevel} from './migration-1_0-gem.mjs';

const phases=['baseline','edit','repeat','cold','refuse'];
const check=(ok,code)=>{if(!ok)throw Error('POB2_MIGRATION_QUALIFICATION_'+code);};
export async function qualifyMigrationGem(capture,reimport,files,runFresh) {
 const proof=compareMigrationRecords(capture,reimport,files);
 const witch=proof.records.find(row=>row.case==='witch');
 const xml=new TextDecoder('utf-8',{fatal:true}).decode(files.witch);
 const input=deflateSync(files.witch).toString('base64url');
 const request={input,format:'code',skillId:'SparkPlayer',level:2};
 let count=0;
 const run=wire=>runFresh(phases[count++],wire);
 const report=await compareMigrationGemLevel(request,run);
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
 return {result:'POB2_MIGRATION_1_0_GEM_REIMPORT_PASS',scope:report.scope,profileId:report.profileId,
  pins:proof.pins,platform:process.platform,sourceSha256:report.sourceSha256,artifactSha256:report.artifact.sha256,
  baseline:report.baseline,candidate:report.candidate,delta:report.delta,negative:'MIGRATION_GEM_LEVEL',
  gui:'NOT_RUN',live:'NOT_RUN'};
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
     writeFileSync(join(dir,'gem-'+step+'.in'),wire,{flag:'wx',mode:0o600});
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
