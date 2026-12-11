// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inflateSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createCiService,parseJobReceipt} from '../src/local-ci-queue.mjs';
import {createSshExecutor} from '../src/local-ci-ssh.mjs';
import {CiNotDispatched} from '../src/local-ci.mjs';
import {PUBLIC_CAMPAIGN_RECIPE} from '../src/public-ci-receipt.mjs';
import {GEMLING,PUBLIC_ENDGAME_RECIPE,createPublicEndgameEnvelope,parsePublicEndgameCiReceipt} from '../src/public-endgame-ci-receipt.mjs';
const sha='a'.repeat(40),field=value=>({status:'OBSERVED',value}),missing={status:'MISSING',value:null};
function sample(){
 return {fixture:'gemling100',sourceSha256:GEMLING.xmlSha256,result:'VERIFIED_PUBLIC_ENDGAME_REPEAT_PARTIAL',
  version:'0.23.1',tree:'0_5',className:'Mercenary',level:100,primaryAscendancy:'Mercenary3',skill:'Twister',
  context:{configSet:field(1),weaponSet:field(2),skillPart:missing,enemyLevel:field(82),boss:field('Pinnacle'),
   effective:field(true),buffs:field(true),combat:field(true)},
  stats:{Life:field(100),EnergyShield:field(0),Mana:field(100),Spirit:field(30),TotalDPS:missing,AverageDamage:field(5),
   TotalEHP:field(100),PhysicalMaximumHitTaken:field(100),FireMaximumHitTaken:field(100),
   ColdMaximumHitTaken:field(100),LightningMaximumHitTaken:field(100),ChaosMaximumHitTaken:missing},
  treeJewels:[[32763,3,'Time-Lost Emerald','RARE','TIME_LOST_EMERALD_VERY_LARGE',[7847,13407,38342,38537,39369,47514,51707],[7,2,10,8]],
   [60735,1,'Diamond','UNIQUE','HEART_OF_THE_WELL'],[61834,2,'Emerald','RARE']],
  declaredScenario:{flags:{DisableEHPGainOnBlock:true,conditionBeenHitRecently:true,conditionCritRecently:true,
   conditionEnemyBleeding:true,conditionEnemyBlinded:true,conditionEnemyChilled:true,conditionEnemyIgnited:true,
   conditionMoving:true,useEnduranceCharges:true,useFrenzyCharges:true,usePowerCharges:true},explicitInputs:21,questChoices:8,
   activeConsumableSlots:['Charm 1','Charm 2','Charm 3','Flask 1','Flask 2'],enemyLevelInput:null,enemyLevelPlaceholder:82,
   twisterBaseLevel:20,twisterCorruptLevel:1,effectiveParity:'NOT_ESTABLISHED'},
  effectiveEquipmentParity:'NOT_ESTABLISHED',effectiveGemSupportParity:'NOT_ESTABLISHED',
  windows:'NOT_RUN',gui:'NOT_RUN',live:'NOT_RUN',independentReimport:'NOT_RUN',game1_0:'UNVERIFIED'};
}
const tail=(rc=0,rev=sha)=>'POB_CI_RESULT\t'+rev+'\tendgame-complete\t'+rc;
const receipt=(row=sample(),rc=0)=>JSON.stringify(createPublicEndgameEnvelope(sha,row))+'\n'+tail(rc);
const failure=reason=>({fixture:'gemling100',result:'FAIL',reason,component:'TREE',phase:'ENGINE_PHASE_EVIDENCE',diagnostic:'R2_ITEM_SLOT'});
test('fixed endgame host checks exact original fixture independently of receipt',()=>{
 const bytes=readFileSync(new URL('../research/poe2/fixtures/public/gemling100.pob.txt',import.meta.url));
 assert.equal(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),GEMLING.blob);
 const code=bytes.toString('utf8').trim();
 assert.equal(createHash('sha256').update(code).digest('hex'),GEMLING.codeSha256);
 const xml=inflateSync(Buffer.from(code,'base64url'),{maxOutputLength:5*1024*1024});
 assert.equal(xml.length,GEMLING.xmlBytes);assert.equal(createHash('sha256').update(xml).digest('hex'),GEMLING.xmlSha256);
});
test('separate endgame evidence, zero vs missing, no cross-recipe PASS',()=>{
 const s=receipt(),v=parseJobReceipt(PUBLIC_ENDGAME_RECIPE,sha,s);
 assert.equal(v.state,'PASS');assert.equal(v.publicEndgame.stats.EnergyShield.value,0);
 assert.deepEqual(v.publicEndgame.stats.TotalDPS,missing);assert.equal(v.publicEndgame.stats.AverageDamage.value,5);
 assert.equal(v.coverage,'FIXED_PUBLIC_ENDGAME_REPEAT_PARTIAL');assert.equal(v.gui,'NOT_RUN');assert.equal(v.game1_0,'UNVERIFIED');
 for(const recipe of ['linux-offline','linux-poe2-engine','windows-targeted',PUBLIC_CAMPAIGN_RECIPE])
  assert.throws(()=>parseJobReceipt(recipe,sha,s),/CI_EVIDENCE_INVALID/);
 for(const text of ['POB_CI_RESULT\t'+sha+'\tunit-complete\t0','POB_CI_RESULT\t'+sha+'\tcomplete\t0',
  '{"result":"POB2_PUBLIC_CAMPAIGN_RECEIPT_V1"}\n'+tail()])
  assert.throws(()=>parseJobReceipt(PUBLIC_ENDGAME_RECIPE,sha,text),/CI_EVIDENCE_INVALID/);
 assert.equal(parseJobReceipt(PUBLIC_ENDGAME_RECIPE,sha,'POB_CI_RESULT\t'+sha+'\tevidence\t1').state,'UNVERIFIED');
});
test('wrong fixed IDs, pins, context, missing/invalid metrics, false parity and extra fields refuse',()=>{
 for(const edit of [e=>e.revision='b'.repeat(40),e=>e.pob='b'.repeat(40),e=>e.extra=1,
  e=>e.case.fixture='other',e=>e.case.sourceSha256='b'.repeat(64),e=>e.case.primaryAscendancy='NONE',
  e=>e.case.context.weaponSet=field(1),e=>e.case.context.configSet=field(2),e=>e.case.context.effective=field(false),
  e=>e.case.treeJewels.pop(),e=>e.case.treeJewels[0][5].pop(),
  e=>e.case.treeJewels[0][5]=[13407,38537,39369],e=>e.case.treeJewels[0][6][0]=8,
  e=>e.case.declaredScenario.activeConsumableSlots.pop(),e=>e.case.declaredScenario.flags.useFrenzyCharges=false,
  e=>e.case.declaredScenario.twisterCorruptLevel=0,e=>e.case.effectiveGemSupportParity='VERIFIED',
  e=>e.case.declaredScenario.effectiveParity='VERIFIED',e=>e.case.game1_0='VERIFIED',
  e=>e.case.stats.Life=field(0),e=>e.case.stats.AverageDamage=field(0),e=>e.case.stats.TotalEHP=field(Infinity),
  e=>e.case.stats.TotalDPS={status:'MISSING',value:0},e=>e.case.rawXml='not allowed']){
  const e=createPublicEndgameEnvelope(sha,sample());edit(e);
  assert.throws(()=>parsePublicEndgameCiReceipt(sha,JSON.stringify(e)+'\n'+tail()),/CI_EVIDENCE_INVALID/);
 }
 for(const text of [receipt()+'\nextra',receipt().replace('endgame-complete','public-complete'),
  receipt().replace(/\t0$/,'\t1'),receipt().replace('"result":','"result":"duplicate","result":'),
  'a'.repeat(16385)])
  assert.throws(()=>parsePublicEndgameCiReceipt(sha,text),/CI_EVIDENCE_INVALID/);
});
test('fixed refusal and uncertainty remain distinct; no private failure detail',()=>{
 for(const [reason,state] of [['POB2_IMPORT_STRUCTURE_MISMATCH','FAIL'],['INSPECT_TIMEOUT','UNVERIFIED'],['INSPECT_CLOSE_UNCONFIRMED','UNVERIFIED']]){
  const row=failure(reason),v=parsePublicEndgameCiReceipt(sha,receipt(row,1));
  assert.equal(v.state,state);assert.equal(v.publicEndgame.reason,reason);
  assert.throws(()=>parsePublicEndgameCiReceipt(sha,receipt(row,0)),/CI_EVIDENCE_INVALID/);
 }
 assert.throws(()=>receipt(failure('/private/path'),1),/CI_EVIDENCE_INVALID/);
 assert.throws(()=>receipt({...failure('INSPECT_ENGINE_FAILED'),diagnostic:'raw error'},1),/CI_EVIDENCE_INVALID/);
});
test('endgame opt-in reuses queue, no additional request inputs, uncertain result blocks restart',async()=>{
 const db=new DatabaseSync(':memory:');
 try{
  let calls=0;
  const request={recipe:PUBLIC_ENDGAME_RECIPE,revision:sha};
  const disabled=createCiService({db,adapters:{'linux-offline':async()=>{throw Error('unexpected');}}});
  assert.equal(disabled.submit(request).reason,'RECIPE_NOT_ENROLLED');
  const adapters={[PUBLIC_ENDGAME_RECIPE]:async rev=>{calls++;return rev===sha?receipt():JSON.stringify(createPublicEndgameEnvelope(rev,failure('INSPECT_TIMEOUT')))+'\n'+tail(1,rev);}};
  const enabled=createCiService({db,adapters});
  for(const extra of [{fixture:'gemling100'},{input:'forbidden'},{url:'forbidden'},{command:'forbidden'},{path:'forbidden'}])
   assert.equal(enabled.submit({...request,...extra}).reason,'REQUEST_SCHEMA');
  assert.deepEqual(enabled.status().recipes,[PUBLIC_ENDGAME_RECIPE]);
  assert.equal(enabled.status().scope,'LOCAL_FIXED_CI_ONLY');
  const job=enabled.submit(request).job;await enabled.idle();
  assert.equal(enabled.result(job.job_id).scope,'LOCAL_FIXED_PUBLIC_ENDGAME_ONLY');
  assert.equal(enabled.result(job.job_id).job.state,'PASS');
  assert.equal(enabled.submit(request).status,'EXISTS');assert.equal(calls,1);
  const later=enabled.submit({...request,revision:'b'.repeat(40)}).job;await enabled.idle();
  const restarted=createCiService({db,adapters});
  assert.equal(restarted.result(later.job_id).job.state,'UNVERIFIED');
  assert.equal(restarted.submit({...request,revision:'c'.repeat(40)}).reason,'BUSY_OR_RECOVERY');assert.equal(calls,2);
 }finally{db.close();}
});
test('endgame flag must be boolean true; exact capability probe before dispatch; old probes unchanged',async()=>{
 const calls=[];
 const make=(value,oldGuest=false)=>createSshExecutor({platform:'win32',env:{SystemRoot:'C:/Windows',USERPROFILE:'C:/Users/test'},
  read:()=>JSON.stringify({vmId:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',mac:'00155D000001',hostKeyAlias:'pob-ci',publicCampaignEnabled:true,publicEndgameEnabled:value}),
  exists:()=>true,run:async(file,args,opts)=>{
   calls.push({file,args,opts});
   const verb=args.at(-1);
   return {stdout:verb==='probe-endgame'?(oldGuest?'POB_CI_PROBE_OK pobrunner':'POB_CI_PROBE_ENDGAME_OK pobrunner'):
    verb==='probe'?'POB_CI_PROBE_OK pobrunner':args.includes('run')?receipt():'172.20.1.5'};
  }});
 for(const flag of [undefined,false,'true',1]){
  const disabled=make(flag);assert.equal(disabled.publicEndgameEnabled,false);
  await assert.rejects(disabled(sha,PUBLIC_ENDGAME_RECIPE),/CI_INVALID_REQUEST/);
 }
 assert.equal(calls.length,0);
 await assert.rejects(make(true,true)(sha,PUBLIC_ENDGAME_RECIPE),e=>e instanceof CiNotDispatched&&e.message==='CI_PROBE_UNVERIFIED');
 assert.equal(calls.length,2);
 const enabled=make(true);assert.equal(enabled.publicEndgameEnabled,true);
 assert.equal(await enabled(sha,PUBLIC_ENDGAME_RECIPE),receipt());
 assert.equal(calls.length,5);assert.equal(calls[3].args.at(-1),'probe-endgame');
 assert.deepEqual(calls[4].args.slice(-3),['run',PUBLIC_ENDGAME_RECIPE,sha]);
 assert.ok(calls[4].args.includes('StrictHostKeyChecking=yes'));assert.ok(calls[4].args.includes('IdentityAgent=none'));
 await enabled(sha,PUBLIC_CAMPAIGN_RECIPE);assert.equal(calls[6].args.at(-1),'probe');
});
test('new fixed guest dispatcher and endgame runner pass syntax only',{skip:process.platform!=='linux'},()=>{
 for(const path of ['../scripts/ci/pob-ci-ssh.sh','../research/poe2/run-public-endgame-linux.sh']){
  const result=spawnSync('/bin/bash',['-n',fileURLToPath(new URL(path,import.meta.url))],{encoding:'utf8'});
  assert.ifError(result.error);assert.equal(result.status,0,result.stderr);
 }
});
