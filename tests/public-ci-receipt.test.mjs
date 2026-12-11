// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createCiService,parseJobReceipt} from '../src/local-ci-queue.mjs';
import {createSshExecutor} from '../src/local-ci-ssh.mjs';
import {inflateSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {PUBLIC_CAMPAIGN_RECIPE,PUBLIC_CAMPAIGN_FIXTURES,createPublicCampaignEnvelope,parsePublicCiReceipt} from '../src/public-ci-receipt.mjs';
const sha='a'.repeat(40),f=value=>({status:'OBSERVED',value}),missing={status:'MISSING',value:null};
function sample(fixture){
 const fixed=PUBLIC_CAMPAIGN_FIXTURES.find(x=>x.fixture===fixture);
 return {...fixed,result:'VERIFIED_PUBLIC_CAMPAIGN_REPEAT_PARTIAL',version:'0.23.1',tree:'0_5',
  context:{configSet:f(1),weaponSet:f(1),skillPart:missing,enemyLevel:f(25),boss:f('None'),effective:f(true),buffs:f(true),combat:f(false)},
  stats:{Life:f(100),EnergyShield:f(0),Mana:f(100),Spirit:f(30),TotalDPS:missing,AverageDamage:f(7)},
  windows:'NOT_RUN',gui:'NOT_RUN',live:'NOT_RUN',independentReimport:'NOT_RUN',game1_0:'UNVERIFIED',
  declaredScenario:{flags:{conditionBeenHitRecently:true,conditionCritRecently:true,conditionEnemyBleeding:true,
   conditionEnemyChilled:true,conditionEnemyIgnited:true,conditionEnemyCriticalWeakness:fixture==='mercenary41'?true:null,
   bannerPlanted:fixture==='mercenary41'?true:null,buffLifetap:fixture==='oracle25'?true:null},
   enemyLevelInput:null,enemyLevelPlaceholder:82,effectiveParity:'NOT_ESTABLISHED'}};
}
const cases=()=>PUBLIC_CAMPAIGN_FIXTURES.map(x=>sample(x.fixture));
const receipt=(rows,exitCode=0)=>JSON.stringify(createPublicCampaignEnvelope(sha,rows))+'\nPOB_CI_RESULT\t'+sha+'\tpublic-complete\t'+exitCode;
test('host pins exact original decoded public input digests, independently of receipt',()=>{
 for(const v of PUBLIC_CAMPAIGN_FIXTURES){
  const code=readFileSync(new URL('../research/poe2/fixtures/public/'+v.fixture+'.pob.txt',import.meta.url),'utf8').trim();
  const bytes=inflateSync(Buffer.from(code,'base64url'),{maxOutputLength:5*1024*1024});
  assert.equal(createHash('sha256').update(bytes).digest('hex'),v.sourceSha256);
 }
});
test('both fixed public cases are required; numeric zero and missing DPS stay distinct',()=>{
 const e=parsePublicCiReceipt(sha,receipt(cases()));
 assert.equal(e.state,'PASS');assert.equal(e.publicCampaign.length,2);
 assert.equal(e.publicCampaign[0].stats.EnergyShield.value,0);
 assert.equal(e.publicCampaign[0].stats.TotalDPS.status,'MISSING');
 assert.equal(e.publicCampaign[0].stats.AverageDamage.value,7);
 assert.equal(e.game1_0,'UNVERIFIED');assert.equal(e.gui,'NOT_RUN');
});
test('per-case deterministic refusal is visible; uncertain close never counts as confirmed failure or PASS',()=>{
 for(const [reason,state] of [['POB2_IMPORT_STRUCTURE_MISMATCH','FAIL'],['INSPECT_CLOSE_UNCONFIRMED','UNVERIFIED'],['INSPECT_TIMEOUT','UNVERIFIED']]){
  const c=cases();c[1]={fixture:'mercenary41',result:'FAIL',reason,component:'TREE',phase:'ENGINE_PHASE_EVIDENCE'};
  const e=parsePublicCiReceipt(sha,receipt(c,1));assert.equal(e.state,state);assert.equal(e.publicCampaign[1].reason,reason);
  assert.throws(()=>parsePublicCiReceipt(sha,receipt(c,0)),/CI_EVIDENCE_INVALID/);
 }
});
test('wrong fixture, source, version, context, release claim, extras and duplicate JSON refuse',()=>{
 for(const edit of [r=>r.cases.reverse(),r=>r.cases.pop(),r=>r.cases[0].sourceSha256='b'.repeat(64),
  r=>r.cases[0].skill='Twister',r=>r.cases[0].context.configSet=f(2),r=>r.cases[0].context.effective=f(false),
  r=>r.cases[0].stats.Life=f(0),r=>r.cases[0].stats.AverageDamage=f(0),r=>r.cases[0].stats.TotalDPS={status:'MISSING',value:0},
  r=>r.cases[0].declaredScenario.enemyLevelInput=82,r=>r.cases[0].game1_0='VERIFIED',
  r=>r.cases[0].private='not allowed',r=>r.utf='b'.repeat(40),r=>r.revision='b'.repeat(40)]){
  const env=createPublicCampaignEnvelope(sha,cases());edit(env);
  assert.throws(()=>parsePublicCiReceipt(sha,JSON.stringify(env)+'\nPOB_CI_RESULT\t'+sha+'\tpublic-complete\t0'),/CI_EVIDENCE_INVALID/);
 }
 const valid=receipt(cases());
 assert.throws(()=>parsePublicCiReceipt(sha,valid.replace('"result":','"result":"duplicate","result":')),/CI_EVIDENCE_INVALID/);
 for(const bad of [valid+'\nextra',valid.replace('public-complete','complete'),valid.replace(/\t0$/,'\t1'),'a'.repeat(16385)])
  assert.throws(()=>parsePublicCiReceipt(sha,bad),/CI_EVIDENCE_INVALID/);
});
test('failure diagnostics cannot include a path or raw error',()=>{
 const c=cases();c[1]={fixture:'mercenary41',result:'FAIL',reason:'/home/private/secret',component:null,phase:null};
 assert.throws(()=>receipt(c,1),/CI_EVIDENCE_INVALID/);
});

test('public receipt is not a synthetic or Windows receipt; no cross-recipe PASS',()=>{
 const publicReceipt=receipt(cases());
 assert.equal(parseJobReceipt(PUBLIC_CAMPAIGN_RECIPE,sha,publicReceipt).state,'PASS');
 for(const r of ['linux-offline','linux-poe2-engine','windows-targeted'])
  assert.throws(()=>parseJobReceipt(r,sha,publicReceipt),/CI_EVIDENCE_INVALID/);
 assert.throws(()=>parseJobReceipt(PUBLIC_CAMPAIGN_RECIPE,sha,'POB_CI_RESULT\t'+sha+'\tunit-complete\t0'));
 assert.throws(()=>parseJobReceipt(PUBLIC_CAMPAIGN_RECIPE,sha,'POB_CI_RESULT\t'+sha+'\tcomplete\t0'));
 assert.equal(parseJobReceipt(PUBLIC_CAMPAIGN_RECIPE,sha,'POB_CI_RESULT\t'+sha+'\tevidence\t1').state,'UNVERIFIED');
});
test('separate opt-in adapter reuses durable single-slot queue and fixed scope',async()=>{
 const db=new DatabaseSync(':memory:');
 try{
  let calls=0;
  const request={recipe:PUBLIC_CAMPAIGN_RECIPE,revision:sha};
  const normal=createCiService({db,adapters:{'linux-offline':async()=>{throw Error('unexpected');}}});
  assert.equal(normal.submit(request).reason,'RECIPE_NOT_ENROLLED');
  assert.equal(normal.status().scope,'LOCAL_SYNTHETIC_CI_ONLY');
  const enabled=createCiService({db,adapters:{[PUBLIC_CAMPAIGN_RECIPE]:async rev=>{calls++;assert.equal(rev,sha);return receipt(cases());}}});
  for(const extra of [{input:'forbidden'},{fixture:'oracle25'},{command:'forbidden'},{path:'forbidden'}])
   assert.equal(enabled.submit({...request,...extra}).reason,'REQUEST_SCHEMA');
  const job=enabled.submit(request).job;assert.equal(job.state,'QUEUED');
  await enabled.idle();
  const result=enabled.result(job.job_id);assert.equal(result.scope,'LOCAL_FIXED_PUBLIC_CAMPAIGN_ONLY');
  assert.equal(result.job.state,'PASS');assert.equal(result.job.evidence.publicCampaign.length,2);
  assert.equal(enabled.submit(request).status,'EXISTS');assert.equal(calls,1);
  assert.equal(enabled.status().scope,'LOCAL_FIXED_CI_ONLY');
 }finally{db.close();}
});
test('SSH executor refuses public route until explicit local config flag; uses same fixed resolver/key/command',async()=>{
 const calls=[];
 const settings=enabled=>({vmId:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',mac:'00155D000001',hostKeyAlias:'pob-ci',...(enabled?{publicCampaignEnabled:true}:{})});
 const options=enabled=>({platform:'win32',env:{SystemRoot:'C:/Windows',USERPROFILE:'C:/Users/test'},
  read:()=>JSON.stringify(settings(enabled)),exists:()=>true,run:async(file,args,opts)=>{
   calls.push({file,args,opts});
   return {stdout:args.at(-1)==='probe'?'POB_CI_PROBE_OK pobrunner\n':args.includes('run')?receipt(cases()):'172.20.1.5\n'};
  }});
 const disabled=createSshExecutor(options(false));assert.equal(disabled.publicCampaignEnabled,false);
 await assert.rejects(disabled(sha,PUBLIC_CAMPAIGN_RECIPE),/CI_INVALID_REQUEST/);assert.equal(calls.length,0);
 const enabled=createSshExecutor(options(true));assert.equal(enabled.publicCampaignEnabled,true);
 assert.equal(await enabled(sha,PUBLIC_CAMPAIGN_RECIPE),receipt(cases()));
 assert.equal(calls.length,3);
 assert.deepEqual(calls[2].args.slice(-3),['run',PUBLIC_CAMPAIGN_RECIPE,sha]);
 assert.ok(calls[2].args.includes('StrictHostKeyChecking=yes'));
 await assert.rejects(enabled(sha,'other'),/CI_INVALID_REQUEST/);assert.equal(calls.length,3);
});
test('guest dispatcher and fixed public runner are valid Bash; no native execution during UNIT',{skip:process.platform!=='linux'},()=>{
 for(const path of ['../scripts/ci/pob-ci-ssh.sh','../research/poe2/run-public-campaign-linux.sh']){
  const result=spawnSync('/bin/bash',['-n',fileURLToPath(new URL(path,import.meta.url))],{encoding:'utf8'});
  assert.equal(result.status,0);
 }
});
