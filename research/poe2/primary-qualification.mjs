// SPDX-License-Identifier: GPL-3.0-only
// Execute the accepted operation families on one pin without archive bindings.
import assert from 'node:assert/strict';
import {deflateSync,inflateSync} from 'node:zlib';
import {createHandler} from '../../src/server.mjs';
import {callThroughHandler} from './check-import-candidate.mjs';
import {createPrimaryLab} from './primary-lab.mjs';
import {PRIMARY} from './primary-profile.mjs';
import {decodeMigrationTrial,checkMigrationReply} from './migration-1_0-wire.mjs';
import {DESIGN} from './build-lab-service.mjs';
import {fixedCampaignPlan} from './build-lab-plan.mjs';
import {EXPERIMENT,rangerRequirements} from './build-experiment-contract.mjs';

export async function qualifyPrimary(fresh,code,root){
 assert.match(await fresh('migration-1_0-defaults-test.lua'),/POB2_MIGRATION_DEFAULTS_UNIT_PASS/);
 const lab=createPrimaryLab(async bytes=>{
  const request=decodeMigrationTrial(bytes);
  assert.equal(request.profileId,PRIMARY.id);
  const response=await fresh('migration-1_0-gem-worker.lua',bytes);
  checkMigrationReply(response,request);
  if(request.plan?.operations.length)assert.throws(()=>checkMigrationReply(response,{...request,plan:{...request.plan,operations:[]}}));
  return response;
 });
 const handler=createHandler({token:'synthetic-native-gateway-qualification',importsEnabled:true,
  experimentsEnabled:true,poe2Primary:lab,draftPublishRoots:{poe2:root}});
 const rpc=(name,args)=>callThroughHandler(handler,name,args);
 const ranger=await rpc(DESIGN,{briefId:'ranger-lightning-arrow-campaign',available:rangerRequirements});
 assert.equal(ranger.pins.pob,PRIMARY.pins.pob);
 assert.ok(ranger.delta.TotalDPS>0);
 const plan=fixedCampaignPlan(PRIMARY.id);
 const witch=await rpc(DESIGN,{briefId:plan.briefId,available:Object.keys(plan.components)});
 assert.equal(witch.candidates.length,3);
 assert.equal(witch.profile.engineSha,PRIMARY.pins.pob);
 const fixture=JSON.parse((await fresh('primary-fixture.lua')).trimEnd().split('PRIMARY_FIXTURE\t').at(-1));
 const {starts,xml}=fixture;
 const alternate=await lab.inspect(fixture.linked,'xml',53);
 assert.equal(alternate.context.characterLevel,53);
 assert.equal(alternate.context.mainGroup,2);
 assert.equal(alternate.context.itemSet,2);
 const summoner=JSON.parse((await fresh('migration-1_0-minion-fixture.lua')).trimEnd().split('POB2_MIGRATION_SUMMONER_FIXTURES_V1\t').at(-1));
 const zombie=await rpc(EXPERIMENT,{version:1,game:'poe2',input:summoner.minion,format:'xml',
  action:{skillId:'RaiseZombiePlayer',sourceGroup:1,weaponSet:1},
  operations:[{type:'setGemLevel',group:1,skillId:'RaiseZombiePlayer',level:11}],scenarios:[{}],exportScenario:1});
 assert.ok(zombie.results[0].delta.MinionLife>0&&zombie.results[0].delta.MinionTotalDPS>0);
 const named=xml.replace(/<Gem [^>]*skillId="ArcPlayer"[^>]*>/,tag=>tag.replace(/ (?:skillId|gemId|variantId)="[^"]*"/g,''));
 assert.notEqual(named,xml);
 assert.equal((await lab.inspect(named,'xml')).context.skillId,'ArcPlayer');
 const publish=input=>rpc('pob_publish_draft',{game:'poe2',title:'Synthetic Arc',input,format:'code'});
 const source=await publish(deflateSync(xml).toString('base64url'));
 const inspect=build_name=>rpc('pob_inspect_build',{game:'poe2',build_name});
 const before=await inspect(source.filename);
 assert.equal(before.context.mainGroup,2);
 assert.equal(before.pins.pob,PRIMARY.pins.pob);
 const args={version:1,game:'poe2',build_name:source.filename,source_file_sha256:source.sha256,
  action:{sourceGroup:2,weaponSet:1,skillId:'ArcPlayer'},exportScenario:1,
  operations:[{type:'removePassive',nodeId:44871},{type:'replaceAscendancy',nodeId:starts[0],replacementId:starts[1]},
   {type:'setItemResistance',slot:'Boots',element:'lightning',from:11,to:12},
   {type:'toggleSupport',group:2,skillId:'SupportRapidCastingPlayer',enabled:false}],
  scenarios:[{},{leeching:true,minionsInPresence:1,enemyPenetration:{element:'fire',value:4},
   resistancePenalty:{element:'cold',value:5},maximumResistancePenalty:{element:'fire',value:2}}]};
 const report=await rpc(EXPERIMENT,args);
 assert.equal(report.profile.id,PRIMARY.id);
 assert.equal(report.results.length,2);
 assert.equal(report.source_file_unchanged,true);
 assert.equal(report.source_file_sha256,source.sha256);
 assert.equal(report.results[0].delta.LightningResist,1);
 assert.ok(report.results[0].delta.Speed<0);
 assert.equal(report.artifact.status,'REIMPORT_VERIFIED_EXPERIMENT_SCOPE');
 const candidate=await publish(report.artifact.code);
 assert.notEqual(source.filename,candidate.filename);
 assert.equal(candidate.sha256,report.artifact.sha256);
 const after=await inspect(candidate.filename);
 assert.equal(after.pins.pob,PRIMARY.pins.pob);
 assert.equal(Number(after.stats.LightningResist)-Number(before.stats.LightningResist),1);
 assert.equal((await publish(report.artifact.code)).status,'ALREADY_PRESENT');
 const selected=await rpc(EXPERIMENT,{version:1,game:'poe2',format:'code',input:code,stageLevel:90,
  action:{skillId:'CyclonePlayer',sourceGroup:1,weaponSet:1,statSet:1},
  operations:[{type:'toggleSupport',group:1,skillId:'SupportRapidAttacksPlayer',enabled:false}],scenarios:[{}],exportScenario:1});
 assert.equal(selected.loadout.level,90);
 assert.ok(selected.results[0].delta.Speed<0);
 assert.equal(selected.pins.pob,PRIMARY.pins.pob);
 const drill=await rpc(EXPERIMENT,{version:1,game:'poe2',format:'code',input:code,stageLevel:65,
  action:{skillId:'PerforatePlayer',sourceGroup:1,weaponSet:1,statSet:2},operations:[],scenarios:[{}],exportScenario:1});
 assert.equal(drill.results[0].candidate.selection.statSet,2);
 const all=await rpc(EXPERIMENT,{version:1,game:'poe2',format:'code',input:code,
  action:{skillId:'ChargedSlashPlayer',sourceGroup:1,weaponSet:1,statSet:1},
  operations:[],scenarios:[{}],exportScenario:1});
 assert.equal(inflateSync(Buffer.from(all.artifact.code,'base64url')).toString().match(/<Spec /g).length,9);
 console.log('POB2_PRIMARY_CONTINUITY_PASS',PRIMARY.pins.pob,report.results[0].delta.LightningResist,ranger.delta.TotalDPS,{multipartGems:fixture.parts,minionDpsDelta:zombie.results[0].delta.MinionTotalDPS});
}
