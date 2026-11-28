// Private internal measurement coordinator; not a public MCP tool or ranking.
// Every candidate is measured independently against the same observed baseline.
import {safeBuildName} from './guards.mjs';
import {validateExperiment} from './simulation.mjs';
import {numericFields} from './read-engine.mjs';
import {assertComparableMeasurements,contextComplete} from './baseline-context.mjs';
import {scenarioOf} from './measurement.mjs';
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
async function measureCaptured(lab,buildName,requests,reference,signal){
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
