// Private internal measurement coordinator; not a public MCP tool or ranking.
// Every candidate is measured independently against the same observed baseline.
import {safeBuildName} from './guards.mjs';
import {validateExperiment} from './simulation.mjs';
import {numericFields} from './read-engine.mjs';
import {assertComparableMeasurements,contextComplete} from './baseline-context.mjs';
import {scenarioOf} from './measurement.mjs';
import {LIFE_ARMOUR_EFFECT} from './mastery-audit.mjs';
export const MAX_BATCH_CANDIDATES=4;
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const cancelled=signal=>{if(signal?.aborted)throw Error('BATCH_CANCELLED');};
function capture(candidates){
 if(!Array.isArray(candidates)||candidates.length<1||candidates.length>MAX_BATCH_CANDIDATES)throw Error('BATCH_INVALID_COUNT');
 const seen=new Set();
 for(const c of candidates){
  if(!obj(c)||Object.keys(c).length!==2||!Object.hasOwn(c,'id')||!Object.hasOwn(c,'changes')||
    typeof c.id!=='string'||!/^[A-Za-z0-9_-]{1,32}$/.test(c.id)||seen.has(c.id))throw Error('BATCH_INVALID_CANDIDATE');
  seen.add(c.id);validateExperiment(c.changes);
 }
 return structuredClone(candidates);
}
const selectStats=stats=>{
 if(!obj(stats)||!Number.isFinite(stats.Life)||stats.Life<=0||
    numericFields.some(k=>!Object.hasOwn(stats,k)||stats[k]!==null&&!Number.isFinite(stats[k])))throw Error('BATCH_INCOMPLETE_CANDIDATE_STATS');
 return Object.fromEntries(numericFields.map(k=>[k,stats[k]]));
};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const skillKeys=['main_socket_group','main_active_skill','calcs_skill_number','effective_skill_name','skill_part','skill_part_name','skill_stage_count','skill_mine_count'];
const attributes=['Str','Dex','Int'];
const enemyKeys=['enemyIsBoss','enemyLevel'];
const enemyEvidence=(a,b)=>{
 if(!enemyKeys.every(k=>a[k]===b[k]))return 'CHANGED_OBSERVED_ENEMY';
 if(!['None','Boss','Pinnacle','Uber'].includes(a.enemyIsBoss)||!Number.isInteger(a.enemyLevel)||a.enemyLevel<=0)return 'UNKNOWN_OBSERVED_ENEMY';
 return 'SAME_OBSERVED_ENEMY';
};
function candidateEvidence(reference,trial,stats){
 const before=reference.baseline_context,after=trial.candidate_context;
 if(!contextComplete(after))throw Error('BATCH_INCOMPLETE_CANDIDATE_CONTEXT');
 if(!obj(reference.scenario)||!obj(trial.scenario_before)||!obj(trial.scenario_after)||
    !same(scenarioOf(reference.scenario),scenarioOf(trial.scenario_before)))
   throw Error('BATCH_SCENARIO_READBACK_MISMATCH');
 const requirements=Object.fromEntries(attributes.map(k=>[k,stats[k]===null||stats['Req'+k]===null?null:stats[k]>=stats['Req'+k]]));
 if(!obj(trial.requirements_met)||attributes.some(k=>trial.requirements_met[k]!==requirements[k]))
   throw Error('BATCH_REQUIREMENTS_READBACK_MISMATCH');
 return {candidate_context:after,scenario:scenarioOf(trial.scenario_after),requirements_met:requirements,
  comparison:{config:before.config_sha256===after.config_sha256?'SAME_OBSERVED_CONFIG':'CHANGED_OBSERVED_CONFIG',
   flasks:same(before.flasks,after.flasks)?'SAME_OBSERVED_FLASK_STATE':'CHANGED_OBSERVED_FLASK_STATE',
   skill:skillKeys.every(k=>before[k]===after[k])?'SAME_OBSERVED_SKILL_SELECTION':'CHANGED_OBSERVED_SKILL_SELECTION',
   enemy:enemyEvidence(reference.scenario,trial.scenario_after),
   attributes:Object.values(requirements).includes(false)?'UNMET':Object.values(requirements).includes(null)?'UNKNOWN':'MET',
   ranking_eligibility:'NOT_ESTABLISHED'}};
}
async function measureCaptured(lab,buildName,requests,reference,signal,verifyTrial){
 assertComparableMeasurements(reference,reference,numericFields);
 if(!obj(reference.scenario))throw Error('BATCH_SCENARIO_READBACK_MISMATCH');
 cancelled(signal);
 const base=selectStats(reference.stats),measured=[];
 for(const request of requests){
  const trial=await lab.simulateCandidate(buildName,request.changes);
  cancelled(signal);
  // Fail the entire batch if any trial is rejected, incomparable or incomplete.
  // No partial ranking or implicitly substituted baseline.
  if(trial?.status!=='MEASURED_PRIVATE_COPY')throw Error('BATCH_CANDIDATE_NOT_MEASURED');
  assertComparableMeasurements(reference,trial,numericFields);
  const stats=selectStats(trial.candidate);
  const evidence=candidateEvidence(reference,trial,stats);
  if(verifyTrial)verifyTrial(request,trial,evidence);
  measured.push({id:request.id,stats,...evidence,delta:Object.fromEntries(numericFields.map(k=>[k,base[k]===null||stats[k]===null?null:stats[k]-base[k]]))});
 }
 const end=await lab.inspect(buildName);
 cancelled(signal);
 assertComparableMeasurements(reference,end,numericFields);
 if(!obj(end.scenario)||!same(scenarioOf(reference.scenario),scenarioOf(end.scenario)))throw Error('BATCH_SCENARIO_READBACK_MISMATCH');
 return {status:'COMPARABLE_BATCH_MEASURED',source_sha256:reference.source_sha256,measurement_runtime:reference.measurement_runtime,baseline_context:reference.baseline_context,baseline_scenario:scenarioOf(reference.scenario),baseline:base,candidates:measured,ranking:'NOT_PERFORMED',gui_parity:'UNVERIFIED'};
}
export async function measureCandidateBatch(lab,name,candidates,{signal}={}){
 const buildName=safeBuildName(name),requests=capture(candidates);
 cancelled(signal);
 return measureCaptured(lab,buildName,requests,await lab.inspect(buildName),signal);
}

// Stress only explicitly observed enabled states. Never infer uptime or
// silently drop a toggle to fit the experiment limit. No build edits, no
// boss switch, no claim that this is a complete worst-case scenario.
const groups=[
 ['charges_off',['usePowerCharges','useFrenzyCharges','useEnduranceCharges']],
 ['conditional_states_off',['buffOnslaught','buffFortification','buffUnholyMight','buffAdrenaline','conditionLeeching','conditionFullLife']]
];
export async function measureDefensiveStress(lab,name,{signal}={}){
 const buildName=safeBuildName(name);
 cancelled(signal);
 const reference=await lab.inspect(buildName);
 cancelled(signal);
 assertComparableMeasurements(reference,reference,numericFields);
 if(!obj(reference.scenario))throw Error('BATCH_SCENARIO_READBACK_MISMATCH');
 const requests=[],omitted=[];
 const add=(id,changes)=>{if(changes.length)requests.push({id,changes});else omitted.push({id,reason:'NO_OBSERVED_ACTIVE_STATE'});};
 add('flasks_off',reference.baseline_context.flasks.filter(f=>f.occupied&&f.active).map(f=>({type:'set_flask_active',index:f.index,active:false})));
 for(const [id,keys] of groups)add(id,keys.filter(key=>reference.scenario[key]===true).map(key=>({type:'set_config',key,value:false})));
 const combined=requests.flatMap(c=>c.changes);
 if(requests.length<2)omitted.push({id:'combined_off',reason:'FEWER_THAN_TWO_GROUPS'});
 else if(combined.length>8)omitted.push({id:'combined_off',reason:'EXPERIMENT_CHANGE_LIMIT'});
 else add('combined_off',combined);
 if(!requests.length)return {status:'NO_OBSERVED_ACTIVE_STRESS_STATES',source_sha256:reference.source_sha256,measurement_runtime:reference.measurement_runtime,baseline_context:reference.baseline_context,baseline_scenario:scenarioOf(reference.scenario),baseline:selectStats(reference.stats),candidates:[],omitted,ranking:'NOT_PERFORMED',gui_parity:'UNVERIFIED'};
 const measured=await measureCaptured(lab,buildName,capture(requests),reference,signal);
 // Explicit scenario readback. A scenario may have other derived effects;
 // report only the requested toggles as confirmed, not a global buff-off claim.
 for(const c of measured.candidates){
  if(c.comparison.enemy==='CHANGED_OBSERVED_ENEMY')throw Error('STRESS_ENEMY_CHANGED');
  // If the engine omitted a preset or level, keep the result explicitly
  // unknown rather than claiming full enemy equivalence or ranking it.
  const requested=requests.find(r=>r.id===c.id).changes;
  for(const op of requested){
   if(op.type==='set_config'&&c.scenario[op.key]!==false)throw Error('STRESS_CONFIG_READBACK_MISMATCH');
   if(op.type==='set_flask_active'){
    const f=c.candidate_context.flasks[op.index-1];
    if(!f.occupied||f.active!==false||f.saved_active!==false)throw Error('STRESS_FLASK_READBACK_MISMATCH');
   }
  }
  c.toggles=requested;
 }
 return {...measured,status:'DEFENSIVE_STRESS_MEASURED',omitted,scope:'OBSERVED_TOGGLES_ONLY_NOT_UPTIME_OR_WORST_CASE'};
}

// Only the already supported, proven inactive Life mastery condition is
// actionable. Candidate order is deterministic ID order, not an optimization
// score; no new path allocation, no assertion of improvement or affordability.
const boundedInt=(n,max)=>Number.isSafeInteger(n)&&n>0&&n<=max;
export function planInactiveMasteryAlternatives(reference){
 const fail=()=>{throw Error('MASTERY_PLANNING_EVIDENCE_INCOMPLETE');};
 const tree=reference?.tree,audit=reference?.masteryAudit,options=reference?.masteryOptions;
 if(!obj(tree)||tree.allocatedNodeIdsTruncated!==false||!Array.isArray(tree.allocatedNodeIds)||
    tree.allocatedNodeCount!==tree.allocatedNodeIds.length||
    !obj(tree.masterySelections)||!obj(audit)||audit.scope!=='SELECTED_MASTERY_CONDITIONS_ONLY'||
    audit.truncated!==false||!Array.isArray(audit.findings)||audit.findings.length!==audit.allocatedCount||
    !Array.isArray(options))fail();
 const entries=Object.entries(tree.masterySelections),allocated=new Set(tree.allocatedNodeIds);
 if(entries.length!==audit.allocatedCount||entries.some(([n,e])=>!boundedInt(Number(n),65535)||String(Number(n))!==n||!allocated.has(Number(n))||!boundedInt(e,1000000)))fail();
 const used=new Set(entries.map(([,e])=>e));
 if(used.size!==entries.length)fail();
 for(const [n,e] of entries){
  const findings=audit.findings.filter(f=>f?.nodeId===Number(n));
  if(findings.length!==1||findings[0].effectId!==e)fail();
 }
 const inactive=audit.findings.filter(f=>f?.status==='inactive'&&f.reason==='EFFECTIVE_BODY_ARMOUR_HAS_LIFE_MODIFIER'&&
   f.scope==='ITEM_CONDITION_ONLY'&&f.slot==='Body Armour'&&f.evidence?.enginePredicate==='Item.FindModifierSubstring'&&f.evidence.hasLifeModifier===true&&
   typeof f.description==='string'&&f.description.trim().toLowerCase()===LIFE_ARMOUR_EFFECT);
 if(inactive.length>1)fail();
 if(!inactive.length)return {target:null,candidates:[],omitted_count:0,reason:'NO_SUPPORTED_INACTIVE_MASTERY'};
 const f=inactive[0],matched=options.filter(m=>m?.nodeId===f.nodeId);
 if(matched.length!==1||matched[0].allocatedEffect!==f.effectId||!Array.isArray(matched[0].availableEffects))fail();
 const effects=matched[0].availableEffects;
 if(effects.length<1||effects.length>20||Array.from(effects).some(e=>!boundedInt(e?.effectId,1000000)||typeof e.stat!=='string'||!e.stat.length||e.stat.length>250)||
    new Set(effects.map(e=>e.effectId)).size!==effects.length||
    !effects.some(e=>e.effectId===f.effectId&&e.stat.trim().toLowerCase()===LIFE_ARMOUR_EFFECT))fail();
 const alternatives=effects.filter(e=>!used.has(e.effectId)).sort((a,b)=>a.effectId-b.effectId);
 const candidates=alternatives.slice(0,MAX_BATCH_CANDIDATES).map(e=>({id:'mastery_'+f.nodeId+'_'+e.effectId,
  changes:[{type:'set_mastery_effect',nodeId:f.nodeId,effectId:e.effectId}]}));
 return {target:{nodeId:f.nodeId,previousEffectId:f.effectId},candidates,omitted_count:alternatives.length-candidates.length,
  catalogue_may_be_truncated:effects.length===20,reason:candidates.length?'CATALOGUE_ALTERNATIVES_NOT_RANKED':'NO_UNUSED_CATALOGUE_ALTERNATIVE'};
}
const sameSelection=(a,b)=>obj(a)&&obj(b)&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&a[k]===b[k]);
export async function measureInactiveMasteryAlternatives(lab,name,{signal}={}){
 const buildName=safeBuildName(name);
 cancelled(signal);
 const reference=await lab.inspect(buildName);
 cancelled(signal);
 assertComparableMeasurements(reference,reference,numericFields);
 const plan=planInactiveMasteryAlternatives(reference);
 if(!plan.candidates.length)return {status:'NO_MASTERY_ALTERNATIVES_MEASURED',source_sha256:reference.source_sha256,baseline_context:reference.baseline_context,plan,ranking:'NOT_PERFORMED',gui_parity:'UNVERIFIED'};
 const previous=structuredClone(reference.tree.masterySelections);
 const verify=(request,trial,evidence)=>{
  const op=request.changes[0],expected={...previous,[op.nodeId]:op.effectId};
  if(!sameSelection(trial.masteries_before,previous)||!sameSelection(trial.masteries_after,expected)||
     !Array.isArray(trial.tree_diff?.added)||trial.tree_diff.added.length||!Array.isArray(trial.tree_diff?.removed)||trial.tree_diff.removed.length||
     !Array.isArray(trial.changed_slots)||trial.changed_slots.length||
     ['level','active_spec_index','active_item_set_id','tree_version'].some(k=>evidence.candidate_context[k]!==reference.baseline_context[k]))
    throw Error('MASTERY_ALTERNATIVE_READBACK_MISMATCH');
 };
 const measured=await measureCaptured(lab,buildName,capture(plan.candidates),reference,signal,verify);
 return {...measured,status:'MASTERY_ALTERNATIVES_MEASURED',plan,scope:'CATALOGUE_ALTERNATIVES_OBSERVED_NOT_RANKED'};
}
