// SPDX-License-Identifier: GPL-3.0-only
// Internal bounded ordered experiments, no candidate persistence or RPC.
// Reuse single-operation validators; each state is independently checked.
import {prepareGemExperiment,verifyGemExperiment} from './gem-experiment.mjs';
import {preparePassiveExperiment,verifyPassiveExperiment} from './passive-experiment.mjs';
import {prepareEquipmentExperiment,verifyEquipmentExperiment,prepareNewWeaponExperiment,
 verifyNewWeaponExperiment,prepareRareWeaponExperiment,readRareWeaponProof} from './equipment-experiment.mjs';
import {readExperimentOutcome} from './experiment-result.mjs';
import {compareObservedInspections} from './compare-inspections.mjs';

const invalid=()=>{throw Error('POB2_EXPERIMENT_INVALID');};
const mismatch=()=>{throw Error('POB2_EXPERIMENT_MISMATCH');};
const MAX_STEPS=4;
const adapters=Object.freeze({
 set_gem_level:[prepareGemExperiment,verifyGemExperiment,'gem'],
 allocate_passive:[preparePassiveExperiment,verifyPassiveExperiment,'passive'],
 refund_passive:[preparePassiveExperiment,verifyPassiveExperiment,'passive'],
 equip_inventory_item:[prepareEquipmentExperiment,verifyEquipmentExperiment,'equipment'],
 add_equip_weapon:[prepareNewWeaponExperiment,verifyNewWeaponExperiment,'equipment'],
 add_equip_rare_weapon:[prepareRareWeaponExperiment,verifyNewWeaponExperiment,'equipment']
});
export function prepareOperation(declarations,operation){
 const type=operation?.type;
 if(typeof type!=='string'||!Object.hasOwn(adapters,type))invalid();
 const [prepare]=adapters[type];
 return prepare(declarations,operation);
}
export function verifyOperation(plan,before,after,outcome,stdout){
 const type=plan.operation.type;
 if(!Object.hasOwn(adapters,type))mismatch();
 const verify=adapters[type][1];
 if(type==='add_equip_rare_weapon')return verify(plan,before,after,outcome,readRareWeaponProof(stdout,plan,outcome));
 if(stdout.split(/\r?\n/).some(s=>s.startsWith('POB2_WEAPON_AFFIX_V1')))mismatch();
 return verify(plan,before,after,outcome);
}
export function prepareSequence(declarations,operations){
 if(!Array.isArray(operations)||operations.length<2||operations.length>MAX_STEPS)invalid();
 const plans=[];
 let expected=declarations;
 for(const operation of operations){
  const plan=prepareOperation(expected,operation);
  plans.push(plan);
  expected=plan.expected;
 }
 // Only fixed module selectors, not names supplied by the caller.
 return {plans,wire:plans.map(plan=>[adapters[plan.operation.type][2],plan.wire])};
}
const stateMarkers=['POB2_INSPECT_V1','POB2_STRUCTURE_V1','POB2_DECLARATIONS_V1','POB2_INVENTORY_V1'];
const operationMarkers=['POB2_EXPERIMENT_V1','POB2_WEAPON_AFFIX_V1'];
function partition(stdout,count){
 if(typeof stdout!=='string'||Buffer.byteLength(stdout)>1024*1024)mismatch();
 const states=Array.from({length:count+1},()=>[]);
 const done=new Set();
 let previous=-1,completion=null;
 for(const line of stdout.split(/\r?\n/)){
  if(line.startsWith('POB2_SEQUENCE_END_V1')){
   if(completion!==null)mismatch();
   const m=/^POB2_SEQUENCE_END_V1\t([1-4])\t(APPLIED|REJECTED)$/.exec(line);
   if(!m)mismatch();
   completion={index:Number(m[1]),status:m[2]};
   continue;
  }
  if(!line.startsWith('POB2_SEQ_')){
   // No legacy, unscoped result records are allowed in sequence mode.
   if([...stateMarkers,...operationMarkers,'POB2_INSPECT_EXPECTED_V1','POB2_STRUCTURE_EXPECTED_V1',
    'POB2_DECLARATIONS_BEFORE_V1','POB2_INVENTORY_BEFORE_V1'].some(m=>line.startsWith(m)))mismatch();
   continue;
  }
  const m=/^POB2_SEQ_([0-4])\t([A-Z0-9_]+)\t(.*)$/.exec(line);
  if(!m||completion!==null)mismatch();
  const index=Number(m[1]),marker=m[2];
  if(index>count||index<previous||index>previous+1||
   !(stateMarkers.includes(marker)||(index>0&&operationMarkers.includes(marker))))mismatch();
  const key=index+':'+marker;
  if(done.has(key))mismatch();
  done.add(key);previous=index;
  states[index].push(marker+'\t'+m[3]);
 }
 if(!completion||completion.index!==previous||
  (completion.status==='APPLIED'&&completion.index!==count))mismatch();
 for(let i=0;i<=previous;i++){
  if(stateMarkers.some(m=>!done.has(i+':'+m))||(i>0&&!done.has(i+':POB2_EXPERIMENT_V1')))mismatch();
 }
 return {states:states.slice(0,previous+1).map(s=>s.join('\n')),completion};
}
// readSnapshot is the exact managed native identity/declaration/observation
// parser, with a specific state stream and the expected declarations.
export function verifySequence(sequence,declarations,stdout,readSnapshot){
 const {states,completion}=partition(stdout,sequence.plans.length);
 const baseline=readSnapshot(states[0],declarations);
 let previous=baseline,expected=declarations;
 const steps=[];
 for(let i=1;i<states.length;i++){
  const plan=sequence.plans[i-1],source=states[i];
  const outcome=readExperimentOutcome(source,plan.operation.type);
  if(outcome.status==='REJECTED'&&(i!==completion.index||completion.status!=='REJECTED'))mismatch();
  const current=readSnapshot(source,outcome.status==='APPLIED'?plan.expected:expected);
  const verified=verifyOperation(plan,previous,current,outcome,source);
  if(outcome.status==='REJECTED'){
   // Partial temporary changes are discarded with the process. Do NOT
   // call them a rollback, or return them as an accepted candidate.
   return {game:'poe2',status:'REJECTED',failedStep:i,reason:verified.reason,
    appliedStepsBeforeRefusal:i-1,baseline,steps:[],after:null,comparison:null,
    candidatePersistence:'NOT_PERFORMED',independentReimport:'NOT_RUN',game1_0:'UNVERIFIED'};
  }
  steps.push({index:i,operation:verified.operation,comparison:verified.comparison,
   ...(verified.weaponAffixes?{weaponAffixes:verified.weaponAffixes}:{})});
  previous=current;
  expected=plan.expected;
 }
 if(completion.status!=='APPLIED'||steps.length!==sequence.plans.length)mismatch();
 return {game:'poe2',status:'APPLIED',failedStep:null,reason:null,baseline,steps,after:previous,
  comparison:compareObservedInspections(baseline,previous),candidatePersistence:'NOT_PERFORMED',
  independentReimport:'NOT_RUN',game1_0:'UNVERIFIED'};
}
