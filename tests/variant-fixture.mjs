// Synthetic fixture only; no owner data. Fill all fields the engine projects.
import {numericFields} from '../src/read-engine.mjs';
import {digestObject,privateChanges} from '../src/variant-provenance.mjs';
export function withProvenance(v,source,pins,changes){
 const selected={skill_part:null,...v._internal_variant_context};
 const tree=v.tree_version??'3_30';
 const context={level:90,tree_version:tree,active_spec_index:selected.active_spec_index,active_item_set_id:selected.active_item_set_id,
  main_socket_group:selected.main_socket_group,main_active_skill:selected.main_active_skill,calcs_skill_number:selected.main_socket_group,
  skill_part:selected.skill_part,skill_stage_count:null,skill_mine_count:null,config_sha256:'1'.repeat(64),selection_sha256:'2'.repeat(64),
  flasks:Array.from({length:5},(_,i)=>({index:i+1,occupied:false,active:null,saved_active:null}))};
 const stats=Object.fromEntries(numericFields.map(k=>[k,null]));
 return {...v,tree_version:tree,source_sha256:source,_internal_source_sha256:source,_internal_variant_context:selected,
  _internal_changes_sha256:digestObject(privateChanges(changes)),baseline_context:context,candidate_context:structuredClone(context),
  baseline:{...stats,Life:3900},candidate:{...stats,...v.candidate},scenario_before:{enemyIsBoss:'Pinnacle',conditionLeeching:true},
  scenario_after:{enemyIsBoss:'Pinnacle',conditionLeeching:false},measurement_runtime:{declared_pins:pins,gateway_measurement_sha256:'3'.repeat(64),
   bridge_adapter_sha256:'4'.repeat(64),node:'v22.23.5',platform:'linux',attestation:'DECLARED_PINS_AND_SELECTED_FILE_DIGESTS_NOT_FULL_RUNTIME_ATTESTATION'}};
}
