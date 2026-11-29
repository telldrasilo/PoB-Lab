// Private versioned provenance. Checksums detect inconsistencies, not malicious rewrites.
import {createHash} from 'node:crypto';
// Frozen schema-2 field contract; future measurement additions need a schema decision.
export const SCHEMA2_NUMERIC_FIELDS=Object.freeze([
  'TotalDPS','CombinedDPS','FullDPS','AverageDamage','Speed','CritChance','CritMultiplier',
  'Life','EnergyShield','Mana','ManaUnreserved','Ward','TotalEHP',
  'Armour','Evasion','PhysicalDamageReduction',
  'FireResist','ColdResist','LightningResist','ChaosResist',
  'BlockChance','SpellBlockChance','SpellSuppressionChance',
  'LifeRegen','ManaRegen','EnergyShieldRegen','LifeLeechGainRate','ManaLeechGainRate','EnergyShieldLeechGainRate','EnergyShieldRecoveryRateMod','LifeRecoveryRateMod','ManaRecoveryRateMod','EffectiveMovementSpeedMod','FullDotDPS','ActiveTotemLimit','TotemLife','PowerCharges','FrenzyCharges','EnduranceCharges','PowerChargesMax','FrenzyChargesMax','EnduranceChargesMax','Str','Dex','Int','ReqStr','ReqDex','ReqInt',
  'PhysicalMaximumHitTaken','FireMaximumHitTaken','ColdMaximumHitTaken',
  'LightningMaximumHitTaken','ChaosMaximumHitTaken',
]);
import {scenarioKeys} from './measurement.mjs';
const hash=v=>createHash('sha256').update(v).digest('hex');
const stable=x=>JSON.stringify(x,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a<b?-1:a>b?1:0)):v);
export const digestObject=x=>hash(stable(x));
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const hex=(x,n)=>typeof x==='string'&&x.length===n&&/^[a-f0-9]+$/.test(x);
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const must=ok=>{if(!ok)throw Error('VARIANT_INVALID_PROVENANCE');};
const nullableInt=x=>x===null||Number.isSafeInteger(x)&&x>=0;
const nullableNum=x=>x===null||finite(x)&&x>=0;
const nullableBool=x=>x===null||typeof x==='boolean';
const pins=['pob_engine','pob_mcp','luajit'];
const attestation='DECLARED_PINS_AND_SELECTED_FILE_DIGESTS_NOT_FULL_RUNTIME_ATTESTATION';
const ctxIds=['level','active_spec_index','active_item_set_id','main_socket_group','main_active_skill','calcs_skill_number','skill_part'];
const selectionKeys=['active_spec_index','active_item_set_id','main_socket_group','main_active_skill','skill_part','class_id','ascendancy_id','secondary_ascendancy_id'];
export function privateChanges(changes){
 // Validate exact operation schemas before calling. Preserve order.
 return changes.map(op=>op.type==='equip_item'
  ?{type:op.type,slot:op.slot,item_sha256:hash(Buffer.from(op.item_text,'utf8'))}
  :op.type==='equip_nested_cluster'?{type:op.type,parentSocketNodeId:op.parentSocketNodeId,socketNodeId:op.socketNodeId,graph_sha256:op.graph_sha256,item_sha256:hash(Buffer.from(op.item_text,'utf8'))}
  :op.type==='replace_cluster'?{type:op.type,socketNodeId:op.socketNodeId,graph_sha256:op.graph_sha256,refundNodeIds:[...op.refundNodeIds],item_sha256:hash(Buffer.from(op.item_text,'utf8'))}
  :op.type==='equip_cluster'?{type:op.type,socketNodeId:op.socketNodeId,item_sha256:hash(Buffer.from(op.item_text,'utf8'))}
  :Object.fromEntries(['type','mode','slot','index','id','level','active','key','value','groupIndex','gemIndex','skillIndex','expectedName','skillPart','quality','nodeId','effectId','addNodes','removeNodes','treeVersion','nodes','masteries','gems','socketNodeId','graph_sha256','nodeIds'].filter(k=>Object.hasOwn(op,k)).map(k=>[k,op[k]])));
}
function privateScenario(input){
 must(obj(input));
 return Object.fromEntries(scenarioKeys.filter(k=>{
  const v=input[k];
  return k==='enemyIsBoss'?['None','Boss','Pinnacle','Uber'].includes(v):typeof v==='boolean'||finite(v);
 }).map(k=>[k,input[k]]));
}
function context(c){
 must(obj(c)&&ctxIds.every(k=>nullableInt(c[k]))&&nullableNum(c.skill_stage_count)&&nullableNum(c.skill_mine_count));
 must(c.tree_version===null||typeof c.tree_version==='string'&&/^\d{1,3}_\d{1,3}$/.test(c.tree_version));
 must(hex(c.config_sha256,64)&&hex(c.selection_sha256,64));
 must(Array.isArray(c.flasks)&&c.flasks.length===5);
 const flasks=c.flasks.map((f,i)=>{
  must(obj(f)&&f.index===i+1&&nullableBool(f.occupied)&&nullableBool(f.active)&&nullableBool(f.saved_active));
  must(f.occupied===true||f.active===null&&f.saved_active===null);
  return {index:i+1,occupied:f.occupied,active:f.active,saved_active:f.saved_active};
 });
 return {...Object.fromEntries(ctxIds.map(k=>[k,c[k]])),tree_version:c.tree_version,
  skill_stage_count:c.skill_stage_count,skill_mine_count:c.skill_mine_count,flasks,
  config_sha256:c.config_sha256,selection_sha256:c.selection_sha256};
}
function runtime(r,enginePins){
 must(obj(r)&&obj(r.declared_pins)&&pins.every(k=>hex(r.declared_pins[k],40)&&r.declared_pins[k]===enginePins[k]));
 must(hex(r.gateway_measurement_sha256,64)&&hex(r.bridge_adapter_sha256,64));
 must(typeof r.node==='string'&&/^v\d+\.\d+\.\d+$/.test(r.node)&&r.node.length<=30);
 must(['win32','linux','darwin'].includes(r.platform)&&r.attestation===attestation);
 return {declared_pins:Object.fromEntries(pins.map(k=>[k,r.declared_pins[k]])),gateway_measurement_sha256:r.gateway_measurement_sha256,
  bridge_adapter_sha256:r.bridge_adapter_sha256,node:r.node,platform:r.platform,attestation};
}
// Schema 2 captures the current numerical contract; changes to this contract
// require a new manifest schema or an explicit backward-compatible reader.
function stats(s){
 must(obj(s)&&finite(s.Life)&&s.Life>0&&SCHEMA2_NUMERIC_FIELDS.every(k=>s[k]===null||finite(s[k])));
 return Object.fromEntries(SCHEMA2_NUMERIC_FIELDS.map(k=>[k,s[k]]));
}
export function measurementProvenance(verified,enginePins){
 const before=context(verified.baseline_context),after=context(verified.candidate_context);
 const selected=verified._internal_variant_context;
 must(obj(selected)&&selectionKeys.every(k=>nullableInt(selected[k])));
 for(const k of ['active_spec_index','active_item_set_id','main_socket_group','main_active_skill','skill_part'])must(selected[k]===after[k]);
 must(verified.tree_version===after.tree_version);
 return {measurement_runtime:runtime(verified.measurement_runtime,enginePins),
  baseline_context:before,candidate_context:after,
  baseline_measurements:stats(verified.baseline),candidate_measurements:stats(verified.candidate),
  scenario_before:privateScenario(verified.scenario_before),scenario_after:privateScenario(verified.scenario_after),
  selection:Object.fromEntries(selectionKeys.map(k=>[k,selected[k]]))};
}
export function assertMeasurementProvenance(meta){
 const reconstructed=measurementProvenance({baseline_context:meta.baseline_context,candidate_context:meta.candidate_context,
  _internal_variant_context:meta.selection,tree_version:meta.tree_version,measurement_runtime:meta.measurement_runtime,
  baseline:meta.baseline_measurements,candidate:meta.candidate_measurements,
  scenario_before:meta.scenario_before,scenario_after:meta.scenario_after},meta.engine_pins);
 for(const [k,v] of Object.entries(reconstructed))must(stable(meta[k])===stable(v));
 must(hex(meta.changes_sha256,64)&&meta.changes_sha256===digestObject(meta.changes));
 must(stable(meta.scenario)===stable(meta.scenario_after));
 for(const [key,raw] of [['baseline_stats',meta.baseline_measurements],['candidate_stats',meta.candidate_measurements],['stats',meta.candidate_measurements]]){
  must(stable(meta[key])===stable({life:raw.Life,dps:raw.TotalDPS,ehp:raw.TotalEHP}));
 }
 const {manifest_sha256,...rest}=meta;
 must(hex(manifest_sha256,64)&&manifest_sha256===digestObject(rest));
 return reconstructed;
}
