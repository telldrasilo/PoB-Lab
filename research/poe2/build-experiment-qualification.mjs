// SPDX-License-Identifier: GPL-3.0-only
// Reproduce the published static matrices on a locally prepared pinned engine.
// Pass a trusted trial function from the qualification environment. No fixture
// identifiers enter the product evaluator.
import {strict as assert} from 'node:assert';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createBuildExperimentService,parseExperimentReply} from './build-experiment-result.mjs';
import {decodeExperimentSource,decodeExperimentTrial,experimentCode,experimentProfile} from './build-experiment-contract.mjs';

export const corpusRevision='bc41b402e73e96628c1d13c7618cb6733fe16f0e';
const corpus='research/build-encyclopedia';
const captures=corpus+'/collections/2026-12-11-league-closeout/captures';
const cases=[
 {id:'angormus-threats',path:'defence/06-hcssf-smith-angormus/hour-6.pob.txt',sourceGroup:4,
  skillId:'ShieldWallPlayer',weaponSet:1,nodes:93,values:['ColdResistTotal','ColdResist','ColdMaximumHitTaken',
    'FireMaximumHitTaken','LightningMaximumHitTaken','Armour','Life','Evasion']},
 {id:'sheriff-life-cost',path:'damage/runes_ssf_titan_sheriff__latest.pob.txt',sourceGroup:12,
  skillId:'LeapSlamPlayer',weaponSet:1,nativeGroup:11,rawGroupCount:13,groupCount:12,nodes:157,
  values:['LifeCost','ManaCost','Mana','Life','CombinedDPS','Speed']},
 {id:'atlas-rend-leech',path:'damage/ssf_witchhunter_atlas__latest.pob.txt',sourceGroup:3,
  skillId:'WyvernRendPlayer',weaponSet:2,nativeGroup:2,rawGroupCount:19,groupCount:16,nodes:140,
  values:['LifeLeechRate','LifeLeechDuration','ReqDex','ReqInt','Dex','ManaCost']},
 {id:'atlas-oil-leech-state',path:'damage/ssf_witchhunter_atlas__latest.pob.txt',sourceGroup:7,
  skillId:'OilBarragePlayer',weaponSet:2,nativeGroup:6,rawGroupCount:19,groupCount:16,nodes:140,
  values:['Speed','LifeLeechRate','ManaCost','ManaPerSecondCost','ReqDex','ReqInt','Dex']},
 {id:'benk-minion-pact',path:'damage/runes_ssf_infernalist_benk__latest.pob.txt',sourceGroup:5,
  skillId:'LightningWarpPlayer',weaponSet:1,nodes:150,
  values:['AverageHit','AverageDamage','ManaCost','WolfLimit','CombinedDPS','Speed']},
];
const baseCase=(sourceGroup,skillId,weaponSet,input)=>({
 version:1,game:'poe2',profileId:experimentProfile.id,
 input,format:'code',action:{sourceGroup,skillId,weaponSet},
});
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const toggle=(group,skillId,enabled)=>({type:'toggleSupport',group,skillId,enabled});
const cold=value=>({element:'cold',value});
function plan(id,c) {
 switch (id) {
  case 'angormus-threats': return {
   operations:c.kitavan?[]:[{type:'replaceAscendancy',nodeId:60913,replacementId:61039}],
   scenario:{...(c.coldResistanceLoss?{resistancePenalty:cold(c.coldResistanceLoss)}:{}),
    ...(c.coldPenetrationOverride===null?{}:{enemyPenetration:cold(c.coldPenetrationOverride)})}};
  case 'sheriff-life-cost': return {
   operations:[...(c.bloodMagic?[]:[{type:'removePassive',nodeId:51749}]),
    toggle(12,'SupportAtaluiBloodlettingPlayer',c.atalui)],scenario:{}};
  case 'atlas-rend-leech': return {
   operations:[toggle(3,'SupportLifeLeechPlayerThree',c.lifeLeechSupport)],scenario:{}};
  case 'atlas-oil-leech-state': return {operations:[],scenario:{leeching:c.leechingCondition}};
  case 'benk-minion-pact': return {
   operations:[toggle(5,'SupportMinionPactPlayer',c.minionPact)],
   scenario:c.explicitPresenceOne?{minionsInPresence:1}:{}};
  default: throw Error('UNKNOWN_MATRIX');
 }
}
function close(actual,expected,name) {
 assert.ok(typeof actual==='number' && typeof expected==='number' &&
  Math.abs(actual-expected)<=1e-9*Math.max(1,Math.abs(expected)),
  name+' expected '+expected+' got '+actual);
}
function matchesHistorical(def,candidate,historical,controls) {
 const {selection,metrics,passives,requirements,context}=candidate;
 assert.equal(selection.skillId,historical.skillId);
 assert.equal(selection.nativeGroup,def.nativeGroup??def.sourceGroup);
 for(const key of ['groupCount','rawGroupCount']) if(def[key]) assert.equal(selection[key],def[key]);
 assert.equal(selection.effectiveLevel,historical.context.effectiveGemLevel);
 assert.equal(selection.statSet,historical.context.statSet);
 assert.equal(selection.skillPart??null,historical.context.skillPart??null);
 const fixture=historical.nodes.map(({id,allocMode})=>({id,mode:allocMode}));
 assert.deepEqual(passives.nodes,fixture);
 for(const metric of def.values) {
  const expected=historical.values[metric];
  if(typeof expected==='number') close(metrics[metric].value,expected,def.id+' '+metric);
  else {
   assert.notEqual(metrics[metric].status,'OBSERVED',def.id+' should preserve missing '+metric);
  }
 }
 if(def.id==='sheriff-life-cost'){
  const gem=selection.gems.find(row=>row.id==='LeapSlamPlayer');
  assert.deepEqual([gem.level,gem.quality,gem.corruptLevel,selection.effectiveLevel],[20,20,1,31]);
  assert.ok(passives.nodes.some(n=>n.id===39083));
  const support=candidate.supports.find(row=>row.id==='SupportAtaluiBloodlettingPlayer');
  assert.equal(support?.physicalGainAs??0,controls.atalui?40:0);
 }
 if(def.id.startsWith('atlas-')) {
  assert.deepEqual(requirements.deficits.dex,{status:'DEFICIT',amount:22});
  assert.equal(context.computedLeeching,historical.diagnostics.leeching);
 }
 if(def.id==='benk-minion-pact') {
  assert.equal(context.presenceCount,historical.diagnostics.minionPresenceCount);
  assert.equal(candidate.related.find(r=>r.minion?.life===1759)?.minion.life,1759);
 }
}

export async function qualifyBuildExperiments({runIsolatedTrial,runHistoricalReference,project,only='',onCase=()=>{}}) {
 const run=createBuildExperimentService({runIsolatedTrial});
 const blob=path=>execFileSync('git',['--no-replace-objects','show',corpusRevision+':'+path],{cwd:project,maxBuffer:4*1024*1024});
 const results=[];
 for (const def of cases.filter(c=>!only||c.id.includes(only))) {
  const file=captures+'/'+def.path;
  const bytes=blob(file),input=bytes.toString('utf8').trim();
  const reference=JSON.parse(blob(corpus+'/analyses/evidence/'+def.id+'-native.json'));
  assert.equal(reference.engineVersion,experimentProfile.engineVersion);
  assert.equal(reference.pins['pob-upstream'],experimentProfile.engineSha);
  assert.equal(reference.sourceFileSha256,sha(bytes));
  const {xml}=decodeExperimentSource(input,'code');
  assert.equal(reference.sourceXmlSha256,sha(xml));
  const repeated=new Map();
  const artifacts=[],historicalDifferences=[];
  for(const {id,controls,native} of reference.cases) {
   const {operations,scenario}=plan(def.id,controls);
   const outcome=await run({...baseCase(def.sourceGroup,def.skillId,def.weaponSet,input),
    operations,scenarios:[scenario],exportScenario:1});
   assert.equal(outcome.sourceSha256,reference.sourceXmlSha256);
   assert.equal(outcome.artifact.status,'REIMPORT_VERIFIED_EXPERIMENT_SCOPE');
   const candidate=outcome.results[0].candidate;
   const discrepancies=def.values.filter(metric=>{
    const expected=native.values[metric],actual=candidate.metrics[metric].value;
    return typeof expected==='number' && (typeof actual!=='number' ||
     Math.abs(actual-expected)>1e-9*Math.max(1,Math.abs(expected)));
   });
   if (discrepancies.length) {
    // The historical Python serializer converts whitespace in attribute
    // values to numeric XML entities unsupported by the pinned PoB parser.
    // Never replace the old baseline. Independently reproduce it on the
    // same engine and compare the corrected raw-attribute control too.
    assert.ok(runHistoricalReference,def.id+' '+id+' historical deviation: '+discrepancies.join(','));
    const control={xml,id:def.id,controls};
    const published=await runHistoricalReference({...control,preserveWhitespace:false});
    const corrected=await runHistoricalReference({...control,preserveWhitespace:true});
    for (const metric of discrepancies) {
     close(published.values[metric],native.values[metric],def.id+' historical serializer '+metric);
     close(corrected.values[metric],candidate.metrics[metric].value,def.id+' preserved source '+metric);
    }
    matchesHistorical(def,candidate,corrected,controls);
    historicalDifferences.push({id,metrics:Object.fromEntries(discrepancies.map(metric=>
     [metric,{historical:native.values[metric],preserved:corrected.values[metric]}]))});
   } else matchesHistorical(def,candidate,native,controls);
   const key=id.replace(/^repeat-/,'');
   if(repeated.has(key)) assert.deepEqual(outcome,repeated.get(key));
   repeated.set(key,outcome);
   artifacts.push({id,sha256:outcome.artifact.sha256});
  }
  assert.ok(blob(file).equals(bytes));
  const result={case:def.id,records:reference.cases.length,unique:repeated.size,artifacts,historicalDifferences};
  results.push(result);
  onCase(result);
 }
 if (!only||only==='ordinary') {
  const input=readFileSync(project+'/research/poe2/fixtures/public/oracle25.pob.txt','utf8').trim();
  const args=baseCase(2,'BonestormPlayer',1,input);
  const item={type:'setItemResistance',slot:'Boots',element:'lightning',from:11,to:12};
  const gem={type:'setGemLevel',group:2,skillId:'BonestormPlayer',level:8};
  const scenario=[{maximumResistancePenalty:cold(5)},{enemyPenetration:cold(0)},{}];
  const outcome=await run({...args,operations:[item,gem],scenarios:scenario,exportScenario:1});
  assert.equal(outcome.results[2].delta.LightningResist,1);
  assert.equal(outcome.results[2].candidate.selection.gems.find(g=>g.id==='BonestormPlayer').level,8);
  await assert.rejects(run({...args,operations:[{...item,from:10}],scenarios:[{}]}),/POE2_EXPERIMENT_/);
  await assert.rejects(run({...args,operations:[{type:'removePassive',nodeId:1}],scenarios:[{}]}),/POE2_EXPERIMENT_/);
  results.push({case:'ordinary-item-and-gem',scenarios:scenario.length,artifact:outcome.artifact.sha256});
 }
 if (!only||only==='refusals') results.push(await checkPerturbedArtifacts(blob,runIsolatedTrial));
 assert.ok(results.length,'no matching fixed matrices');
 return results;
}


// These perturb only the verification import, leaving the recorded candidate
// observation untouched. A stale verifier must refuse release even when
// the engine totals in the second process happen to agree.
async function checkPerturbedArtifacts(blob,runIsolatedTrial) {
 const sheriff=cases.find(c=>c.id==='sheriff-life-cost');
 const atlas=cases.find(c=>c.id==='atlas-rend-leech');
 const requestFor=fixture=>({...baseCase(fixture.sourceGroup,fixture.skillId,fixture.weaponSet,
   blob(captures+'/'+fixture.path).toString('utf8').trim()), operations:[],scenarios:[{}],exportScenario:1,
  ...(fixture===atlas?{action:{sourceGroup:fixture.sourceGroup,skillId:fixture.skillId,weaponSet:fixture.weaponSet,statSet:1}}:{})});
 const input=requestFor(sheriff);
 await assert.rejects(createBuildExperimentService({runIsolatedTrial})({...input,
  operations:[{type:'replaceAscendancy',nodeId:51749,replacementId:61039}]}),/PASSIVE_|ASCENDANCY_/);
 const checks=[
  ['weapon',sheriff,/useSecondWeaponSet="false"/g,'useSecondWeaponSet="true"'],
  ['stat-set',atlas,/(<StatSetIndex grantedEffect="WyvernRendPlayer" index=")1(")/,'$12$2'],
  ['allocation-mode',sheriff,/(<WeaponSet2 nodes=")\d+,/,'$1'],
  ['corruption',sheriff,/(<Gem\b[^>]*\bcorrupted=")true("[^>]*\bskillId="LeapSlamPlayer")/,'$1false$2',true],
  ['condition',sheriff,/(<ConfigSet id="1">)/,'$1\n<Input boolean="false" name="conditionLeeching"/>',true],
  ['rune-slot',sheriff,/(<ItemSet [^>]*>)/,'$1\n<RuneSlot runeName="Iron Rune" slotName="Helmet Rune #1"/>',true],
  ['mod-range',sheriff,/<ModRange id="1" range="0[.]5"\/>/,'<ModRange id="1" range="0.6"/>',true],
 ];
 const outcomes=[];
 for(const [id,fixture,pattern,replacement,equalMetrics] of checks) {
  let measured, verified;
  const service=createBuildExperimentService({runIsolatedTrial:async wire=>{
   const trial=decodeExperimentTrial(wire);
   if(trial.phase!=='verify') {
    const result=await runIsolatedTrial(wire);
    if(trial.exportScenario) measured=parseExperimentReply(result).result.scenarios[0];
    return result;
   }
   const {xml}=decodeExperimentSource(trial.input,'code');
   const perturbed=xml.replace(pattern,replacement);
   assert.notEqual(perturbed,xml,id+' transform');
   const result=await runIsolatedTrial(Buffer.from(JSON.stringify({...trial,input:experimentCode(perturbed)})));
   const envelope=parseExperimentReply(result);
   if(envelope.status==='OK') verified=envelope.result.scenarios[0];
   return result;
  }});
  await assert.rejects(service(requestFor(fixture)),error=>{
   assert.match(error?.message??'',/POE2_EXPERIMENT_(REIMPORT_MISMATCH|SKILL_READBACK|TREE_READBACK|ACTION_MISMATCH)/);
   outcomes.push({id,result:error.message});
   return true;
  });
  if (equalMetrics) {
   assert.ok(measured&&verified);
   assert.deepEqual(verified.metrics,measured.metrics);
   assert.notEqual(verified.fidelity,measured.fidelity);
  }
 }
 return {case:'refused-perturbed-artifacts',outcomes};
}
