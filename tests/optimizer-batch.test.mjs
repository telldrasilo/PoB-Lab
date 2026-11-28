import test from 'node:test';
import assert from 'node:assert/strict';
import {measureCandidateBatch,measureDefensiveStress} from '../src/optimizer-batch.mjs';
import {numericFields} from '../src/read-engine.mjs';
const stats=Object.fromEntries(numericFields.map(k=>[k,k==='Life'?100:k==='TotalDPS'?200:null]));
const reference=()=>({status:'MEASURED_READ_ONLY',source:'real_pinned_headless',source_file_unchanged:true,source_sha256:'a'.repeat(64),stats:{...stats},scenario:{enemyIsBoss:'Pinnacle',enemyLevel:84},
 measurement_runtime:{declared_pins:Object.fromEntries(['pob_engine','pob_mcp','luajit'].map(k=>[k,'b'.repeat(40)])),gateway_measurement_sha256:'c'.repeat(64),bridge_adapter_sha256:'d'.repeat(64),node:'v22.16.0',platform:'linux',attestation:'DECLARED_PINS_AND_SELECTED_FILE_DIGESTS_NOT_FULL_RUNTIME_ATTESTATION'},
 baseline_context:{level:90,active_spec_index:1,active_item_set_id:1,main_socket_group:1,main_active_skill:1,calcs_skill_number:null,skill_part:null,skill_part_name:null,skill_stage_count:null,skill_mine_count:null,effective_skill_name:'Synthetic',tree_version:'3_30',flasks:Array.from({length:5},(_,i)=>({index:i+1,occupied:false,active:null,saved_active:null})),config_sha256:'e'.repeat(64),selection_sha256:'f'.repeat(64)}});
const requests=()=>[{id:'first',changes:[{type:'set_level',level:91}]},{id:'second',changes:[{type:'set_level',level:92}]}];
function mock(){
 const calls=[];
 return {calls,async inspect(name){calls.push(['inspect',name]);return reference();},
 async simulateCandidate(name,changes){calls.push(['simulate',name,changes[0].level]);const r=reference();return {...r,status:'MEASURED_PRIVATE_COPY',baseline:{...stats},candidate:{...stats,Life:changes[0].level+10},candidate_context:structuredClone(r.baseline_context),scenario_before:r.scenario,scenario_after:r.scenario,requirements_met:{Str:null,Dex:null,Int:null}};}};
}
test('batch is bounded, sequential, isolated and does not rank or retain raw operations',async()=>{
 const lab=mock(),input=requests();
 const pending=measureCandidateBatch(lab,'Synthetic.xml',input);
 input[0].changes[0].level=99;
 const result=await pending;
 assert.deepEqual(lab.calls,[['inspect','Synthetic.xml'],['simulate','Synthetic.xml',91],['simulate','Synthetic.xml',92],['inspect','Synthetic.xml']]);
 assert.equal(result.status,'COMPARABLE_BATCH_MEASURED');assert.equal(result.ranking,'NOT_PERFORMED');
 assert.deepEqual(result.candidates.map(c=>[c.id,c.delta.Life,c.delta.Ward]),[['first',1,null],['second',2,null]]);
 assert.doesNotMatch(JSON.stringify(result),/set_level|item_text|Synthetic\.xml/);
});
test('reject invalid request before calculation, including duplicate IDs and excess count',async()=>{
 const lab=mock();
 for(const input of [[],Array.from({length:5},(_,i)=>({id:'a'+i,changes:requests()[0].changes})),[requests()[0],requests()[0]],[{...requests()[0],extra:true}],[{id:'../x',changes:requests()[0].changes}],[{id:'x',changes:[{type:'save_build'}]}]])
  await assert.rejects(()=>measureCandidateBatch(lab,'Synthetic.xml',input));
 assert.deepEqual(lab.calls,[]);
});
test('batch fails closed on invalid trial, changed final snapshot or cancellation',async()=>{
 for(const fault of ['source','runtime','context','rejected','invalid_stat','final','cancel']){
  const lab=mock(),controller=new AbortController(),simulate=lab.simulateCandidate.bind(lab),inspect=lab.inspect.bind(lab);
  lab.simulateCandidate=async(...args)=>{
   const result=await simulate(...args);
   if(fault==='source')result.source_sha256='0'.repeat(64);
   if(fault==='runtime')result.measurement_runtime.bridge_adapter_sha256='0'.repeat(64);
   if(fault==='context')result.baseline_context.config_sha256='0'.repeat(64);
   if(fault==='rejected')result.status='REJECTED_UNPARSED_ITEM';
   if(fault==='invalid_stat')delete result.candidate.Life;
   if(fault==='cancel')controller.abort();
   return result;
  };
  let reads=0;
  lab.inspect=async(...args)=>{const r=await inspect(...args);if(++reads===2&&fault==='final')r.source_sha256='0'.repeat(64);return r;};
  const expected={source:/BASELINE_NOT_COMPARABLE:source_changed/,runtime:/BASELINE_NOT_COMPARABLE:runtime_changed/,context:/BASELINE_NOT_COMPARABLE:context_changed/,rejected:/BATCH_CANDIDATE_NOT_MEASURED/,invalid_stat:/BATCH_INCOMPLETE_CANDIDATE_STATS/,final:/BASELINE_NOT_COMPARABLE:source_changed/,cancel:/BATCH_CANCELLED/};
  await assert.rejects(()=>measureCandidateBatch(lab,'Synthetic.xml',requests(),{signal:controller.signal}),expected[fault]);
  assert.equal(lab.calls.filter(c=>c[0]==='simulate').length,fault==='final'?2:1);
 }
});

test('batch preserves candidate context, scenario and requirements; does not rank changed scenarios',async()=>{
 const lab=mock(),original=lab.simulateCandidate.bind(lab);
 lab.simulateCandidate=async(...args)=>{
  const r=await original(...args);
  r.candidate_context.config_sha256='1'.repeat(64);
  r.candidate_context.effective_skill_name='Other skill';
  r.scenario_after={enemyIsBoss:'Uber',private:'not projected'};
  r.candidate.Str=10;r.candidate.ReqStr=20;r.requirements_met.Str=false;
  return r;
 };
 const result=await measureCandidateBatch(lab,'Synthetic.xml',requests());
 const c=result.candidates[0];
 assert.equal(c.comparison.config,'CHANGED_OBSERVED_CONFIG');
 assert.equal(c.comparison.skill,'CHANGED_OBSERVED_SKILL_SELECTION');
 assert.equal(c.comparison.enemy,'CHANGED_OBSERVED_ENEMY');
 assert.equal(c.comparison.attributes,'UNMET');
 assert.equal(c.comparison.ranking_eligibility,'NOT_ESTABLISHED');
 assert.deepEqual(c.scenario,{enemyIsBoss:'Uber'});
 assert.deepEqual(result.baseline_scenario,{enemyIsBoss:'Pinnacle',enemyLevel:84});
});
test('batch refuses missing candidate evidence and inconsistent scenario or requirements',async()=>{
 for(const [fault,error] of [
  [r=>delete r.candidate_context,/BATCH_INCOMPLETE_CANDIDATE_CONTEXT/],
  [r=>r.candidate_context.flasks[0].active=true,/BATCH_INCOMPLETE_CANDIDATE_CONTEXT/],
  [r=>r.scenario_before={enemyIsBoss:'Uber'},/BATCH_SCENARIO_READBACK_MISMATCH/],
  [r=>delete r.scenario_after,/BATCH_SCENARIO_READBACK_MISMATCH/],
  [r=>r.requirements_met.Str=true,/BATCH_REQUIREMENTS_READBACK_MISMATCH/]
 ]){
  const lab=mock(),original=lab.simulateCandidate.bind(lab);
  lab.simulateCandidate=async(...args)=>{const r=await original(...args);fault(r);return r;};
  await assert.rejects(()=>measureCandidateBatch(lab,'Synthetic.xml',requests()),error);
 }
});
function stressLab({many=false,none=false,ignore=false}={}){
 const base=reference(),calls=[];
 if(!none){
  base.scenario={...base.scenario,useEnduranceCharges:true,buffFortification:true,conditionFullLife:true};
  base.baseline_context.flasks[0]={index:1,occupied:true,active:true,saved_active:true};
 }
 if(many){
  for(const k of ['usePowerCharges','useFrenzyCharges','buffOnslaught','buffUnholyMight','buffAdrenaline','conditionLeeching'])base.scenario[k]=true;
  base.baseline_context.flasks=Array.from({length:5},(_,i)=>({index:i+1,occupied:true,active:true,saved_active:true}));
 }
 return {calls,async inspect(){return structuredClone(base);},async simulateCandidate(_name,changes){
  calls.push(structuredClone(changes));const r=structuredClone(base),context=structuredClone(r.baseline_context),scenario={...r.scenario};
  for(const c of changes)if(!ignore){
   if(c.type==='set_config')scenario[c.key]=c.value;
   else Object.assign(context.flasks[c.index-1],{active:c.active,saved_active:c.active});
  }
  if(changes.some(c=>c.type==='set_config'))context.config_sha256='0'.repeat(64);
  return {...r,status:'MEASURED_PRIVATE_COPY',baseline:{...stats},candidate:{...stats},candidate_context:context,scenario_before:r.scenario,scenario_after:scenario,requirements_met:{Str:null,Dex:null,Int:null}};
 }};
}
test('stress scenarios toggle only observed active states, independently, and combine within the cap',async()=>{
 const lab=stressLab(),r=await measureDefensiveStress(lab,'Synthetic.xml');
 assert.equal(r.status,'DEFENSIVE_STRESS_MEASURED');
 assert.deepEqual(r.candidates.map(c=>c.id),['flasks_off','charges_off','conditional_states_off','combined_off']);
 assert.deepEqual(r.candidates[3].toggles,lab.calls.flatMap((c,i)=>i<3?c:[]));
 assert.equal(r.candidates[3].scenario.enemyIsBoss,'Pinnacle');
 assert.equal(r.candidates[0].comparison.flasks,'CHANGED_OBSERVED_FLASK_STATE');
 assert.equal(r.candidates[1].comparison.config,'CHANGED_OBSERVED_CONFIG');
 assert.deepEqual(r.omitted,[]);
});
test('stress does not truncate combined toggles or invent active states; readback is mandatory',async()=>{
 const many=stressLab({many:true}),a=await measureDefensiveStress(many,'Synthetic.xml');
 assert.equal(a.candidates.length,3);assert.deepEqual(a.omitted,[{id:'combined_off',reason:'EXPERIMENT_CHANGE_LIMIT'}]);
 assert.ok(many.calls.every(c=>c.length<=8));
 const none=stressLab({none:true}),b=await measureDefensiveStress(none,'Synthetic.xml');
 assert.equal(b.status,'NO_OBSERVED_ACTIVE_STRESS_STATES');assert.deepEqual(none.calls,[]);
 await assert.rejects(()=>measureDefensiveStress(stressLab({ignore:true}),'Synthetic.xml'),/STRESS_FLASK_READBACK_MISMATCH/);
});

test('defensive stress rejects a changed observed enemy preset or level',async()=>{
 for(const [key,value] of [['enemyIsBoss','Uber'],['enemyLevel',83]]){
  const lab=stressLab(),original=lab.simulateCandidate.bind(lab);
  lab.simulateCandidate=async(...args)=>{const r=await original(...args);r.scenario_after[key]=value;return r;};
  await assert.rejects(()=>measureDefensiveStress(lab,'Synthetic.xml'),/STRESS_ENEMY_CHANGED/);
 }
});

test('missing observed enemy evidence remains unknown, never equal by absence',async()=>{
 const lab=stressLab(),inspect=lab.inspect.bind(lab),simulate=lab.simulateCandidate.bind(lab);
 lab.inspect=async(...args)=>{const r=await inspect(...args);delete r.scenario.enemyLevel;return r;};
 lab.simulateCandidate=async(...args)=>{const r=await simulate(...args);delete r.scenario_before.enemyLevel;delete r.scenario_after.enemyLevel;return r;};
 const r=await measureDefensiveStress(lab,'Synthetic.xml');
 assert.ok(r.candidates.every(c=>c.comparison.enemy==='UNKNOWN_OBSERVED_ENEMY'&&c.comparison.ranking_eligibility==='NOT_ESTABLISHED'));
});
