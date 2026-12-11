// SPDX-License-Identifier: GPL-3.0-only
import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {deflateSync} from 'node:zlib';
import {decodeExperimentSource,decodeExperimentTrial,digest,experimentProfile,
 validExperimentArguments} from './build-experiment-contract.mjs';
import {createBuildExperimentService,parseExperimentReply} from './build-experiment-result.mjs';

const code = readFileSync(new URL('./fixtures/public/oracle25.pob.txt',import.meta.url),'utf8').trim();
const source = decodeExperimentSource(code,'code');
const request = {version:1,game:'poe2',profileId:experimentProfile.id,input:code,format:'code',
 action:{sourceGroup:2,weaponSet:1,skillId:'BonestormPlayer'},
 operations:[{type:'setGemLevel',group:2,skillId:'BonestormPlayer',level:8}],scenarios:[{leeching:false}],
 exportScenario:1};
const frame=value=>'POB2_EXPERIMENT_WIRE_V1\t'+JSON.stringify(value)+'\n';
const plausible=(c,level=7)=>({
 identity:source.expected,selection:{...request.action,nativeGroup:2,statSet:1,effectiveLevel:level,skillPart:1,
  gems:[{skillId:'BonestormPlayer',level,quality:20,corruptLevel:1}]},
 context:{skillSet:1,itemSet:1,configSet:1,leeching:false,configDigest:digest('config')},
 metrics:{AverageHit:120,AverageDamage:105,CombinedAvg:60,SpiritUnreserved:-10},nonfinite:['TotalEHP'],
 requirements:{dex:125,requiredDex:147},passives:{nodes:[{id:11,mode:1}],counts:[99,0,0,0,25,25],budget:{passiveLimit:123,weaponLimit:24}},supports:[],related:[{id:'DisabledSkill',disabled:true,costStatus:'MISSING'}],
 fidelity:digest(c),
});
const xml=source.xml.replace('level="7" nameSpec="Bonestorm"', 'level="8" nameSpec="Bonestorm"');
const rejected = /POE2_EXPERIMENT_REIMPORT_MISMATCH|POE2_EXPERIMENT_ACTION_MISMATCH/;
function fakeExecutor(change = ()=>{}) {
 const calls=[];
 const runIsolatedTrial=async bytes=>{
  const trial=decodeExperimentTrial(bytes);
  calls.push(trial);
  const nth=calls.length;
  const candidate=nth!==1;
  const observation=plausible(candidate?'candidate':'source',candidate?8:7);
  change(observation,nth);
  return frame({version:1,status:'OK',result:{scenarios:[observation],...(nth===2?{xml}:{})}});
 };
 return {calls,runIsolatedTrial};
}

test('only the bounded versioned PoE2 profile and static axes are accepted',()=>{
 assert.equal(validExperimentArguments(request),true);
 for (const bad of [
  {...request,game:'poe1'}, {...request,profileId:'mutable-tip'},
  {...request,operations:[{type:'lua',code:'return 42'}]},
  {...request,scenarios:[{customMods:'raw string'}]},
  {...request,exportScenario:2}, {...request,action:{...request.action,weaponSet:3}},
  {...request,scenarios:[{minionsInPresence:-1}]},
 ]) assert.equal(validExperimentArguments(bad),false);
 for (const scenario of [{},{leeching:false},{leeching:true},{minionsInPresence:0}])
  assert.equal(validExperimentArguments({...request,scenarios:[scenario]}),true);
});

test('separate native metrics, absent and invalid results, and fresh verification',async()=>{
 const {calls,runIsolatedTrial}=fakeExecutor();
 const report=await createBuildExperimentService({runIsolatedTrial})(request);
 assert.equal(calls.length,3);
 assert.deepEqual(calls.map(call=>call.operations.length),[0,1,0]);
 assert.deepEqual(calls.map(call=>call.scenarios),[[{leeching:false}],[{leeching:false}],[{}]]);
 assert.equal(report.sourceSha256,digest(source.xml));
 assert.equal(report.artifact.sha256,digest(xml));
 assert.equal(report.artifact.code,deflateSync(xml).toString('base64url'));
 const {metrics,conditions}=report.results[0].candidate;
 assert.equal(metrics.AverageHit.value,120);
 assert.equal(metrics.AverageDamage.value,105);
 assert.equal(metrics.CombinedAvg.value,60);
 assert.deepEqual(metrics.CombinedDPS,{status:'MISSING',value:null});
 assert.deepEqual(metrics.TotalEHP,{status:'INVALID',value:null});
 assert.equal(metrics.SpiritUnreserved.value,-10);
 assert.deepEqual(conditions.leeching,{source:'SCENARIO',status:'ASSUMED',value:false});
 assert.deepEqual(conditions.minionsInPresence,{source:'UNSET',status:'MISSING',value:null});
 assert.deepEqual(report.results[0].candidate.related[0],{id:'DisabledSkill',disabled:true,costStatus:'NOT_APPLICABLE',costs:null});
 assert.equal(report.limitations.legality,'REQUIREMENTS_AND_PASSIVE_BUDGET_ONLY');
});

test('static action checks identify a blocked allocation and retain unknown resource and timing state',async()=>{
 async function check(edit) {
  const {runIsolatedTrial}=fakeExecutor(edit);
  const report=await createBuildExperimentService({runIsolatedTrial})(request);
  return report.results[0].actionReadiness.candidate;
 }
 const blocked=await check(()=>{});
 assert.deepEqual(blocked.first,{status:'BLOCKED',reason:'REQUIREMENT_DEFICIT',attribute:'dex',amount:22});
 assert.deepEqual(blocked.upfront.ManaCost,{status:'MISSING',value:null});
 const budget=await check(o=>{o.requirements.requiredDex=100;});
 assert.deepEqual(budget.first,{status:'BLOCKED',reason:'PASSIVE_BUDGET_EXCEEDED',budget:'weaponSet1',excess:1});
 const missing=await check(o=>{o.requirements.requiredDex=100;o.passives.budget.weaponLimit=25;});
 assert.equal(missing.first.reason,'REQUIREMENT_MISSING');
 const clean=await check(o=>{
  Object.assign(o.requirements,{level:25,requiredLevel:1,str:100,requiredStr:1,
   int:100,requiredInt:1,dex:100,requiredDex:1});
  o.passives.budget.weaponLimit=25;
  Object.assign(o.metrics,{ManaCost:0,ManaPerSecondCost:43,LifeLeechRate:150});
 });
 assert.equal(clean.first.status,'UNKNOWN');
 assert.equal(clean.upfront.ManaCost.value,0);
 assert.equal(clean.perSecond.ManaPerSecondCost.value,43);
 assert.equal(clean.sustain,'UNKNOWN_EVENT_TIMING_AND_RECOVERY');
 assert.equal(clean.fallback,'NOT_EVALUATED');
});

test('fresh reimport catches corruption, allocation mode, condition, part and weapon set despite identical damage',async()=>{
 for (const edit of [
  value=>value.selection.gems[0].corruptLevel=0,
  value=>value.passives.nodes[0].mode=0,
  value=>value.context.configDigest=digest('altered setup'),
  value=>value.selection.skillPart=2,
  value=>value.selection.weaponSet=2,
  value=>value.fidelity=digest('unknown difference'),
 ]) {
  const {runIsolatedTrial}=fakeExecutor((o,i)=>{if(i===3)edit(o);});
  await assert.rejects(createBuildExperimentService({runIsolatedTrial})(request),rejected);
 }
});

test('same damage in incomparable scenario readbacks cannot produce a comparison',async()=>{
 const {runIsolatedTrial}=fakeExecutor((o,i)=>{if(i===2)o.context.configDigest=digest('different scenario');});
 await assert.rejects(createBuildExperimentService({runIsolatedTrial})(request),/INCOMPARABLE/);
});

test('an imported budget deficit may remain but candidate may not worsen it by reducing capacity',async()=>{
 const {runIsolatedTrial}=fakeExecutor((o,i)=>{if(i===2)o.passives.budget.weaponLimit=23;});
 await assert.rejects(createBuildExperimentService({runIsolatedTrial})(request),/POE2_EXPERIMENT_TREE_BUDGET/);
});
test('malformed and unbounded internal envelopes fail closed',()=>{
 for (const reply of ['different marker',frame({status:'OK'}),frame({version:42,status:'REJECTED'}),
  frame({version:1,status:'REJECTED',reason:'EXPERIMENT_DENIED',privatePayload:'secret'})])
  assert.throws(()=>parseExperimentReply(reply),/POE2_EXPERIMENT_REPLY/);
});
