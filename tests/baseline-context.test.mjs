import test from 'node:test';
import assert from 'node:assert/strict';
import {baselineContext,projectBaselineStats,assertComparableBaseline,assertComparableMeasurements,assertComparableImportedMeasurements,sha256,gatewayMeasurementIdentity,measurementRuntime,assertMeasurementRuntimeStable} from '../src/baseline-context.mjs';
import {Lab} from '../src/lab.mjs';
import {mkdtemp,writeFile,readFile,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const state=()=>({info:{level:90},tree:{treeVersion:'3_30',nodes:[1,2]},skills:{mainSocketGroup:1,groups:[{index:1,mainActiveSkill:2,label:'private skill'}]},items:[{slot:'Flask 1',id:3,active:false,savedActive:false,raw:'private raw'}],config:{enemyLevel:84,customMods:'private config'},specs:{specs:[{index:2,active:true,title:'private spec'}]},sets:{itemSets:[{id:3,active:true}]}});
test('baseline context is deterministic, bounded and detects scenario/selection changes',()=>{
 const s=state(),a=baselineContext(s);
 assert.equal(a.active_spec_index,2);assert.equal(a.active_item_set_id,3);assert.equal(a.main_active_skill,2);assert.equal(a.skill_part,null);
 assert.deepEqual(a.flasks[0],{index:1,occupied:true,active:false,saved_active:false});
 assert.equal(a.flasks[1].occupied,null);
 assert.doesNotMatch(JSON.stringify(a),/private/);
 assert.deepEqual(a,baselineContext({...s,config:{customMods:'private config',enemyLevel:84}}));
 assert.notEqual(a.config_sha256,baselineContext({...s,config:{...s.config,enemyLevel:83}}).config_sha256);
 assert.notEqual(a.selection_sha256,baselineContext({...s,items:[{...s.items[0],active:true}]}).selection_sha256);
 assert.equal(baselineContext({...s,specs:{specs:[{index:1,active:true},{index:2,active:true}]}}).active_spec_index,null);
});
test('same strict numeric projection and explicit tolerance',()=>{
 const fields=['Life','TotalDPS','Ward'];
 const a=projectBaselineStats({Life:100,TotalDPS:1000000,Ward:'10'},fields);
 assert.deepEqual(a,{Life:100,TotalDPS:1000000,Ward:null});
 assertComparableBaseline(a,{...a,TotalDPS:1000001},fields);
 assert.throws(()=>assertComparableBaseline(a,{...a,TotalDPS:1000002},fields),/BASELINE_STAT_MISMATCH:TotalDPS/);
 assert.throws(()=>assertComparableBaseline(a,{...a,Ward:0},fields),/BASELINE_STAT_MISMATCH:Ward/);
 assert.throws(()=>projectBaselineStats({Life:'100'},fields),/INVALID_BASELINE_STATS/);
});
test('actual Lab isolates concurrent calls, identifies external changes and unlocks on rejection',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'pob-baseline-unit-')),file=join(dir,'Synthetic.xml');
 const first='<PathOfBuilding/>',second='<PathOfBuilding><Build/></PathOfBuilding>';
 try{
  await writeFile(file,first);
  const lab=new Lab({buildsDir:dir});
  let entered,release;
  const ready=new Promise(r=>entered=r),gate=new Promise(r=>release=r);
  const pending=lab.withRealHeadlessRead('Synthetic.xml',async args=>{entered();await gate;return {xml_length:args.xml.length};});
  await ready;
  try{await assert.rejects(()=>lab.withRealHeadlessRead('Synthetic.xml',async()=>assert.fail('overlap')),/ENGINE_BUSY/);}
  finally{release();}
  const a=await pending;
  assert.equal(a.source_sha256,sha256(first));assert.equal(a.source_file_unchanged,true);
  await assert.rejects(()=>lab.withRealHeadlessRead('Synthetic.xml',async()=>{throw Error('REJECTED');}),/REJECTED/);
  const b=await lab.withRealHeadlessRead('Synthetic.xml',async()=>({}));
  assert.equal(a.source_sha256,b.source_sha256);
  await assert.rejects(()=>lab.withRealHeadlessRead('Synthetic.xml',async()=>{await writeFile(file,second);return {};}),/SOURCE_CHANGED_DURING_INSPECTION/);
  const next=await lab.withRealHeadlessRead('Synthetic.xml',async()=>({}));
  assert.equal(next.source_sha256,sha256(second));assert.notEqual(next.source_sha256,a.source_sha256);
  assert.equal(await readFile(file,'utf8'),second);assert.equal(lab.busy,false);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('actual engine selection metadata and quarantine on uncertain close',async()=>{
 const s=state();
 const observed=baselineContext({...s,skills:{...s.skills,effectiveMainSkill:{name:'Blight',part:2,partName:'Second part',stageCount:20,mineCount:NaN}}});
 assert.equal(observed.skill_part,2);assert.equal(observed.effective_skill_name,'Blight');assert.equal(observed.skill_stage_count,20);assert.equal(observed.skill_mine_count,null);
 assert.notEqual(observed.selection_sha256,baselineContext(s).selection_sha256);
 const dir=await mkdtemp(join(tmpdir(),'pob-close-quarantine-'));
 try{
  const file=join(dir,'Synthetic.xml');await writeFile(file,'<PathOfBuilding/>');
  const lab=new Lab({buildsDir:dir,readOnlyBridge:true});
  let retained;
  try{
   await assert.rejects(()=>lab.withRealHeadlessRead('Synthetic.xml',async args=>{retained=args.scratchDir;throw Error('BRIDGE_CLOSE_TIMEOUT');}),/BRIDGE_CLOSE_TIMEOUT/);
   assert.equal(lab.status().status,'ENGINE_QUARANTINED');assert.equal(lab.status().can_simulate,false);
   await assert.rejects(()=>lab.withRealHeadlessRead('Synthetic.xml',async()=>assert.fail('engine reopened')),/ENGINE_QUARANTINED/);
   assert.equal(await readFile(file,'utf8'),'<PathOfBuilding/>');
   assert.equal(await readFile(join(retained,'source.xml'),'utf8'),'<PathOfBuilding/>');
   assert.ok(!JSON.stringify(lab.status()).includes(retained));
  }finally{
   // Synthetic exception only; no child exists. Production must not remove
   // retained scratch until the owner has independently confirmed termination.
   if(retained)await rm(retained,{recursive:true,force:true});
  }
 }finally{await rm(dir,{recursive:true,force:true});}
});


test('measurement fingerprint detects actual executable and adapter changes without paths',async()=>{
 const root=await mkdtemp(join(tmpdir(),'pob-runtime-fingerprint-'));
 try{
  const services=join(root,'build','services');await mkdir(services,{recursive:true});
  const adapterPath=join(root,'adapter.lua'),compatLoader=join(root,'loader.lua'),pobCmd=join(root,'engine.bin');
  for(const file of [adapterPath,compatLoader,pobCmd,join(root,'pob_ops.lua'),join(root,'pob_compat.lua'),join(services,'statWeights.js')])await writeFile(file,'synthetic');
  const config={upstreamRoot:root,compatLoader,pobCmd};
  const a=await measurementRuntime(config,adapterPath);
  const gateway=await gatewayMeasurementIdentity();
  assert.deepEqual(gateway.declared_pins,a.declared_pins);
  assert.equal(gateway.gateway_measurement_sha256,a.gateway_measurement_sha256);
  assertMeasurementRuntimeStable(a,await measurementRuntime(config,adapterPath));
  assert.ok(!JSON.stringify(a).includes(root));
  await writeFile(pobCmd,'modified binary');
  const b=await measurementRuntime(config,adapterPath);
  assert.throws(()=>assertMeasurementRuntimeStable(a,b),/MEASUREMENT_RUNTIME_CHANGED/);
  await writeFile(adapterPath,'modified adapter');
  assert.throws(()=>assertMeasurementRuntimeStable(b,{...b,bridge_adapter_sha256:'0'.repeat(64)}),/MEASUREMENT_RUNTIME_CHANGED/);
  assert.notEqual((await measurementRuntime(config,adapterPath)).bridge_adapter_sha256,b.bridge_adapter_sha256);
  await writeFile(pobCmd,'');
  await assert.rejects(measurementRuntime(config,adapterPath),/MEASUREMENT_RUNTIME_INVALID/);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('config digest distinguishes active config set, placeholder and named custom modifier state without leaking contents',()=>{
 const s=state(),config={...s.config,_pobLabConfigSetId:2,_pobLabPlaceholders:{enemyLevel:84},_pobLabCustomGroups:[{title:'PRIVATE TITLE',enabled:true,text:'PRIVATE MOD'}]};
 const a=baselineContext({...s,config});
 assert.doesNotMatch(JSON.stringify(a),/PRIVATE/);
 for(const candidate of [
   {...config,_pobLabConfigSetId:3},
   {...config,_pobLabPlaceholders:{enemyLevel:83}},
   {...config,_pobLabCustomGroups:[{...config._pobLabCustomGroups[0],enabled:false}]},
   {...config,_pobLabCustomGroups:[{...config._pobLabCustomGroups[0],text:'PRIVATE OTHER MOD'}]}
 ])assert.notEqual(baselineContext({...s,config:candidate}).config_sha256,a.config_sha256);
});

test('comparison gate requires matching source, selected runtime, complete context and numeric baseline',()=>{
 const s=state();
 const context=baselineContext({...s,skills:{...s.skills,effectiveMainSkill:{name:'Synthetic'}},items:[...s.items,...[2,3,4,5].map(i=>({slot:'Flask '+i,id:0}))]});
 const runtime={declared_pins:Object.fromEntries(['pob_engine','pob_mcp','luajit'].map(k=>[k,'a'.repeat(40)])),gateway_measurement_sha256:'b'.repeat(64),bridge_adapter_sha256:'c'.repeat(64),node:'v22.16.0',platform:'linux',attestation:'DECLARED_PINS_AND_SELECTED_FILE_DIGESTS_NOT_FULL_RUNTIME_ATTESTATION'};
 const a={status:'MEASURED_READ_ONLY',source:'real_pinned_headless',source_file_unchanged:true,source_sha256:'d'.repeat(64),measurement_runtime:runtime,baseline_context:context,stats:{Life:100,TotalDPS:200,Ward:null}};
 const trial={...structuredClone(a),status:'MEASURED_PRIVATE_COPY',baseline:{...a.stats},candidate:{Life:9000,TotalDPS:9000,Ward:2}};
 delete trial.stats;
 const fields=['Life','TotalDPS','Ward'];
 assert.doesNotThrow(()=>assertComparableMeasurements(a,trial,fields));
 assert.doesNotThrow(()=>assertComparableMeasurements(a,structuredClone(a),fields));
 for(const [reason,mutate] of [
  ['measurement',x=>x.status='REJECTED_UNPARSED_ITEM'],['measurement',x=>x.source_file_unchanged=false],
  ['source_missing',x=>delete x.source_sha256],['source_changed',x=>x.source_sha256='e'.repeat(64)],
  ['runtime_missing',x=>delete x.measurement_runtime.declared_pins.luajit],['runtime_changed',x=>x.measurement_runtime.bridge_adapter_sha256='f'.repeat(64)],
  ['context_missing_or_inconsistent',x=>x.baseline_context.active_spec_index=null],
  ['context_missing_or_inconsistent',x=>delete x.baseline_context.skill_part],
  ['context_missing_or_inconsistent',x=>x.baseline_context.skill_stage_count='20'],
  ['context_missing_or_inconsistent',x=>x.baseline_context.flasks[0].saved_active=true],
  ['context_missing_or_inconsistent',x=>delete x.baseline_context.flasks[0]],
  ['context_changed',x=>x.baseline_context.config_sha256='f'.repeat(64)],
  ['context_changed',x=>x.baseline_context.selection_sha256='f'.repeat(64)],
  ['stats_missing',x=>delete x.baseline.Ward],['stats_missing',x=>x.baseline.Life=0]
 ]){
  const b=structuredClone(trial);mutate(b);
  assert.throws(()=>assertComparableMeasurements(a,b,fields),e=>e.message==='BASELINE_NOT_COMPARABLE:'+reason);
 }
 const b=structuredClone(trial);b.baseline.TotalDPS=201;
 assert.throws(()=>assertComparableMeasurements(a,b,fields),/^Error: BASELINE_STAT_MISMATCH:TotalDPS$/);
 b.baseline.TotalDPS=200;b.baseline.Ward=0;
 assert.throws(()=>assertComparableMeasurements(a,b,fields),/^Error: BASELINE_STAT_MISMATCH:Ward$/);
 // Same complete measurements, but distinct and non-interchangeable source proof.
 const imported=x=>{const r=structuredClone(x);delete r.source_file_unchanged;return {...r,source_kind:'supplied_import',source_payload_unchanged:true,source_saved:false};};
 const ia=imported(a),it=imported(trial);
 assert.doesNotThrow(()=>assertComparableImportedMeasurements(ia,it,fields));
 assert.doesNotThrow(()=>assertComparableImportedMeasurements(ia,structuredClone(ia),fields));
 assert.throws(()=>assertComparableMeasurements(ia,it,fields),/BASELINE_NOT_COMPARABLE:measurement/);
 assert.throws(()=>assertComparableImportedMeasurements(ia,trial,fields),/BASELINE_NOT_COMPARABLE:measurement/);
 for(const [reason,mutate] of [
  ['measurement',r=>r.source_payload_unchanged=false],
  ['measurement',r=>r.source_saved=true],
  ['measurement',r=>r.source_file_unchanged=true],
  ['source_changed',r=>r.source_sha256='e'.repeat(64)],
  ['runtime_missing',r=>delete r.measurement_runtime.declared_pins.luajit],
  ['context_missing_or_inconsistent',r=>delete r.baseline_context.flasks[0]],
  ['context_changed',r=>r.baseline_context.config_sha256='f'.repeat(64)],
  ['stats_missing',r=>delete r.baseline.Ward]
 ]){
  const changed=structuredClone(it);mutate(changed);
  assert.throws(()=>assertComparableImportedMeasurements(ia,changed,fields),e=>e.message==='BASELINE_NOT_COMPARABLE:'+reason);
 }
 const numeric=structuredClone(it);numeric.baseline.TotalDPS=201;
 assert.throws(()=>assertComparableImportedMeasurements(ia,numeric,fields),/^Error: BASELINE_STAT_MISMATCH:TotalDPS$/);
});
