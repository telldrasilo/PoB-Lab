// SPDX-License-Identifier: GPL-3.0-only
import {isDeepStrictEqual} from 'node:util';
import {verifyPrimaryArtifact} from './migration-1_0-gem.mjs';
import {PRIMARY} from './primary-profile.mjs';
import {decodeMigrationXmlDeclarations} from './migration-1_0-profile.mjs';
import {assertPob2Identity,decodePob2ImportForIdentity} from './import-build.mjs';
import {decodeExperimentSource,digest,experimentCode,experimentProfile,experimentTrial,
 EXPERIMENT_REPLY_LIMIT,fail,isDigest,record,validExperimentArguments,validPrimaryExperiment} from './build-experiment-contract.mjs';

const marker = 'POB2_EXPERIMENT_WIRE_V1\t';
const observedFields = [
 'TotalDot','TotalDotInstance','ChaosDot','Duration','TriggerRateCap','SkillTriggerRate','AverageHit','AverageDamage','CombinedAvg','CombinedDPS','TotalDPS','HitChance','Speed',
 'Life','LifeUnreserved','LifeReserved','Mana','ManaUnreserved','ManaReserved',
 'EnergyShield','EnergyShieldUnreserved','EnergyShieldReserved','Spirit','SpiritUnreserved','SpiritReserved',
 'LifeCost','ManaCost','ESCost','EnergyShieldCost','SpiritCost','LifePerSecondCost','ManaPerSecondCost','ESPerSecondCost',
 'LifeRegen','ManaRegen','EnergyShieldRegen','NetLifeRegen','NetManaRegen','NetEnergyShieldRegen',
 'LifeLeech','LifeLeechRate','LifeLeechDuration','LifeLeechInstances','LifeLeechPerHit',
 'ManaLeech','ManaLeechRate','ManaLeechDuration','EnergyShieldLeechRate','EnergyShieldLeechDuration',
 'ReqStr','ReqDex','ReqInt','ReqLevel','Str','Dex','Int','WolfLimit','MinionLife','MinionTotalDPS','Cooldown','StoredUses',
 'PhysicalDamage','LightningDamage','ColdDamage','FireDamage','ChaosDamage',
 'PhysicalMaximumHitTaken','FireMaximumHitTaken','ColdMaximumHitTaken','LightningMaximumHitTaken','ChaosMaximumHitTaken',
 'FireResist','ColdResist','LightningResist','ChaosResist','FireResistOverCap','ColdResistOverCap',
 'LightningResistOverCap','ChaosResistOverCap','FireResistTotal','ColdResistTotal','LightningResistTotal',
 'ChaosResistTotal','FireResistMax','ColdResistMax','LightningResistMax','ChaosResistMax',
 'TotalEHP','EvadeChance','BlockChance','SpellBlockChance','PhysicalDamageReduction','Armour','Evasion',
 'LifeOnHitRate','ManaOnHitRate','LifeOnKill','ManaOnKill','LifeRecoveryRateMod','ManaRecoveryRateMod',
 'EnergyShieldRecoveryRateMod','LifeRegenRecovery','ManaRegenRecovery','EnergyShieldRegenRecovery','TotalCompanionLife','GloryCost','FireEnemyPen','ColdEnemyPen','LightningEnemyPen','ChaosEnemyPen',
];
const finite = value => typeof value==='number' && Number.isFinite(value);
const oneOfKeys = (obj, keys) => record(obj) && Object.keys(obj).every(key=>keys.includes(key));
const identityFields = ['game','level','className','targetVersion','autoLevel','activeSpec','treeVersion'];
const selectionFields = ['sourceGroup','nativeGroup','skillId','weaponSet','skillPart','skillPartName','statSet','effectiveLevel','gems','groupCount','rawGroupCount','source','slot','set1','set2'];
const requiredSections = ['identity','selection','context','metrics','nonfinite','requirements','passives','supports','related','fidelity'];
const optionalSections = ['effects','resources','companions','legality','normalization','readback'];
const safeText = value => typeof value==='string' && value.length<=128 && !/[\r\n\x00-\x1f]/.test(value);

// Native observation keys and sizes are fixed by the worker. Reject unexpected
// objects/strings before passing a bounded observation through the gateway.
function boundedObservation(value, depth=0) {
 if (value===null || typeof value==='boolean' || finite(value) || safeText(value)) return true;
 if (depth>=8) return false;
 if (Array.isArray(value)) return value.length<=4096 && value.every(item=>boundedObservation(item,depth+1));
 return record(value) && Object.keys(value).length<=160 && Object.entries(value).every(([key,item])=>
  /^[A-Za-z0-9_: -]{1,120}$/.test(key) && boundedObservation(item,depth+1));
}
function validObservation(o) {
 return oneOfKeys(o,[...requiredSections,...optionalSections]) &&
  requiredSections.every(key=>Object.hasOwn(o,key)) &&
  oneOfKeys(o.identity,identityFields) && identityFields.every(key=>Object.hasOwn(o.identity,key)) &&
  oneOfKeys(o.selection,selectionFields) && o.selection.sourceGroup>=1 && o.selection.nativeGroup>=1 &&
  typeof o.selection.skillId==='string' && [1,2].includes(o.selection.weaponSet) &&
  oneOfKeys(o.metrics,observedFields) && Object.values(o.metrics).every(finite) &&
  Array.isArray(o.nonfinite) && new Set(o.nonfinite).size===o.nonfinite.length &&
  o.nonfinite.every(key=>observedFields.includes(key) && !Object.hasOwn(o.metrics,key)) &&
  record(o.context) && isDigest(o.context.configDigest) && record(o.requirements) &&
  record(o.passives) && Array.isArray(o.supports) && Array.isArray(o.related) &&
  isDigest(o.fidelity) && boundedObservation(o);
}

export function parseExperimentReply(stdout,wire) {
 if (typeof stdout!=='string' || Buffer.byteLength(stdout)>EXPERIMENT_REPLY_LIMIT) fail('REPLY');
 const lines = stdout.trimEnd().split(/\r?\n/);
 // Pinned PoB can print informational startup lines. Bound and discard them.
 const frames = lines.filter(line=>line.startsWith(marker));
 if (frames.length!==1 || frames[0]!==lines.at(-1)) fail('REPLY');
 let body;
 try {body=JSON.parse(frames[0].slice(marker.length));}catch {fail('REPLY');}
 if (!record(body) || body.version!==1) fail('REPLY');
 if (body.status==='REJECTED' && oneOfKeys(body,['version','status','reason']) &&
     /^EXPERIMENT_[A-Z_]{1,50}$/.test(body.reason??'')) return body;
 if (body.status!=='OK' || !oneOfKeys(body,wire?['version','status','result','requestSha256']:['version','status','result']) ||
     (wire&&body.requestSha256!==digest(wire)) ||
     !oneOfKeys(body.result,['scenarios','xml']) || !Array.isArray(body.result.scenarios) ||
     body.result.scenarios.length<1 || body.result.scenarios.length>4 ||
     !body.result.scenarios.every(validObservation) ||
     (Object.hasOwn(body.result,'xml') && (typeof body.result.xml!=='string' || !body.result.xml.length)))
  fail('REPLY');
 return body;
}

function assertScope(o, expected, action) {
 assertPob2Identity(expected,o.identity);
 const s = o.selection;
 if (s.sourceGroup!==action.sourceGroup || s.skillId!==action.skillId || s.weaponSet!==action.weaponSet ||
     (action.skillPart!==undefined && s.skillPart!==action.skillPart) ||
     (action.statSet!==undefined && s.statSet!==action.statSet)) fail('ACTION_MISMATCH');
}
const comparisonContext = o => ({
 skillSet:o.context.skillSet,itemSet:o.context.itemSet,configSet:o.context.configSet,
 minionSkillId:o.context.minionSkillId,configDigest:o.context.configDigest,weaponSet:o.selection.weaponSet,
 skillId:o.selection.skillId,skillPart:o.selection.skillPart,statSet:o.selection.statSet,
});
const metrics = o => Object.fromEntries(observedFields.map(field=>[
 field,Object.hasOwn(o.metrics,field)?{status:'OBSERVED',value:o.metrics[field],source:o.identity.treeVersion==='1_0'?'PoB 0.25.0 MAIN':'PoB 0.24.0 MAIN'}:
  {status:o.nonfinite.includes(field)?'INVALID':'MISSING',value:null},
]));
function condition(o, scenario, name) {
 const explicit = Object.hasOwn(scenario,name);
 let value;
 if (name==='enemyPenetration') {
  value=explicit?o.context.enemyPenetration?.[scenario[name].element]:o.context.enemyPenetration;
  if (record(value)&&Object.keys(value).length===0) value=null;
 } else if (name==='resistancePenalty'||name==='maximumResistancePenalty') {
  const modifiers=o.context.resistanceModifiers;
  if (explicit) {
   const element=scenario[name].element.replace(/^./,char=>char.toUpperCase());
   const key=name==='resistancePenalty'?element+'Resist':element+'ResistMax';
   value=modifiers?.[key];
   if (typeof value==='number') value=-value;
   else if (scenario[name].value===0) value=0;
  } else value=undefined;
 } else value=o.context[name];
 value??=null;
 if (explicit) {
  const requested=record(scenario[name])?scenario[name].value:scenario[name];
  if (requested!==value) fail('SCENARIO_READBACK');
 }
 const condition={status:explicit?'ASSUMED':value===null?'MISSING':'OBSERVED',value,
  source:explicit?'SCENARIO':value===null?'UNSET':'INHERITED'};
 const effective=name==='leeching'?o.context.computedLeeching:
  name==='minionsInPresence'?o.context.presenceCount:undefined;
 if (effective!==undefined) condition.effective={status:'OBSERVED',value:effective};
 return condition;
}
function publicObservation(o, scenario) {
 const {metrics:raw,nonfinite,fidelity,context,...fields}=o;
 const deficits={};
 for (const [available,required] of [['level','requiredLevel'],['dex','requiredDex'],['str','requiredStr'],['int','requiredInt']]) {
  const actual=o.requirements[available],minimum=o.requirements[required];
  deficits[available]=!finite(actual)||!finite(minimum)?{status:'MISSING',amount:null}:
   {status:actual<minimum?'DEFICIT':'MET',amount:Math.max(0,minimum-actual)};
 }
 // Per-action cost has no applicability for an action that the native
 // engine has proved disabled. The absence of metrics otherwise means missing.
 const related=o.related.map(action=>action.disabled===true?
  {...action,costStatus:'NOT_APPLICABLE',costs:null}:action);
 return {...fields,related,context,metrics:metrics(o),requirements:{...fields.requirements,deficits},
  conditions:Object.fromEntries(['leeching','minionsInPresence','enemyPenetration','resistancePenalty',
   'maximumResistancePenalty'].map(name=>[name,condition(o,scenario,name)]))};
}
function excessPassiveBudget(passives,modern) {
 const {counts,budget}=passives;
 if (!Array.isArray(counts)||counts.length!==(modern?7:6)||(modern&&counts[6]!==0)||!counts.every(Number.isSafeInteger)||
     !Number.isSafeInteger(budget?.passiveLimit)||!Number.isSafeInteger(budget.weaponLimit)) fail('BUDGET_READBACK');
 const [total,ascendancy,secondary,,first,second]=counts;
 return [
  Math.max(0,total-Math.min(first,second)-budget.passiveLimit),
  Math.max(0,ascendancy-8), Math.max(0,secondary-8),
  Math.max(0,first-budget.weaponLimit), Math.max(0,second-budget.weaponLimit),
 ];
}
// Fixed Package 2/3 preflight. The snapshot can identify an illegal starting
// allocation; it cannot establish current pools, a trigger event or repeatability.
function firstActionCheck(observation, excess) {
 const unmet=Object.entries(observation.requirements.deficits).find(([,r])=>r.status==='DEFICIT');
 const missing=Object.entries(observation.requirements.deficits).find(([,r])=>r.status==='MISSING');
 const budgets=['passive','ascendancy','secondaryAscendancy','weaponSet1','weaponSet2'];
 const budgetIndex=excess.findIndex(points=>points>0);
 let first;
 if (unmet) first={status:'BLOCKED',reason:'REQUIREMENT_DEFICIT',attribute:unmet[0],amount:unmet[1].amount};
 else if (budgetIndex!==-1) first={status:'BLOCKED',reason:'PASSIVE_BUDGET_EXCEEDED',
  budget:budgets[budgetIndex],excess:excess[budgetIndex]};
 else if (missing) first={status:'UNKNOWN',reason:'REQUIREMENT_MISSING',attribute:missing[0]};
 else first={status:'UNKNOWN',reason:'INITIAL_RESOURCES_AND_ACTION_AVAILABILITY_UNOBSERVED'};
 const pick=names=>Object.fromEntries(names.map(name=>[name,observation.metrics[name]]));
 return {first,upfront:pick(['ManaCost','LifeCost','ESCost','EnergyShieldCost','SpiritCost','GloryCost']),
  perSecond:pick(['ManaPerSecondCost','LifePerSecondCost','ESPerSecondCost']),
  sustain:'UNKNOWN_EVENT_TIMING_AND_RECOVERY',fallback:'NOT_EVALUATED'};
}
function compare(baseline,candidate,scenario) {
 if (!isDeepStrictEqual(comparisonContext(baseline),comparisonContext(candidate))) fail('INCOMPARABLE');
 const previousExcess=excessPassiveBudget(baseline.passives,baseline.identity.treeVersion==='1_0');
 const nextExcess=excessPassiveBudget(candidate.passives,candidate.identity.treeVersion==='1_0');
 if (nextExcess.some((value,index)=>value>previousExcess[index])) fail('TREE_BUDGET');
 const before = publicObservation(baseline,scenario), after = publicObservation(candidate,scenario);
 const delta = {};
 for (const name of observedFields) {
  if (before.metrics[name].status!=='OBSERVED'||after.metrics[name].status!=='OBSERVED') continue;
  const change = after.metrics[name].value-before.metrics[name].value;
  if (finite(change)&& change!==0) delta[name]=change;
 }
 return {scenario,baseline:before,candidate:after,delta,
  actionReadiness:{baseline:firstActionCheck(before,previousExcess),candidate:firstActionCheck(after,nextExcess)}};
}

export function createBuildExperimentService({runIsolatedTrial,primary=false}={}) {
 if (typeof runIsolatedTrial!=='function') fail('EXECUTOR');
 let busy=false;
 async function experiment(request) {
  if (!(primary?validPrimaryExperiment:validExperimentArguments)(request)) fail('ARGUMENTS');
  const {xml,expected}=primary?decodePob2ImportForIdentity(request.input,request.format,PRIMARY):decodeExperimentSource(request.input,request.format);
  if(primary)decodeMigrationXmlDeclarations(xml,true);
  const sourceSha256=digest(xml);
  const sourceCode=request.format==='code'?request.input.trim():experimentCode(xml,primary);
  const plan=structuredClone(request);
  async function run(code,operations,scenarios,exportScenario,phase) {
   const wire = primary ? Buffer.from(JSON.stringify({profileId:PRIMARY.id,plan:{
    version:1,game:'poe2',profileId:PRIMARY.id,phase:phase??'capture',action:plan.action,
    operations,scenarios,exportScenario,format:'xml',input:code===sourceCode?xml:decodePob2ImportForIdentity(code,'code',PRIMARY).xml,
   }})) : experimentTrial(plan,code,operations,scenarios,exportScenario,phase);
   const envelope = parseExperimentReply(await runIsolatedTrial(wire),primary?wire:undefined);
   if (envelope.status==='REJECTED') throw Error('POE2_'+envelope.reason);
   const reply = envelope.result;
   if (reply.scenarios.length!==scenarios.length ||
       (exportScenario===undefined)!==(reply.xml===undefined)) fail('REPLY');
   reply.scenarios.forEach(observation=>assertScope(observation,expected,plan.action));
   return reply;
  }

  const baseline=await run(sourceCode,[],plan.scenarios);
  const candidate=await run(sourceCode,plan.operations,plan.scenarios,plan.exportScenario);
  if(primary&&!isDeepStrictEqual(baseline,await run(sourceCode,[],plan.scenarios)))fail('BASELINE_REPEAT');
  const results=baseline.scenarios.map((before,index)=>compare(before,candidate.scenarios[index],plan.scenarios[index]));
  let artifact=null;
  if (candidate.xml!==undefined) {
   const code=experimentCode(candidate.xml,primary);
   const imported=await run(code,[],[{}],undefined,'verify');
   const measured=candidate.scenarios[plan.exportScenario-1];
   // Compare all native readback, including the private structural fingerprint,
   // not only totals or the newly created code's checksum.
   if (!isDeepStrictEqual(measured,imported.scenarios[0])) fail('REIMPORT_MISMATCH');
   if(primary){
    // The public reader must accept the exact emitted bytes and select the same action.
    const saved=await verifyPrimaryArtifact(code,runIsolatedTrial);
    if(saved.skillId!==plan.action.skillId||saved.effectiveSet!==plan.action.weaponSet||
     (saved.statSet??saved.sword?.statSet)!==measured.selection.statSet||saved.skillPart!==(measured.selection.skillPart??null))fail('REIMPORT_MISMATCH');
   }
   artifact={code,sha256:digest(candidate.xml),scenario:plan.exportScenario,
    status:'REIMPORT_VERIFIED_EXPERIMENT_SCOPE'};
  }
  return {version:1,profile:primary?PRIMARY:experimentProfile,...(primary?{profileId:PRIMARY.id,pins:PRIMARY.pins}:{}),sourceSha256,operationPlan:plan.operations,results,artifact,
   limitations:{cycleDps:'NOT_SUPPORTED',uptime:'NOT_SUPPORTED',sustain:'NOT_SUPPORTED',
    legality:'REQUIREMENTS_AND_PASSIVE_BUDGET_ONLY',ranking:'NOT_PERFORMED',
    conditions:'Leeching and Presence are PoB config inputs. Effective values are read independently. False Leeching removes the forced override and can still allow native Leeching.'}};
 }
 return async request=>{
  if (busy) fail('BUSY');
  busy=true;
  try {return await experiment(request);}
  finally {busy=false;}
 };
}
