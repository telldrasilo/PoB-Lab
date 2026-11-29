// Real integration with upstream synthetic geared fixture. No personal builds.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import http from 'node:http';
import {createHandler} from '../src/server.mjs';
import {verifyImportRpc} from './import-rpc-smoke.mjs';
import {pathToFileURL} from 'node:url';
import {prepareAdapter} from '../src/adapter.mjs';
import {pinnedBridgeEnvironment} from '../src/child-env.mjs';
import {simulatePinnedXml,validateExperiment} from '../src/simulation.mjs';
import {inspectPinnedXml,numericFields} from '../src/read-engine.mjs';
import {assertComparableBaseline,assertComparableMeasurements,projectBaselineStats} from '../src/baseline-context.mjs';
import {PinnedTransport} from '../src/pinned-transport.mjs';
import {assertUnrelatedEquipmentUnchanged} from '../src/measurement.mjs';
import {assertReimportParity,reimportSnapshot} from '../src/export-parity.mjs';
import {Lab} from '../src/lab.mjs';
import {measureCandidateBatch,measureDefensiveStress} from '../src/optimizer-batch.mjs';
import {DEFAULT_VARIANT_WORKSPACE} from '../src/variant-store.mjs';
import {SCHEMA2_NUMERIC_FIELDS} from '../src/variant-provenance.mjs';
const upstreamRoot=process.cwd();
const fixture=resolve('tests/fixtures/occ-vortex.xml');
const bytes=await readFile(fixture);
const digest=b=>createHash('sha256').update(b).digest('hex');
const dir=await mkdtemp(join(tmpdir(),'pob-item-acceptance-'));
const config={upstreamRoot,pobPath:process.env.POB_PATH,pobCmd:process.env.POB_CMD,compatLoader:process.env.LUA_INIT?.replace(/^@/,'')};
const item=['Rarity: RARE','Smoke Jacket','Quilted Jacket','Item Level: 84','Quality: 20','LevelReq: 72','Implicits: 0','+500 to maximum Life','+50% to Cold Resistance','+50% to Lightning Resistance'].join('\n');
const call=changes=>simulatePinnedXml({xml:bytes.toString('utf8'),config,scratchDir:dir,changes});
try {
 // Prove the suspected cause with a real no-op serialization before any edit.
 // Only synthetic public fixture; no raw item text or private data in logs.
 const probeDir=await mkdtemp(join(dir,'save-normalization-'));
 const probe=new PinnedTransport({config,adapterPath:await prepareAdapter(upstreamRoot,probeDir),scratchDir:probeDir});
 try{
  await probe.start();await probe.loadBuildXml(bytes.toString('utf8'),'Public serialization fixture');
  const beforeStats=await probe.getStats(numericFields),beforeItems=await probe.getItems();
  // Verify the new projection against the unfiltered real-engine numeric output.
  // A named but unavailable stat must remain null, never fabricated as zero.
  const all=await probe.exportFullStats();
  const projected=projectBaselineStats(beforeStats,numericFields);
  for(const k of ['FireResistTotal','ColdResistTotal','LightningResistTotal','ChaosResistTotal',
    'FireResistOverCap','ColdResistOverCap','LightningResistOverCap','ChaosResistOverCap',
    'MissingFireResist','MissingColdResist','MissingLightningResist','MissingChaosResist',
    'EvadeChance','EffectiveSpellSuppressionChance','SpellSuppressionEffect','SpellSuppressionChanceOverCap',
    'LifeRecoup','ManaRecoup','EnergyShieldRecoup','EnergyShieldRecharge']){
   assert.equal(projected[k],Number.isFinite(all[k])?all[k]:null,k);
  }
  for(const elem of ['Fire','Cold','Lightning','Chaos']){
   assert.ok(Number.isFinite(projected[elem+'ResistTotal']),elem+' total resistance absent');
   assert.ok(projected[elem+'ResistOverCap']>=0&&projected[elem+'ResistOverCap']!==null);
   assert.ok(projected['Missing'+elem+'Resist']>=0&&projected['Missing'+elem+'Resist']!==null);
  }
  for(const k of ['EvadeChance','EffectiveSpellSuppressionChance','SpellSuppressionEffect'])
   assert.ok(Number.isFinite(projected[k]),k+' absent');
  console.log('REAL_DEFENSIVE_METRIC_PROJECTION_PASSED');
  await probe.exportBuildXml();
  const afterStats=await probe.getStats(numericFields),afterItems=await probe.getItems();
  const rawDrift=beforeItems.filter(a=>Number(a.id)>0&&afterItems.some(b=>b.slot===a.slot&&b.id===a.id&&b.raw!==a.raw)).length;
  console.log('REAL_SAVE_RAW_REPRESENTATION_DRIFT_COUNT:'+rawDrift);
  assert.ok(rawDrift>0,'Expected actual imported raw serialization drift');
  assertUnrelatedEquipmentUnchanged(beforeItems,afterItems,null);
  assertComparableBaseline(projectBaselineStats(beforeStats,numericFields),projectBaselineStats(afterStats,numericFields),numericFields);
  console.log('REAL_SAVE_CANONICAL_EQUIPMENT_AND_NUMERIC_PARITY_PASSED');
 }finally{await probe.stop();}
 // Source-backed #31 regression: named config blocks are applied even
 // though upstream get_config previously returned only the scalar input.
 const fixtureXml=bytes.toString('utf8'),configMarker='</Config>';
 assert.equal(fixtureXml.split(configMarker).length,2);
 const makeConfig=enabled=>fixtureXml.replace(configMarker,'<CustomModifierBlock title="Synthetic private config group" enabled="'+enabled+'">+100 to maximum Life</CustomModifierBlock>'+configMarker);
 const disabled=await inspectPinnedXml({xml:makeConfig(false),sourceName:'public-config.xml',config,scratchDir:dir});
 const enabled=await inspectPinnedXml({xml:makeConfig(true),sourceName:'public-config.xml',config,scratchDir:dir});
 assert.ok(enabled.stats.Life>disabled.stats.Life);
 assert.notEqual(enabled.baseline_context.config_sha256,disabled.baseline_context.config_sha256);
 const configTrial=await simulatePinnedXml({xml:makeConfig(true),config,scratchDir:dir,changes:[{type:'set_level',level:50}],captureXml:true});
 assert.deepEqual(configTrial.baseline_context,enabled.baseline_context);
 assertComparableBaseline(enabled.stats,configTrial.baseline,numericFields);
 assert.equal(configTrial.export_verification.status,'REIMPORT_VERIFIED_INDEPENDENT_HEADLESS');
 const configRoundtrip=await inspectPinnedXml({xml:configTrial._internal_export_xml,sourceName:'public-config.xml',config,scratchDir:dir});
 assert.equal(configRoundtrip.baseline_context.config_sha256,configTrial.candidate_context.config_sha256);
 for(const response of [disabled,enabled,configRoundtrip])assert.doesNotMatch(JSON.stringify(response),/Synthetic private config group|_pobLabCustomGroups|_pobLabPlaceholders/);
 console.log('REAL_NAMED_CONFIG_GROUP_BASELINE_AND_REIMPORT_PASSED');
 // ConfigOptions.enemyIsBoss resets enemyCritChance to the computed
 // default; saved placeholder text alone is not effective configuration.
 const makeCritPlaceholder=value=>fixtureXml.replace(configMarker,'<Placeholder name="enemyCritChance" number="'+value+'"/>'+configMarker);
 const lowCrit=await inspectPinnedXml({xml:makeCritPlaceholder(0),sourceName:'public-placeholder.xml',config,scratchDir:dir,query:{stat_fields:['EnemyCritChance']}});
 const highCrit=await inspectPinnedXml({xml:makeCritPlaceholder(100),sourceName:'public-placeholder.xml',config,scratchDir:dir,query:{stat_fields:['EnemyCritChance']}});
 assert.ok(Number.isFinite(lowCrit.research.stats.EnemyCritChance));
 assert.equal(lowCrit.research.stats.EnemyCritChance,highCrit.research.stats.EnemyCritChance);
 assert.equal(lowCrit.baseline_context.config_sha256,highCrit.baseline_context.config_sha256);
 assertComparableBaseline(lowCrit.stats,highCrit.stats,numericFields);
 console.log('REAL_ENGINE_RESET_PLACEHOLDER_EQUIVALENCE_PASSED');
 // conditionShockEffect has a numeric apply callback and is not reset by
 // boss configuration. BuildModList uses its numeric placeholder when the
 // explicit input is absent. Verify real output as well as digest divergence.
 const makeShock=value=>fixtureXml.replace(configMarker,'<Input name="conditionEnemyShocked" boolean="true"/><Placeholder name="conditionShockEffect" number="'+value+'"/>'+configMarker);
 const lowShock=await inspectPinnedXml({xml:makeShock(10),sourceName:'public-placeholder.xml',config,scratchDir:dir});
 const highShock=await inspectPinnedXml({xml:makeShock(50),sourceName:'public-placeholder.xml',config,scratchDir:dir});
 assert.notEqual(lowShock.baseline_context.config_sha256,highShock.baseline_context.config_sha256);
 assert.ok(Number.isFinite(lowShock.stats.TotalDPS)&&Number.isFinite(highShock.stats.TotalDPS)&&highShock.stats.TotalDPS>lowShock.stats.TotalDPS);
 const shockRoundtrip=await simulatePinnedXml({xml:makeShock(50),config,scratchDir:dir,changes:[{type:'set_level',level:50}],captureXml:true});
 assertComparableBaseline(highShock.stats,shockRoundtrip.baseline,numericFields);
 assert.deepEqual(highShock.baseline_context,shockRoundtrip.baseline_context);
 assert.equal(shockRoundtrip.export_verification.status,'REIMPORT_VERIFIED_INDEPENDENT_HEADLESS');
 console.log('REAL_NUMERIC_CONFIG_PLACEHOLDER_FINGERPRINT_PASSED');
 const result=await simulatePinnedXml({xml:bytes.toString('utf8'),config,scratchDir:dir,changes:[{type:'equip_item',slot:'Body Armour',item_text:item}],captureXml:true});
 assert.equal(result.export_verification.status,'REIMPORT_VERIFIED_INDEPENDENT_HEADLESS');
 assert.ok(result.export_verification.checked.includes('canonical_equipped_item_digests'));
 assert.equal(result.status,'MEASURED_PRIVATE_COPY');
 assert.ok(result.candidate.Life>result.baseline.Life,'Life must increase');
 assert.ok(result.candidate.TotalEHP>result.baseline.TotalEHP,'EHP must increase');
 assert.equal(result.evidence[0].name,'Smoke Jacket, Quilted Jacket');
 assert.equal(result.evidence[0].base,'Quilted Jacket');
 console.log('REAL_ITEM_DELTA: '+JSON.stringify({life:[result.baseline.Life,result.candidate.Life],ehp:[result.baseline.TotalEHP,result.candidate.TotalEHP]}));
 // Real fresh-engine negative: same item ID/name/base, different modifier.
 // Compare the actual engine snapshots, not manually fabricated item fields.
 const modDir=await mkdtemp(join(dir,'canonical-item-reimport-'));
 const modProbe=new PinnedTransport({config,adapterPath:await prepareAdapter(upstreamRoot,modDir),scratchDir:modDir});
 try{
  const xml=result._internal_export_xml;
  assert.equal(xml.split('+500 to maximum Life').length,2);
  const changed=xml.replace('+500 to maximum Life','+501 to maximum Life');
  const read=async source=>{
   await modProbe.loadBuildXml(source,'Public canonical modifier fixture');
   return reimportSnapshot(modProbe,{info:await modProbe.getBuildInfo(),tree:await modProbe.getTree(),items:await modProbe.getItems(),skills:await modProbe.getSkills(),config:await modProbe.getConfig(),stats:projectBaselineStats(await modProbe.getStats(numericFields),numericFields)});
  };
  await modProbe.start();
  const original=await read(xml),altered=await read(changed);
  const index=original.items.findIndex(i=>i.slot==='Body Armour');
  assert.ok(index>=0);
  for(const k of ['id','name','baseName'])assert.equal(original.items[index][k],altered.items[index][k]);
  assert.throws(()=>assertReimportParity(original,altered),e=>e.message==='EXPORT_REIMPORT_MISMATCH:items:'+index+':canonical_sha256');
  console.log('REAL_REIMPORT_SAME_ITEM_ID_CHANGED_MODIFIER_REJECTED');
 }finally{await modProbe.stop();}
 // Empty Ring 1 in the synthetic fixture, then replace Ring 2 only.
 const emptyRing=bytes.toString('utf8').replace(/(<Slot name="Ring 1" itemId=")\d+("\/>)/g,(_m,a,b)=>a+'0'+b);
 assert.notEqual(emptyRing,bytes.toString('utf8'));
 const ring=['Rarity: RARE','Smoke Ring','Ruby Ring','Item Level: 84','Implicits: 0','+50 to maximum Life'].join('\n');
 // Historical upstream negative case, run on the exact original bridge
 // in a separate synthetic process; never expose add_item_text publicly.
 const negativeDir=await mkdtemp(join(dir,'upstream-negative-slot-'));
 const {PoBLuaApiClient:NegativeClient}=await import(pathToFileURL(join(upstreamRoot,'build','pobLuaBridge.js')).href);
 const negative=new NegativeClient({cwd:config.pobPath,cmd:config.pobCmd,args:[join(upstreamRoot,'lua','vanilla_stdio_bridge.lua')],env:pinnedBridgeEnvironment({scratchDir:negativeDir,compatLoader:config.compatLoader}),timeoutMs:90000});
 try{
  await negative.start();
  await negative.loadBuildXml(emptyRing,'Public invalid-slot fixture');
  const legacyText="Rarity: Unique\nKaom's Sign\nIron Ring\n--------\nItem Level: 83\n";
  const before=await negative.getItems();
  assert.equal(Number(before.find(i=>i.slot==='Ring 1')?.id),0);
  const beforeXml=await negative.exportBuildXml();
  let addedId;
  await assert.rejects(()=>negative.addItem(legacyText,'Not A Slot'),e=>{
   const m=/unknown slot.*item was added to the build as id (\d+) but NOT equipped/i.exec(e.message);
   if(!m)return false;
   addedId=Number(m[1]);return addedId>0;
  });
  const after=await negative.getItems(),afterXml=await negative.exportBuildXml();
  assert.ok(!beforeXml.includes('<Item id="'+addedId+'"'));
  assert.ok(afterXml.includes('<Item id="'+addedId+'"'));
  assert.equal(Number(after.find(i=>i.slot==='Ring 1')?.id),addedId,'Upstream auto-equips despite the negative result');
  console.log('REAL_UPSTREAM_UNKNOWN_SLOT_PARTIAL_INSERT_AND_AUTOEQUIP_REPRODUCED');
  assert.throws(()=>validateExperiment([{type:'equip_item',slot:'Not A Slot',item_text:legacyText}]),/CHANGE_NOT_ALLOWED/);
  await assert.rejects(()=>simulatePinnedXml({xml:emptyRing,config,scratchDir:dir,changes:[{type:'equip_item',slot:'Not A Slot',item_text:legacyText}]}),/CHANGE_NOT_ALLOWED/);
  assert.equal(digest(await readFile(fixture)),digest(bytes));
  console.log('REAL_PROJECT_UNKNOWN_SLOT_REJECTED_BEFORE_ENGINE_PASSED');
 }finally{await negative.stop();}
 const ringTrial=await simulatePinnedXml({xml:emptyRing,config,scratchDir:dir,changes:[{type:'equip_item',slot:'Ring 2',item_text:ring}]});
 assert.equal(ringTrial.status,'MEASURED_PRIVATE_COPY');
 assert.deepEqual(ringTrial.changed_slots,['Ring 2']);
 await assert.rejects(()=>call([{type:'equip_item',slot:'Ring 2',item_text:item}]),/ITEM_SLOT_INCOMPATIBLE/);
 console.log('REAL_EXACT_EQUIP_SLOT_AND_INCOMPATIBLE_ITEM_PASSED');
 // Two items with identical name/base but different explicit rolls must
 // remain distinct through the canonical readback and fresh reimport.
 const changedRoll=await simulatePinnedXml({xml:bytes.toString('utf8'),config,scratchDir:dir,changes:[{type:'equip_item',slot:'Body Armour',item_text:item.replace('+500 to maximum Life','+501 to maximum Life')}],captureXml:true});
 assert.equal(changedRoll.evidence[0].name,result.evidence[0].name);
 assert.equal(changedRoll.evidence[0].base,result.evidence[0].base);
 assert.ok(changedRoll.candidate.Life>result.candidate.Life);
 assert.equal(changedRoll.export_verification.status,'REIMPORT_VERIFIED_INDEPENDENT_HEADLESS');
 assert.ok(changedRoll._internal_export_xml.includes('+501 to maximum Life'));
 console.log('REAL_EXACT_REQUESTED_ITEM_MODIFIER_READBACK_PASSED');
 const multi=await call([{type:'equip_item',slot:'Body Armour',item_text:item},{type:'set_level',level:50}]);
 assert.equal(multi.evidence.length,2);
 assert.equal(multi.evidence[1].level,50);
 const invalid=await call([{type:'equip_item',slot:'Body Armour',item_text:item+'\nUtterly Made Up Modifier of Doom'}]);
 assert.equal(invalid.status,'REJECTED_UNPARSED_ITEM');
 assert.ok(invalid.unparsed.some(s=>s.includes('Utterly Made Up')));
 const granite=['Rarity: NORMAL','Granite Flask','Item Level: 84','Implicits: 0'].join('\n');
 const off=await call([{type:'equip_item',slot:'Flask 2',item_text:granite},{type:'set_flask_active',index:2,active:false}]);
 const on=await call([{type:'equip_item',slot:'Flask 2',item_text:granite},{type:'set_flask_active',index:2,active:true}]);
 assert.ok(on.candidate.Armour>off.candidate.Armour,'Granite activation must change actual Armour');
 assert.equal(on.evidence[1].savedActive,true);
 assert.equal(on.evidence[1].active,true);
 // Public fixture already has an active Quicksilver in slot 4. Two copies of
 // the same utility flask do not stack. Toggle the existing one instead.
 const qoff=await call([{type:'set_flask_active',index:4,active:false}]);
 const qon=await call([{type:'set_flask_active',index:4,active:true}]);
 console.log('FLASK_PROBE: '+JSON.stringify({armour:[off.candidate.Armour,on.candidate.Armour],movement:[qoff.candidate.EffectiveMovementSpeedMod,qon.candidate.EffectiveMovementSpeedMod]}));
 assert.ok(qon.candidate.EffectiveMovementSpeedMod>qoff.candidate.EffectiveMovementSpeedMod,'Quicksilver activation must change movement speed');
 assert.deepEqual(on.baseline,off.baseline);
 console.log('REAL_FLASK_DELTA: '+JSON.stringify({armour:[off.candidate.Armour,on.candidate.Armour],movement:[qoff.candidate.EffectiveMovementSpeedMod,qon.candidate.EffectiveMovementSpeedMod]}));
 const jade=['Rarity: NORMAL','Jade Flask','Item Level: 84','Implicits: 0'].join('\n');
 const jadeOff=await call([{type:'equip_item',slot:'Flask 3',item_text:jade},{type:'set_flask_active',index:3,active:false}]);
 const jadeOn=await call([{type:'equip_item',slot:'Flask 3',item_text:jade},{type:'set_flask_active',index:3,active:true}]);
 assert.ok(jadeOn.candidate.Evasion>jadeOff.candidate.Evasion,'Jade must change actual Evasion');
 assert.equal(jadeOn.evidence[1].active,true);assert.equal(jadeOff.evidence[1].active,false);
 assert.equal(jadeOn.evidence[1].savedActive,true);assert.equal(jadeOff.evidence[1].savedActive,false);
 console.log('REAL_JADE_FLASK_DELTA: '+JSON.stringify({evasion:[jadeOff.candidate.Evasion,jadeOn.candidate.Evasion]}));
 const boss=await call([{type:'set_config',key:'enemyIsBoss',value:'Uber'}]);
 assert.equal(boss.scenario_after.enemyIsBoss,'Uber');
 const gem=await call([{type:'set_gem_level',groupIndex:1,gemIndex:1,level:1},{type:'set_gem_quality',groupIndex:1,gemIndex:1,quality:10}]);
 assert.equal(gem.evidence[0].level,1);
 assert.equal(gem.evidence[1].quality,10);
 console.log('REAL_CONFIG_GEM_READBACK_PASSED');
 const first=await inspectPinnedXml({xml:bytes.toString('utf8'),sourceName:'public-fixture.xml',config,scratchDir:dir});
 for(const measured of [result,multi,off,on,qoff,qon,jadeOff,jadeOn,boss,gem]){
  assertComparableBaseline(first.stats,measured.baseline,numericFields);
  assert.deepEqual(measured.baseline_context,first.baseline_context);
  assert.deepEqual(measured.measurement_runtime,first.measurement_runtime);
 }
 console.log('REAL_INSPECT_SIMULATE_BASELINE_COMPARABLE');
 const activeSpec=first.specs.find(s=>s.active);
 const activeSet=first.itemSets.find(s=>s.active);
 if(activeSpec){
   const sameSpec=await call([{type:'select_spec',index:activeSpec.index}]);
   assert.equal(sameSpec.evidence[0].index,activeSpec.index);
 }
 if(activeSet){
   const sameSet=await call([{type:'select_item_set',id:activeSet.id}]);
   assert.equal(sameSet.evidence[0].id,activeSet.id);
 }
 console.log('REAL_SPEC_ITEM_SET_SWITCH_PASSED');
 // Use only an effect offered by the live pinned PoB engine.
 const allocatedMastery=first.masteryOptions.find(m=>Number.isInteger(m.nodeId)&&m.availableEffects.some(e=>Number.isInteger(e.effectId)&&e.effectId>0));
 if(allocatedMastery){
   const choice=allocatedMastery.availableEffects.find(e=>Number.isInteger(e.effectId)&&e.effectId>0);
   const mastery=await call([{type:'set_mastery_effect',nodeId:allocatedMastery.nodeId,effectId:choice.effectId}]);
   assert.equal(mastery.evidence[0].effectId,choice.effectId);
   assert.deepEqual(mastery.tree_diff.added,[]);
   assert.deepEqual(mastery.tree_diff.removed,[]);
   console.log('REAL_MASTERY_EFFECT_READBACK_PASSED');
 }else console.log('REAL_MASTERY_EFFECT_NO_ALLOCATED_FIXTURE_MASTERY');

 const inspection=await inspectPinnedXml({xml:bytes.toString('utf8'),sourceName:'public-fixture.xml',config,scratchDir:dir,query:{stat_fields:['Life','ThisStatDoesNotExist'],node_search:{keyword:'life',limit:10},ailments:true,timeless_jewels:true}});
 assert.equal(inspection.research.stats.Life,inspection.stats.Life);
 assert.equal(inspection.research.stats.ThisStatDoesNotExist,null);
 assert.ok(inspection.research.nodes.length>0&&inspection.research.nodes.length<=10);
 assert.ok(Array.isArray(inspection.research.ailments));
 assert.equal(typeof inspection.research.timeless.zlib,'boolean');
 assert.equal(typeof inspection.ascendancies.secondary.selected,'boolean');
 assert.equal(typeof inspection.ascendancies.secondary.name,'string');
 assert.ok(Number.isInteger(inspection.ascendancies.secondary.id));
 assert.ok(Array.isArray(inspection.ascendancies.available));
 assert.ok(inspection.ascendancies.available.every(a=>Number.isInteger(a.id)&&typeof a.name==='string'));
 if(inspection.ascendancies.available.length===0)console.log('BLOODLINE_CATALOG_UNAVAILABLE_FOR_LOADED_TREE');
 else console.log('BLOODLINE_CATALOG_AVAILABLE: '+inspection.ascendancies.available.length);
 console.log('REAL_SECONDARY_ASCENDANCY: '+JSON.stringify(inspection.ascendancies));
 console.log('REAL_RESEARCH_QUERY_PASSED');
 const weights=await inspectPinnedXml({xml:bytes.toString('utf8'),sourceName:'public-fixture.xml',config,scratchDir:dir,query:{stat_weights:{probes:['life-flat','inc-spell']}}});
 const w=weights.research.stat_weights;
 assert.equal(w.status,'MEASURED');
 assert.equal(w.probes.length,2);
 const life=w.probes.find(p=>p.id==='life-flat');
 assert.equal(life.status,'MEASURED');
 assert.ok(life.percent_change.Life>0);
 console.log('REAL_STAT_WEIGHTS: '+JSON.stringify({slot:w.slot,life:life.percent_change.Life}));

 assert.equal(digest(await readFile(fixture)),digest(bytes));
 const exported=await simulatePinnedXml({xml:bytes.toString('utf8'),config,scratchDir:dir,changes:[{type:'set_level',level:50}],captureXml:true});
 assert.equal(exported.export_verification.status,'REIMPORT_VERIFIED_INDEPENDENT_HEADLESS');
 assert.ok(exported._internal_export_xml.includes('<PathOfBuilding'));
 assert.equal(exported.evidence[0].level,50);
 console.log('REAL_EXPORT_REIMPORT_VERIFIED');
 // Exercise real activation flags in both directions through independent XML reload.
 for(const active of [false,true]){
   const roundtrip=await simulatePinnedXml({xml:bytes.toString('utf8'),config,scratchDir:dir,changes:[{type:'set_flask_active',index:4,active}],captureXml:true});
   assert.equal(roundtrip.export_verification.status,'REIMPORT_VERIFIED_INDEPENDENT_HEADLESS');
   assert.equal(roundtrip.evidence[0].active,active);
   assert.equal(roundtrip.evidence[0].savedActive,active);
   assert.equal(roundtrip.candidate.EffectiveMovementSpeedMod,(active?qon:qoff).candidate.EffectiveMovementSpeedMod);
 }
 console.log('REAL_FLASK_EXPORT_BOTH_STATES_VERIFIED');
 // Private-only P1 acceptance: a real independently verified candidate is
 // written outside Builds, with no raw XML or filesystem path in the result.
 const isolatedBuilds=join(dir,'private-fixture-builds');
 await mkdir(isolatedBuilds);
 const isolatedSource=join(isolatedBuilds,'Synthetic.xml');
 await writeFile(isolatedSource,bytes,{flag:'wx'});
 const lab=new Lab({...config,buildsDir:isolatedBuilds,experimentsEnabled:true,privateVariantsEnabled:true,readOnlyBridge:true});
 // Offline import using the actual public fixture, without creating a Builds entry.
 const importLab=new Lab({...config,buildsDir:isolatedBuilds,readOnlyBridge:true,importsEnabled:true,experimentsEnabled:true});
 const token='synthetic-only-import-rpc-test-token';
 const server=http.createServer(createHandler({lab:importLab,token,importsEnabled:true,experimentsEnabled:true,allowedOrigin:'https://chatgpt.com'}));
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 let imported;
 try{
  ({imported}=await verifyImportRpc({port:server.address().port,token,bytes}));
 }finally{await new Promise(resolve=>server.close(resolve));}
 assert.equal(digest(await readFile(isolatedSource)),digest(bytes));
 console.log('REAL_OFFLINE_IMPORT_AND_ISOLATED_EXPERIMENT_PASSED');
 console.log('REAL_AUTHENTICATED_MCP_IMPORT_RPC_PASSED');
 const callerQuery={stat_fields:['Life','MissingFireResist','EffectiveSpellSuppressionChance']};
 const pendingInspection=lab.inspect('Synthetic.xml',callerQuery);
 callerQuery.stat_fields[0]='ThisStatDoesNotExist';
 const labFirst=await pendingInspection;
 assert.equal(labFirst.research.stats.Life,labFirst.stats.Life);
 assertComparableBaseline(imported.stats,labFirst.stats,numericFields);
 assert.deepEqual(imported.baseline_context,labFirst.baseline_context);
 assert.equal(labFirst.research.stats.MissingFireResist,labFirst.stats.MissingFireResist);
 assert.equal(labFirst.research.stats.EffectiveSpellSuppressionChance,labFirst.stats.EffectiveSpellSuppressionChance);
 assert.equal(Object.hasOwn(labFirst.research.stats,'ThisStatDoesNotExist'),false);
 console.log('REAL_INSPECTION_QUERY_SNAPSHOT_PASSED');
 const requested=[{type:'set_level',level:50}];
 const pendingTrial=lab.simulateCandidate('Synthetic.xml',requested);
 requested[0].level=51; // Trusted in-process caller mutation during source read.
 const labTrial=await pendingTrial;
 assert.equal(labTrial.evidence[0].level,50);
 console.log('REAL_SIMULATION_REQUEST_SNAPSHOT_PASSED');
 assert.equal(labFirst.source_sha256,digest(bytes));
 assert.equal(labTrial.source_sha256,labFirst.source_sha256);
 assertComparableBaseline(labFirst.stats,labTrial.baseline,numericFields);
 assert.deepEqual(labFirst.baseline_context,labTrial.baseline_context);
 assertComparableMeasurements(labFirst,labTrial,numericFields);
 // Real concurrent request policy, repeat after rejected and accepted operations.
 const running=lab.simulateCandidate('Synthetic.xml',[{type:'set_config',key:'enemyIsBoss',value:'Uber'}]);
 const outcomes=await Promise.allSettled([running,lab.simulateCandidate('Synthetic.xml',[{type:'set_level',level:50}])]);
 assert.equal(outcomes[0].status,'fulfilled');assert.equal(outcomes[1].status,'rejected');assert.match(outcomes[1].reason.message,/ENGINE_BUSY/);
 const assertSame=async()=>{
  const a=await lab.inspect('Synthetic.xml');assert.equal(a.source_sha256,labFirst.source_sha256);
  assertComparableBaseline(labFirst.stats,a.stats,numericFields);assert.deepEqual(a.baseline_context,labFirst.baseline_context);
  assertComparableMeasurements(labFirst,a,numericFields);
 };
 await assertSame();
 const bad=await lab.simulateCandidate('Synthetic.xml',[{type:'equip_item',slot:'Body Armour',item_text:item+'\nUtterly Made Up Modifier of Doom'}]);
 assert.equal(bad.status,'REJECTED_UNPARSED_ITEM');await assertSame();
 await assert.rejects(()=>lab.simulateCandidate('Synthetic.xml',[{type:'select_spec',index:30}]),/SPEC_NOT_FOUND/);
 await assertSame();
 // A valid preceding operation must not escape a failed multi-stage experiment.
 await assert.rejects(()=>lab.simulateCandidate('Synthetic.xml',[{type:'set_level',level:50},{type:'equip_item',slot:'Ring 2',item_text:item}]),/ITEM_SLOT_INCOMPATIBLE/);
 assert.equal(lab.busy,false);await assertSame();
 assert.equal(digest(await readFile(isolatedSource)),digest(bytes));
 console.log('REAL_PARTIAL_ITEM_EXPERIMENT_REJECTED_AND_SOURCE_UNCHANGED_PASSED');
 const changed=Buffer.concat([bytes,Buffer.from('\n')]);
 await writeFile(isolatedSource,changed);
 const changedResult=await lab.inspect('Synthetic.xml');assert.equal(changedResult.source_sha256,digest(changed));assert.notEqual(changedResult.source_sha256,labFirst.source_sha256);
 assert.throws(()=>assertComparableMeasurements(labFirst,changedResult,numericFields),/^Error: BASELINE_NOT_COMPARABLE:source_changed$/);
 await writeFile(isolatedSource,bytes);await assertSame();
 console.log('REAL_COMPARABLE_MEASUREMENT_GATE_PASSED');
 console.log('REAL_BASELINE_CONCURRENT_REJECTED_AND_EXTERNAL_SNAPSHOT_PASSED');
 // Record only the selected runtime identity of the public synthetic fixture.
 // The comparisons above already require stable, complete identities.
 const rt=labFirst.measurement_runtime;
 const runtimeEvidence={
  declared_pins:Object.fromEntries(['pob_engine','pob_mcp','luajit'].map(k=>[k,rt.declared_pins[k]])),
  gateway_measurement_sha256:rt.gateway_measurement_sha256,
  bridge_adapter_sha256:rt.bridge_adapter_sha256,
  node:rt.node,platform:rt.platform,attestation:rt.attestation
 };
 assert.equal(runtimeEvidence.platform,process.platform);
 assert.equal(runtimeEvidence.node,process.version);
 assert.match(runtimeEvidence.gateway_measurement_sha256,/^[a-f0-9]{64}$/);
 assert.match(runtimeEvidence.bridge_adapter_sha256,/^[a-f0-9]{64}$/);
 for(const pin of Object.values(runtimeEvidence.declared_pins))assert.match(pin,/^[a-f0-9]{40}$/);
 assert.equal(runtimeEvidence.attestation,'DECLARED_PINS_AND_SELECTED_FILE_DIGESTS_NOT_FULL_RUNTIME_ATTESTATION');
 console.log('REAL_SELECTED_RUNTIME_IDENTITY: '+JSON.stringify(runtimeEvidence));
 const batch=await measureCandidateBatch(lab,'Synthetic.xml',[
  {id:'level',changes:[{type:'set_level',level:50}]},
  {id:'flask_off',changes:[{type:'set_flask_active',index:4,active:false}]}
 ]);
 assert.equal(batch.status,'COMPARABLE_BATCH_MEASURED');assert.equal(batch.ranking,'NOT_PERFORMED');
 assertComparableBaseline(labFirst.stats,batch.baseline,numericFields);
 assert.equal(batch.candidates[0].stats.Life,labTrial.candidate.Life);
 assert.equal(batch.candidates[1].stats.EffectiveMovementSpeedMod,qoff.candidate.EffectiveMovementSpeedMod);
 assert.ok(batch.candidates[1].delta.EffectiveMovementSpeedMod<0);
 assert.equal(digest(await readFile(isolatedSource)),digest(bytes));
 assert.equal(batch.candidates[1].comparison.flasks,'CHANGED_OBSERVED_FLASK_STATE');
 assert.equal(batch.candidates[1].comparison.ranking_eligibility,'NOT_ESTABLISHED');
 assert.deepEqual(batch.candidates[0].requirements_met,labTrial.requirements_met);
 console.log('REAL_BOUNDED_COMPARABLE_CANDIDATE_BATCH_PASSED');
 const stress=await measureDefensiveStress(lab,'Synthetic.xml');
 assert.equal(stress.status,'DEFENSIVE_STRESS_MEASURED');
 const flaskStress=stress.candidates.find(c=>c.id==='flasks_off');
 assert.ok(flaskStress);
 assert.equal(flaskStress.candidate_context.flasks[3].active,false);
 assert.ok(flaskStress.stats.EffectiveMovementSpeedMod<stress.baseline.EffectiveMovementSpeedMod);
 assert.equal(flaskStress.scenario.enemyIsBoss,stress.baseline_scenario.enemyIsBoss);
 assert.equal(digest(await readFile(isolatedSource)),digest(bytes));
 console.log('REAL_DEFENSIVE_STRESS_OBSERVED_TOGGLES_PASSED');

 // Generate an actual multipart fixture via trusted test-only upstream API.
 // Production inspect and simulate use bounded transport with no public skill mutation.
 const generatorDir=await mkdtemp(join(dir,'multipart-generator-'));
 const {PoBLuaApiClient}=await import(pathToFileURL(join(upstreamRoot,'build','pobLuaBridge.js')).href);
 const generator=new PoBLuaApiClient({cwd:config.pobPath,cmd:config.pobCmd,args:[await prepareAdapter(upstreamRoot,generatorDir)],env:pinnedBridgeEnvironment({scratchDir:generatorDir,compatLoader:config.compatLoader}),timeoutMs:90000});
 let partOne,partTwo;
 try{
  await generator.start();await generator.loadBuildXml(bytes.toString('utf8'),'Multipart public fixture');
  await generator.createSocketGroup({label:'Baseline multipart',slot:'Weapon 1'});
  const group=(await generator.getSkills()).groups.length;
  await generator.addGem({groupIndex:group,gemName:'Blight',level:20,quality:0});
  await generator.setMainSelection({mainSocketGroup:group,mainActiveSkill:1,skillPart:1});
  partOne=await generator.exportBuildXml();
  await generator.setMainSelection({mainSocketGroup:group,mainActiveSkill:1,skillPart:2});
  partTwo=await generator.exportBuildXml();
 }finally{await generator.stop();}
 const aPart=await inspectPinnedXml({xml:partOne,sourceName:'part-one.xml',config,scratchDir:dir});
 const bPart=await inspectPinnedXml({xml:partTwo,sourceName:'part-two.xml',config,scratchDir:dir});
 assert.equal(aPart.baseline_context.effective_skill_name,'Blight');assert.equal(bPart.baseline_context.effective_skill_name,'Blight');
 assert.equal(aPart.baseline_context.skill_part,1);assert.equal(bPart.baseline_context.skill_part,2);
 assert.notEqual(aPart.baseline_context.selection_sha256,bPart.baseline_context.selection_sha256);
 const multipart=await simulatePinnedXml({xml:partTwo,config,scratchDir:dir,changes:[{type:'set_level',level:50}],captureXml:true});
 assertComparableBaseline(bPart.stats,multipart.baseline,numericFields);
 assert.deepEqual(bPart.baseline_context,multipart.baseline_context);
 assert.equal(multipart._internal_variant_context.skill_part,2);
 assert.equal(multipart.export_verification.status,'REIMPORT_VERIFIED_INDEPENDENT_HEADLESS');
 console.log('REAL_MULTIPART_SELECTION_AND_REIMPORT_PASSED');
 const stored=await lab.saveCandidateVariant('Synthetic.xml',[{type:'set_level',level:50}]);
 assert.equal(stored.status,'PRIVATE_VARIANT_STORED');
 assert.equal(stored.verification,'REIMPORT_VERIFIED_INDEPENDENT_HEADLESS');
 assert.match(stored.sha256,/^[a-f0-9]{64}$/);
 assert.equal(stored.gui_parity,'UNVERIFIED');
 assert.ok(!Object.hasOwn(stored,'xml')&&!Object.hasOwn(stored,'path'));
 assert.equal(digest(await readFile(isolatedSource)),digest(bytes));
 const persisted=await readFile(join(DEFAULT_VARIANT_WORKSPACE,'variants','variant-'+stored.id+'.xml'));
 assert.equal(digest(persisted),stored.sha256,'On-disk variant must exactly match returned SHA-256');
 const manifest=JSON.parse(await readFile(join(DEFAULT_VARIANT_WORKSPACE,'variants','variant-'+stored.id+'.json'),'utf8'));
 assert.equal(manifest.schema,2);
 assert.equal(manifest.source_sha256,digest(bytes));
 assert.deepEqual(manifest.measurement_runtime,exported.measurement_runtime);
 // Schema 2 is frozen; compare every versioned field, not the newer live
 // projection. Independent reimport still checks every current live metric.
 const schema2Stats=stats=>Object.fromEntries(SCHEMA2_NUMERIC_FIELDS.map(k=>[k,stats[k]]));
 assert.deepEqual(manifest.baseline_measurements,schema2Stats(exported.baseline));
 assert.deepEqual(manifest.candidate_measurements,schema2Stats(exported.candidate));
 assert.ok(Object.hasOwn(exported.candidate,'EffectiveSpellSuppressionChance'));
 assert.ok(!Object.hasOwn(manifest.candidate_measurements,'EffectiveSpellSuppressionChance'));
 assert.equal(manifest.baseline_context.config_sha256,exported.baseline_context.config_sha256);
 assert.equal(manifest.candidate_context.selection_sha256,exported.candidate_context.selection_sha256);
 assert.equal(manifest.changes_sha256,exported._internal_changes_sha256);
 assert.equal(manifest.xml_sha256,stored.sha256);
 assert.equal(manifest.engine_pins.pob_engine.length,40);
 assert.equal(manifest.gui_parity,'UNVERIFIED');
 assert.equal(stored.summary.life,manifest.candidate_stats.life);
 assert.equal(stored.source_sha256,manifest.source_sha256);
 assert.equal(manifest.baseline_stats.life,exported.baseline.Life);
 assert.equal(manifest.candidate_stats.life,exported.candidate.Life);
 const inspected=await lab.inspectStoredCandidate(stored.id);
 assert.equal(inspected.status,'PRIVATE_VARIANT_CHECKSUM_VERIFIED');
 assert.equal(inspected.provenance_status,'MEASUREMENT_PROVENANCE_CONSISTENT');
 assert.deepEqual(inspected.candidate_measurements,schema2Stats(exported.candidate));
 console.log('REAL_PRIVATE_VARIANT_PROVENANCE_V2_PASSED');
 assert.equal(inspected.sha256,stored.sha256);
 assert.equal(inspected.stats.life,stored.summary.life);
 assert.ok(!Object.hasOwn(inspected,'xml')&&!Object.hasOwn(inspected,'path'));
 const listed=await lab.listStoredCandidates(5);
 assert.equal(listed.status,'PRIVATE_VARIANT_LIST');
 assert.ok(listed.variants.some(v=>v.id===stored.id));
 assert.equal(listed.variants.find(v=>v.id===stored.id).sha256,stored.sha256);
 assert.ok(!Object.hasOwn(listed,'xml')&&!Object.hasOwn(listed,'path'));
 console.log('REAL_PRIVATE_VARIANT_LIST_PASSED');
 console.log('REAL_PRIVATE_VARIANT_CHECKSUM_INSPECTION_PASSED');
 console.log('REAL_PRIVATE_VERIFIED_VARIANT_WRITE_PASSED');
 // Corrupt/untrusted XML must fail closed without invoking the pinned engine.
 for(const corrupt of ['<PathOfBuilding>', '<!DOCTYPE PathOfBuilding><PathOfBuilding/>', '<PathOfBuilding>\u0000</PathOfBuilding>']){
   await assert.rejects(()=>simulatePinnedXml({xml:corrupt,config,scratchDir:dir,changes:[{type:'set_level',level:50}],captureXml:true}),/INVALID_POB_XML/);
 }
 assert.equal(digest(await readFile(isolatedSource)),digest(bytes));
 console.log('REAL_BAD_XML_FAIL_CLOSED_PASSED');
 console.log('RESULT: REAL_ITEM_BATCH_SIMULATION_PASSED');
} finally {await rm(dir,{recursive:true,force:true});}
