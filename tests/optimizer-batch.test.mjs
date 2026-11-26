import test from 'node:test';
import assert from 'node:assert/strict';
import {measureCandidateBatch} from '../src/optimizer-batch.mjs';
import {numericFields} from '../src/read-engine.mjs';
const stats=Object.fromEntries(numericFields.map(k=>[k,k==='Life'?100:k==='TotalDPS'?200:null]));
const reference=()=>({status:'MEASURED_READ_ONLY',source:'real_pinned_headless',source_file_unchanged:true,source_sha256:'a'.repeat(64),stats:{...stats},
 measurement_runtime:{declared_pins:Object.fromEntries(['pob_engine','pob_mcp','luajit'].map(k=>[k,'b'.repeat(40)])),gateway_measurement_sha256:'c'.repeat(64),bridge_adapter_sha256:'d'.repeat(64),node:'v22.16.0',platform:'linux',attestation:'DECLARED_PINS_AND_SELECTED_FILE_DIGESTS_NOT_FULL_RUNTIME_ATTESTATION'},
 baseline_context:{level:90,active_spec_index:1,active_item_set_id:1,main_socket_group:1,main_active_skill:1,calcs_skill_number:null,skill_part:null,skill_part_name:null,skill_stage_count:null,skill_mine_count:null,effective_skill_name:'Synthetic',tree_version:'3_30',flasks:Array.from({length:5},(_,i)=>({index:i+1,occupied:false,active:null,saved_active:null})),config_sha256:'e'.repeat(64),selection_sha256:'f'.repeat(64)}});
const requests=()=>[{id:'first',changes:[{type:'set_level',level:91}]},{id:'second',changes:[{type:'set_level',level:92}]}];
function mock(){
 const calls=[];
 return {calls,async inspect(name){calls.push(['inspect',name]);return reference();},
 async simulateCandidate(name,changes){calls.push(['simulate',name,changes[0].level]);const r=reference();return {...r,status:'MEASURED_PRIVATE_COPY',baseline:{...stats},candidate:{...stats,Life:changes[0].level+10}};}};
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
