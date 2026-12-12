// SPDX-License-Identifier: GPL-3.0-only
import {createHash} from 'node:crypto';
import {deflateSync} from 'node:zlib';
import {isDeepStrictEqual} from 'node:util';
import {compareMigrationGemLevel} from './migration-1_0-gem.mjs';

const frame='POB2_MIGRATION_SUMMONER_FIXTURES_V1\t';
const trialFrame='POB2_MIGRATION_GEM_TRIAL_V1\t';
const check=(ok,reason)=>{if(!ok)throw Error('POB2_MIGRATION_MATRIX_'+reason);};
const sha=text=>createHash('sha256').update(text,'utf8').digest('hex');
function record(stdout,marker) {
 check(typeof stdout==='string'&&Buffer.byteLength(stdout)<=1024*1024,'REPLY');
 const lines=stdout.trimEnd().split(/\r?\n/);
 const matches=lines.filter(s=>s.startsWith(marker));
 check(matches.length===1&&matches[0]===lines.at(-1),'REPLY');
 return JSON.parse(matches[0].slice(marker.length));
}
export const summonerPhases=Object.freeze(['summoner-fixture','zombie-baseline','zombie-edit',
 'zombie-repeat','zombie-cold','empty-meta','third-set']);
export async function qualifyMigrationSummoner(runFresh) {
 const fixture=record(await runFresh(summonerPhases[0],null),frame);
 check(fixture&&Object.keys(fixture).length===2&&['minion','meta'].every(k=>
  typeof fixture[k]==='string'&&fixture[k].length>0&&Buffer.byteLength(fixture[k])<=768*1024),'FIXTURE');
 let index=1;
 const request={input:deflateSync(fixture.minion).toString('base64url'),format:'code',
  skillId:'RaiseZombiePlayer',level:11};
 const outcome=await compareMigrationGemLevel(request,bytes=>runFresh(summonerPhases[index++],bytes));
 check(index===5&&outcome.status==='REIMPORT_VERIFIED'&&outcome.baseline.context.className==='Witch'&&
  outcome.baseline.context.characterLevel===82&&outcome.baseline.context.enemyLevel===82&&
  outcome.baseline.context.boss==='Pinnacle'&&outcome.baseline.gemLevel===10&&
  outcome.candidate.gemLevel===11&&outcome.delta.MinionLife>0&&outcome.delta.MinionTotalDPS>0,'ZOMBIE');
 async function refused(input,reason){
  const reply=record(await runFresh(summonerPhases[index++],Buffer.from(JSON.stringify(input))),trialFrame);
  check(isDeepStrictEqual(reply,{status:'REJECTED',reason}),'REJECTION');
  return {source:sha(input.xml),reason};
 }
 const meta=await refused({xml:fixture.meta,skillId:'MetaCastOnElementalAilmentPlayer'},'MIGRATION_META_TRIGGER_UNSUPPORTED');
 // This otherwise valid synthetic set requests the locked third weapon set.
 // There must be exactly one Items and one ItemSet selector in this fixture.
 let changes=0;
 const third=fixture.minion.replace(/(<(?:Items|ItemSet)\b[^>]*?\bweaponSet=")1"/g,(_,prefix)=>{
  changes++;return prefix+'3"';
 });
 check(changes===2,'FIXTURE');
 const locked=await refused({xml:third,skillId:'RaiseZombiePlayer'},'MIGRATION_THIRD_SET_UNSUPPORTED');
 return {source:outcome.sourceSha256,artifact:outcome.artifact.sha256,baseline:outcome.baseline,
  candidate:outcome.candidate,delta:outcome.delta,meta,locked,scope:'PER_SUMMONED_ZOMBIE',
  summonAvailability:'UNVERIFIED',uptime:'UNVERIFIED',sustain:'UNVERIFIED'};
}
