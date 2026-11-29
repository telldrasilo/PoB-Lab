// Comparable, bounded metadata; never return raw config, item text or paths.
import {createHash} from 'node:crypto';
import {readFile,open,stat} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {sameFileSnapshot,protectedReadFlags} from './file-identity.mjs';
export const sha256=value=>createHash('sha256').update(value).digest('hex');
const stable=x=>JSON.stringify(x,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a<b?-1:a>b?1:0)):v);
const integer=x=>Number.isInteger(x)?x:null;
const bool=x=>typeof x==='boolean'?x:null;
const finite=x=>typeof x==='number'&&Number.isFinite(x)?x:null;
const short=x=>typeof x==='string'?x.slice(0,120):null;
const arr=x=>Array.isArray(x)?x:[];
const activeId=(entries,key)=>{
 const selected=arr(entries).filter(x=>x?.active===true);
 return selected.length===1?integer(selected[0][key]):null;
};
export function projectBaselineStats(raw,fields){
 if(typeof raw?.Life!=='number'||!Number.isFinite(raw.Life)||raw.Life<=0)throw Error('INVALID_BASELINE_STATS');
 return Object.fromEntries(fields.map(k=>[k,typeof raw[k]==='number'&&Number.isFinite(raw[k])?raw[k]:null]));
}
// Fingerprint full observed engine config/skills/gear locally; expose only
// digests and selected IDs. This is observation, not proof all buffs are modeled.
export function baselineContext({info,tree,skills,items,config,specs,sets}){
 const main=arr(skills?.groups).find(g=>g.index===skills?.mainSocketGroup);
 const flasks=Array.from({length:5},(_,i)=>{
  const item=arr(items).find(x=>x.slot==='Flask '+(i+1));
  const occupied=item?Number(item.id)>0:null;
  return {index:i+1,occupied,active:occupied?bool(item.active):null,saved_active:occupied?bool(item.savedActive):null};
 });
 const context={level:integer(info?.level),tree_version:typeof tree?.treeVersion==='string'&&/^\d+_\d+$/.test(tree.treeVersion)?tree.treeVersion:null,
  active_spec_index:activeId(specs?.specs,'index'),active_item_set_id:activeId(sets?.itemSets,'id'),
  main_socket_group:integer(skills?.mainSocketGroup),main_active_skill:integer(main?.mainActiveSkill),calcs_skill_number:integer(skills?.calcsSkillNumber),
  effective_skill_name:short(skills?.effectiveMainSkill?.name),skill_part:integer(skills?.effectiveMainSkill?.part),skill_part_name:short(skills?.effectiveMainSkill?.partName),
  skill_stage_count:finite(skills?.effectiveMainSkill?.stageCount),skill_mine_count:finite(skills?.effectiveMainSkill?.mineCount),flasks,
  config_sha256:sha256(stable(config??null)),
  selection_sha256:sha256(stable({skills:skills??null,tree:tree??null,specs:specs??null,sets:sets??null,items:arr(items).slice().sort((a,b)=>String(a.slot)<String(b.slot)?-1:String(a.slot)>String(b.slot)?1:0)}))};
 return context;
}
// Hash the configured executable with a bounded handle read. This is not
// proof of the loaded native libraries or the complete engine source tree.
async function executableDigest(file){
 const valid=s=>s.isFile()&&s.size>=1n&&s.size<=BigInt(32*1024*1024);
 // The operator-configured executable may be a symlink; compare its target
 // identity before and after bounded handle reads instead of forbidding it.
 const namedBefore=await stat(file,{bigint:true});
 if(!valid(namedBefore))throw Error('MEASUREMENT_RUNTIME_INVALID');
 const handle=await open(file,protectedReadFlags({followTrustedExecutable:true}));
 try{
  const before=await handle.stat({bigint:true});
  if(!valid(before)||!sameFileSnapshot(namedBefore,before))throw Error('MEASUREMENT_RUNTIME_CHANGED');
  const size=Number(before.size);
  const hash=createHash('sha256'),buf=Buffer.alloc(64*1024);
  let offset=0;
  while(offset<size){
   const {bytesRead}=await handle.read(buf,0,Math.min(buf.length,size-offset),offset);
   if(!bytesRead)throw Error('MEASUREMENT_RUNTIME_CHANGED');
   hash.update(buf.subarray(0,bytesRead));offset+=bytesRead;
  }
  const after=await handle.stat({bigint:true});
  const namedAfter=await stat(file,{bigint:true});
  if(!valid(after)||!valid(namedAfter)||!sameFileSnapshot(before,after)||!sameFileSnapshot(after,namedAfter))throw Error('MEASUREMENT_RUNTIME_CHANGED');
  return hash.digest('hex');
 }finally{await handle.close();}
}
export function assertMeasurementRuntimeStable(before,after){
 if(stable(before)!==stable(after))throw Error('MEASUREMENT_RUNTIME_CHANGED');
}
// Configured source pins are NOT runtime attestation. Hash actual selected
// bridge/adapter/loader bytes and gateway modules; no filesystem path escapes.
export async function gatewayMeasurementIdentity(){
 const lock=JSON.parse(await readFile(new URL('../docs/UPSTREAM_LOCK.json',import.meta.url),'utf8'));
 const pins=Object.fromEntries(['pob_engine','pob_mcp','luajit'].map(k=>[k,/^[a-f0-9]{40}$/.test(lock[k]?.commit??'')?lock[k].commit:null]));
 const modules=['baseline-context.mjs','variant-provenance.mjs','pinned-transport.mjs','lab.mjs','read-engine.mjs','simulation.mjs','measurement.mjs','adapter.mjs','child-env.mjs','export-parity.mjs','research.mjs','stat-weights.mjs','guards.mjs','xml-budget.mjs','item-signals.mjs','file-identity.mjs','private-directory.mjs','optimizer-batch.mjs','mastery-audit.mjs','import-build.mjs','server.mjs'];
 const gateway=await Promise.all(modules.map(async name=>[name,sha256(await readFile(new URL(name,import.meta.url)))]));
 gateway.push(['private-directory.ps1',sha256(await readFile(new URL('../scripts/lib/private-directory.ps1',import.meta.url)))]);
 return {declared_pins:pins,gateway_measurement_sha256:sha256(stable(gateway))};
}
export async function measurementRuntime(config,adapterPath){
 const gateway=await gatewayMeasurementIdentity();
 const bridge=await Promise.all([join(config.upstreamRoot,'build','services','statWeights.js'),adapterPath,join(dirname(adapterPath),'pob_ops.lua'),join(dirname(adapterPath),'pob_compat.lua'),config.compatLoader].map(async file=>sha256(await readFile(file))));
 return {...gateway,bridge_adapter_sha256:sha256(stable([...bridge,await executableDigest(config.pobCmd)])),node:process.version,platform:process.platform,attestation:'DECLARED_PINS_AND_SELECTED_FILE_DIGESTS_NOT_FULL_RUNTIME_ATTESTATION'};
}
export function assertComparableBaseline(a,b,fields){
 for(const k of fields){
  const x=a[k],y=b[k];
  if(x===null&&y===null)continue;
  if(!Number.isFinite(x)||!Number.isFinite(y)||Math.abs(x-y)>Math.max(0.01,Math.abs(x)*1e-6))throw Error('BASELINE_STAT_MISMATCH:'+k);
 }
}

// Compare actual Lab results, never just their scalar DPS/EHP.
// The same source bytes, runtime, baseline configuration and selection must
// be observed by both independently loaded snapshots. Only baseline state is
// compared; the candidate is allowed to differ. This is not full attestation.
const hex=(v,n)=>typeof v==='string'&&v.length===n&&/^[a-f0-9]+$/.test(v);
const positiveInt=v=>Number.isSafeInteger(v)&&v>0;
const optionalInt=v=>v===null||Number.isSafeInteger(v)&&v>=0;
const optionalNumber=v=>v===null||Number.isFinite(v)&&v>=0;
const optionalText=v=>v===null||typeof v==='string'&&v.length<=120;
const runtimeComplete=r=>r&&['pob_engine','pob_mcp','luajit'].every(k=>hex(r.declared_pins?.[k],40))&&
 hex(r.gateway_measurement_sha256,64)&&hex(r.bridge_adapter_sha256,64)&&
 typeof r.node==='string'&&/^v\d+\.\d+\.\d+$/.test(r.node)&&
 ['win32','linux','darwin'].includes(r.platform)&&r.attestation==='DECLARED_PINS_AND_SELECTED_FILE_DIGESTS_NOT_FULL_RUNTIME_ATTESTATION';
export const contextComplete=c=>c&&hex(c.config_sha256,64)&&hex(c.selection_sha256,64)&&
 positiveInt(c.level)&&positiveInt(c.active_spec_index)&&positiveInt(c.active_item_set_id)&&
 positiveInt(c.main_socket_group)&&typeof c.effective_skill_name==='string'&&c.effective_skill_name.length>0&&c.effective_skill_name.length<=120&&
 ['main_active_skill','calcs_skill_number','skill_part'].every(k=>optionalInt(c[k]))&&
 ['skill_stage_count','skill_mine_count'].every(k=>optionalNumber(c[k]))&&optionalText(c.skill_part_name)&&
 typeof c.tree_version==='string'&&/^\d+_\d+$/.test(c.tree_version)&&
 Array.isArray(c.flasks)&&c.flasks.length===5&&Array.from(c.flasks).every((f,i)=>f&&f.index===i+1&&
 typeof f.occupied==='boolean'&&(f.occupied?typeof f.active==='boolean'&&typeof f.saved_active==='boolean'&&f.active===f.saved_active:f.active===null&&f.saved_active===null));
function assertComparableSource(reference,trial,fields,sourceCheck){
 const fail=reason=>{throw Error('BASELINE_NOT_COMPARABLE:'+reason);};
 if(reference?.status!=='MEASURED_READ_ONLY'||reference.source!=='real_pinned_headless'||
    !['MEASURED_READ_ONLY','MEASURED_PRIVATE_COPY'].includes(trial?.status)||
    trial.status==='MEASURED_READ_ONLY'&&trial.source!=='real_pinned_headless'||
    !sourceCheck(reference)||!sourceCheck(trial))fail('measurement');
 if(!hex(reference.source_sha256,64)||!hex(trial.source_sha256,64))fail('source_missing');
 if(reference.source_sha256!==trial.source_sha256)fail('source_changed');
 if(!runtimeComplete(reference.measurement_runtime)||!runtimeComplete(trial.measurement_runtime))fail('runtime_missing');
 if(stable(reference.measurement_runtime)!==stable(trial.measurement_runtime))fail('runtime_changed');
 if(!contextComplete(reference.baseline_context)||!contextComplete(trial.baseline_context))fail('context_missing_or_inconsistent');
 if(stable(reference.baseline_context)!==stable(trial.baseline_context))fail('context_changed');
 const a=reference.stats,b=trial.status==='MEASURED_READ_ONLY'?trial.stats:trial.baseline;
 if(!a||!b||!Array.isArray(fields)||!fields.includes('Life')||!Number.isFinite(a.Life)||a.Life<=0||!Number.isFinite(b.Life)||b.Life<=0||
    fields.some(k=>!Object.hasOwn(a,k)||!Object.hasOwn(b,k)))fail('stats_missing');
 assertComparableBaseline(a,b,fields);
}

// File and import provenance are distinct. Never substitute the immutable
// request assertion for the on-disk source invariance required by file trials.
export function assertComparableMeasurements(reference,trial,fields){
 return assertComparableSource(reference,trial,fields,r=>r.source_kind!=='supplied_import'&&r.source_file_unchanged===true);
}
export function assertComparableImportedMeasurements(reference,trial,fields){
 return assertComparableSource(reference,trial,fields,r=>r.source_kind==='supplied_import'&&r.source_payload_unchanged===true&&r.source_saved===false&&r.source_file_unchanged===undefined);
}
