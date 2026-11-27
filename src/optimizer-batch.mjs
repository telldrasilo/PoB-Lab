// Private internal measurement coordinator; not a public MCP tool or ranking.
// Every candidate is measured independently against the same observed baseline.
import {safeBuildName} from './guards.mjs';
import {validateExperiment} from './simulation.mjs';
import {numericFields} from './read-engine.mjs';
import {assertComparableMeasurements} from './baseline-context.mjs';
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
export async function measureCandidateBatch(lab,name,candidates,{signal}={}){
 const buildName=safeBuildName(name),requests=capture(candidates);
 cancelled(signal);
 const reference=await lab.inspect(buildName);
 assertComparableMeasurements(reference,reference,numericFields);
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
  measured.push({id:request.id,stats,delta:Object.fromEntries(numericFields.map(k=>[k,base[k]===null||stats[k]===null?null:stats[k]-base[k]]))});
 }
 const end=await lab.inspect(buildName);
 cancelled(signal);
 assertComparableMeasurements(reference,end,numericFields);
 return {status:'COMPARABLE_BATCH_MEASURED',source_sha256:reference.source_sha256,measurement_runtime:reference.measurement_runtime,baseline_context:reference.baseline_context,baseline:base,candidates:measured,ranking:'NOT_PERFORMED',gui_parity:'UNVERIFIED'};
}
