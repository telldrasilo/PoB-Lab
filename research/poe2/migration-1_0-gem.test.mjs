// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {deflateSync,inflateSync} from 'node:zlib';
import {compareMigrationGemLevel,compareMigrationSupport,migrationGemMetrics} from './migration-1_0-gem.mjs';
import {createMigrationBuildLab} from './migration-1_0-build-lab.mjs';
import {rangerRequirements} from './build-experiment-contract.mjs';
import {DESIGN} from './build-lab-service.mjs';
import {MIGRATION_1_0_PROFILE} from './migration-1_0-profile.mjs';

const hash=s=>createHash('sha256').update(s).digest('hex');
const source='<PathOfBuilding2><Build targetVersion="0_1" level="25" className="Witch" characterLevelAutoMode="false" mainSocketGroup="1"/>'+
 '<Tree activeSpec="1"><Spec treeVersion="1_0" classInternalId="1" nodes="99"/></Tree>'+
 '<Config activeConfigSet="2"><ConfigSet id="2"><Input name="enemyLevel" number="25"/></ConfigSet></Config>'+
 '<Skills activeSkillSet="1"><SkillSet id="1"><Skill enabled="true" set1="true" set2="true" set3="true">'+
 '<Gem skillId="SparkPlayer" gemId="synthetic" variantId="test" level="1" enabled="true"/></Skill></SkillSet></Skills>'+
 '<Items activeItemSet="1" weaponSet="1"><ItemSet id="1" weaponSet="1"/></Items></PathOfBuilding2>';
const request={input:source,format:'xml',skillId:'SparkPlayer',level:2};
const marker='POB2_MIGRATION_GEM_TRIAL_V1\t';
const observed=(xml,level)=>({
 version:'0.25.0',tree:'1_0',target:'0_1',sourceSha256:hash(xml),structure:hash('same except level'),
 skillId:'SparkPlayer',gemLevel:level,className:'Witch',characterLevel:25,selectedSet:1,effectiveSet:1,
 spec:1,itemSet:1,skillSet:1,configSet:2,mainGroup:1,enemyLevel:25,skillPart:null,boss:'None',
 stats:Object.fromEntries(migrationGemMetrics.map(k=>[k,k==='Life'?'173':k==='TotalDPS'?String(level*20):null])),
});
function fixture(override) {
 let calls=0;
 return async bytes=>{
  const step=++calls;
  const {xml,level}=JSON.parse(bytes);
  const saved=level===undefined?xml:xml.replace('level="1" enabled=', 'level="'+level+'" enabled=');
  const row=observed(xml,Number(/level="(\d+)" enabled=/.exec(saved)[1]));
  if(level!==undefined) row.xml=saved;
  const reply=override?.(row,step)??{status:'OK',record:row};
  return marker+JSON.stringify(reply)+'\n';
 };
}
test('XML and code produce a matched component delta and a cold-checked code',async()=>{
 for(const input of [source,deflateSync(source).toString('base64url')]) {
  const result=await compareMigrationGemLevel({...request,input,format:input===source?'xml':'code'},fixture());
  assert.equal(result.status,'REIMPORT_VERIFIED');
  assert.equal(result.sourceSha256,hash(source));
  assert.equal(result.delta.TotalDPS,20);
  assert.equal(result.baseline.stats.Spirit,null);
  assert.ok(!Object.hasOwn(result.delta,'Spirit'));
  const xml=inflateSync(Buffer.from(result.artifact.code,'base64url')).toString('utf8');
  assert.equal(result.artifact.sha256,hash(xml));
  assert.equal(xml,source.replace('level="1" enabled=', 'level="2" enabled='));
 }
});
test('invalid operation preserves independently repeated original and withholds code',async()=>{
 const result=await compareMigrationGemLevel(request,fixture((row,step)=>{
  if(step===2) return {status:'REJECTED',reason:'MIGRATION_GEM_REQUIREMENTS'};
 }));
 assert.equal(result.status,'REFUSED'); assert.equal(result.reason,'MIGRATION_GEM_REQUIREMENTS');
 assert.equal(result.baseline.gemLevel,1); assert.equal(result.artifact,null);
});
test('support mutation verifies the selected gem, application and exact independently reimported state',async()=>{
 const supportId='SupportRapidCastingPlayer';
 const input=source.replace('</Skill>','<Gem skillId="'+supportId+'" level="1" enabled="false"/></Skill>');
 const args={input,format:'xml',skillId:request.skillId,supportId,enabled:true};
 function run(change) {
  let trial=0;
  return async bytes=>{
   const {xml,support}=JSON.parse(bytes);
   const edited=support.enabled!==undefined;
   const saved=edited?xml.replace('enabled="false"','enabled="true"'):xml;
   const enabled=!saved.includes('enabled="false"');
   const r=observed(xml,1);
   r.support={skillId:support.skillId,enabled,applied:enabled};
   if(edited)r.xml=saved;
   change?.(r,++trial);
   return marker+JSON.stringify({status:'OK',record:r});
  };
 }
 const result=await compareMigrationSupport(args,run());
 assert.equal(result.status,'REIMPORT_VERIFIED');
 assert.equal(result.baseline.support.applied,false);
 assert.equal(result.candidate.support.applied,true);
 assert.equal(result.artifact.sha256,hash(input.replace('enabled="false"','enabled="true"')));
 for(const [change,reason] of [
  [(r,n)=>{if(n===1)r.support.enabled=true;},/SUPPORT_READBACK/],
  [(r,n)=>{if(n===2)r.support.applied=false;},/SUPPORT_READBACK/],
  [(r,n)=>{if(n===2)r.gemLevel=2;},/SUPPORT_READBACK/],
  [(r,n)=>{if(n===4)r.support.skillId='Other';},/SUPPORT_READBACK/],
 ])await assert.rejects(compareMigrationSupport(args,run(change)),reason);
});
test('Contagion compares native debuff DPS separately from hits and requires its full metric projection',async()=>{
 const dot={...request,input:source.replaceAll('SparkPlayer','ContagionPlayer'),skillId:'ContagionPlayer'};
 const repeat=()=>fixture(row=>{
  row.skillId=dot.skillId;
  Object.assign(row.stats,{TotalDPS:'0',AverageDamage:'0',ChaosDot:String(row.gemLevel*3),
   TotalDot:String(row.gemLevel*3),TotalDotInstance:String(row.gemLevel*3),Duration:'5'});
  return {status:'OK',record:row};
 });
 const result=await compareMigrationGemLevel(dot,repeat());
 assert.equal(result.delta.TotalDPS,0);
 assert.equal(result.delta.ChaosDot,3);
 assert.equal(result.delta.Duration,0);
 const missing=repeat();
 await assert.rejects(compareMigrationGemLevel(dot,async bytes=>{
  const envelope=JSON.parse((await missing(bytes)).slice(marker.length));
  delete envelope.record.stats.ChaosDot;
  return marker+JSON.stringify(envelope)+'\n';
 }),/MIGRATION_METRICS/);
});
test('refuse mixed versions, missing selection, duplicate config, and ambiguous gems before dispatch',async()=>{
 const inputs=[source.replace('treeVersion="1_0"','treeVersion="0_5"'),
  source.replace('activeConfigSet="2"','activeConfigSet="1"'),
  source.replace('</Config>','<ConfigSet id="2"/></Config>'),
  source.replace('skillId="SparkPlayer"','skillId="Other"'),
  source.replace('</Skill>',source.match(/<Gem [^>]*\/>/)[0]+'</Skill>')];
 for(const input of inputs) await assert.rejects(compareMigrationGemLevel({...request,input},()=>assert.fail('unexpected dispatch')),
  /INVALID_POB2_IMPORT|POB2_MIGRATION_(CONFIG_SET|SELECTION|GEM_IDENTITY)/);
});
test('reject native fallback, context/structure loss, wrong edited level, unstable baseline or unequal reimport',async()=>{
 const cases=[
  [1,r=>{r.effectiveSet=2;},/IDENTITY/], [1,r=>{r.configSet=1;},/IDENTITY/],
  [1,r=>{r.gemLevel=2;},/IDENTITY/], [2,r=>{r.gemLevel=1;},/INCOMPARABLE/],
  [2,r=>{r.structure=hash('lost equipment');},/INCOMPARABLE/],
  [2,r=>{r.boss='Pinnacle';},/INCOMPARABLE/], [3,r=>{r.stats.Life='200';},/BASELINE_REPEAT/],
  [4,r=>{r.stats.TotalDPS='99';},/REIMPORT/], [4,r=>{r.sourceSha256=hash('other');},/IDENTITY/],
  [1,r=>{r.stats.TotalDPS='NaN';},/METRICS/],
 ];
 for(const [when,mutate,error] of cases) {
  await assert.rejects(compareMigrationGemLevel(request,fixture((r,step)=>{if(step===when)mutate(r);})),error);
 }
});
import {createMigrationImportAdapter} from './migration-1_0-gem.mjs';
import {createHandler} from '../../src/server.mjs';
import {importThroughHandler} from './check-import-candidate.mjs';
function importTrial(change) {
 let count=0;
 return async wire=>{
  const args=JSON.parse(wire);
  const record=observed(args.xml,1);
  if(args.export)record.xml=args.xml;
  change?.(record,++count);
  return marker+JSON.stringify({status:'OK',record});
 };
}
test('existing explicit-game import handler uses the selected active gem, independent repeat and exact cold reimport',async()=>{
 const adapter=createMigrationImportAdapter({runFresh:importTrial(),historicalImport:()=>assert.fail('wrong profile')});
 const handler=createHandler({token:'synthetic-native-gateway-qualification',importsEnabled:true,poe2Import:adapter,
  lab:{importBuild(){assert.fail('wrong game');}}});
 const result=await importThroughHandler(handler,{game:'poe2',format:'code',input:deflateSync(source).toString('base64url')});
 assert.equal(result.independentReimport,'VERIFIED');assert.equal(result.context.skillId,'SparkPlayer');
 assert.equal(result.stats.Life,'173');assert.equal(result.stats.ManaCost,null);
 assert.deepEqual(result.tree.nodeIds,[99]);assert.equal(result.skills[0].gems[0].level,1);
 assert.equal(result.sourceSha256,hash(source));assert.equal(result.exportSha256,hash(source));
 assert.equal(result.pins.pob,'9a094f80853e72e5ca4a71530363dd5ea478dcb0');
});
test('version routing preserves historical bytes, rejects mixed profiles and catches lost native data',async()=>{
 const historical=source.replace('treeVersion="1_0"','treeVersion="0_5"');
 let calls=0;
 const adapter=createMigrationImportAdapter({runFresh:()=>assert.fail('unexpected 1.0 dispatch'),historicalImport:(input,fmt)=>{
  calls++;assert.equal(input,historical);assert.equal(fmt,'xml');return 'old';
 }});
 assert.equal(await adapter(historical,'xml'),'old');
 await assert.rejects(adapter(source.replace('</Tree>','<Spec treeVersion="0_5" classInternalId="1" nodes="99"/></Tree>'),'xml'),/MIXED_PROFILE/);
 assert.equal(calls,1);
 for(const [phase,code] of [[2,/BASELINE_REPEAT/],[3,/REIMPORT/]]) {
  const importer=createMigrationImportAdapter({runFresh:importTrial((r,n)=>{if(n===phase)r.structure=hash('lost');}),historicalImport:()=>assert.fail()});
  await assert.rejects(importer(source,'xml'),code);
 }
});
test('uncertain 1.0 child exit quarantines its binding while historical imports stay available',async()=>{
 let calls=0;
 const adapter=createMigrationImportAdapter({runFresh:()=>{calls++;throw Error('INSPECT_CLOSE_UNCONFIRMED');},historicalImport:()=>'old'});
 await assert.rejects(adapter(source,'xml'),/INSPECT_CLOSE_UNCONFIRMED/);
 await assert.rejects(adapter(source,'xml'),/QUARANTINED/);
 assert.equal(await adapter(source.replace('treeVersion="1_0"','treeVersion="0_5"'),'xml'),'old');
 assert.equal(calls,1);
});

test('design and import share admission and quarantine on the same executor',async()=>{
 let release,calls=0;
 const runFresh=()=>{calls++;return new Promise((resolve,reject)=>{release=reject;});};
 const design=createMigrationBuildLab(runFresh);
 const importer=createMigrationImportAdapter({runFresh,historicalImport:()=>'historical'});
 const args={profileId:MIGRATION_1_0_PROFILE.id,briefId:'ranger-lightning-arrow-campaign',available:rangerRequirements};
 const pending=design(DESIGN,args);
 await assert.rejects(importer(source,'xml'),/MIGRATION_BUSY/);
 release(Error('INSPECT_CLOSE_UNCONFIRMED'));
 await assert.rejects(pending,/CLOSE_UNCONFIRMED/);
 await assert.rejects(importer(source,'xml'),/MIGRATION_QUARANTINED/);
 assert.equal(await importer(source.replace('treeVersion="1_0"','treeVersion="0_5"'),'xml'),'historical');
 assert.equal(calls,1);
});

test('Raised Zombie metrics belong to one matching native actor and effective minion skill',async()=>{
 const xml=source.replaceAll('SparkPlayer','RaiseZombiePlayer');
 const req={...request,input:xml,skillId:'RaiseZombiePlayer'};
 function run(change) {
  let n=0;
  return async bytes=>{
   const wire=JSON.parse(bytes),edited=wire.level!==undefined;
   const gemLevel=edited?wire.level:Number(/level="(\d+)" enabled=/.exec(wire.xml)[1]);
   const r=observed(wire.xml,gemLevel);
   r.skillId='RaiseZombiePlayer';
   r.companion={type:'RaisedZombie',skillId:'MinionMeleeStep',life:String(200*gemLevel),dps:String(10*gemLevel)};
   if(edited)r.xml=wire.xml.replace('level="1" enabled=', 'level="2" enabled=');
   change?.(r,++n);
   return marker+JSON.stringify({status:'OK',record:r})+'\n';
  };
 }
 const measured=await compareMigrationGemLevel(req,run());
 assert.equal(measured.delta.MinionLife,200);
 assert.equal(measured.delta.MinionTotalDPS,10);
 for(const [change,reason] of [
  [(r,n)=>{if(n===1)delete r.companion;},/REPLY/],
  [(r,n)=>{if(n===1)r.companion.type='Skeleton';},/MINION_READBACK/],
  [(r,n)=>{if(n===2)r.companion.skillId='OtherAttack';},/INCOMPARABLE/],
  [(r,n)=>{if(n===4)r.companion.life='201';},/REIMPORT/],
 ])await assert.rejects(compareMigrationGemLevel(req,run(change)),reason);
});
