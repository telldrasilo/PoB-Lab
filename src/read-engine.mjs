// Narrow, real-headless, READ-ONLY PoB inspector for the private MCP gateway.
// Deliberately does not export XML, raw item lines, item IDs, locations,
// account identifiers, arbitrary configs or mutation methods to ChatGPT.
// Uses the frozen Lua engine/adapter through the bounded internal transport.
import {assertPobXml} from './guards.mjs';
import {assertImportedIdentity} from './import-build.mjs';
import {PinnedTransport} from './pinned-transport.mjs';
import {extractEquipmentSignals} from './item-signals.mjs';
import {prepareAdapter} from './adapter.mjs';
import {validateQuery,research} from './research.mjs';
import {scenarioOf,dpsDetails,masterySelections,projectTreeBudget} from './measurement.mjs';
import {projectMasteryAudit} from './mastery-audit.mjs';
import {baselineContext,measurementRuntime,assertMeasurementRuntimeStable,projectBaselineStats} from './baseline-context.mjs';

export const numericFields=[
  'TotalDPS','CombinedDPS','FullDPS','AverageDamage','Speed','CritChance','CritMultiplier',
  'Life','EnergyShield','Mana','ManaUnreserved','Ward','TotalEHP',
  'Armour','Evasion','PhysicalDamageReduction',
  'FireResist','ColdResist','LightningResist','ChaosResist',
  'BlockChance','SpellBlockChance','SpellSuppressionChance',
  'LifeRegen','ManaRegen','EnergyShieldRegen','LifeLeechGainRate','ManaLeechGainRate','EnergyShieldLeechGainRate','EnergyShieldRecoveryRateMod','LifeRecoveryRateMod','ManaRecoveryRateMod','EffectiveMovementSpeedMod','FullDotDPS','ActiveTotemLimit','TotemLife','PowerCharges','FrenzyCharges','EnduranceCharges','PowerChargesMax','FrenzyChargesMax','EnduranceChargesMax','Str','Dex','Int','ReqStr','ReqDex','ReqInt',
  'PhysicalMaximumHitTaken','FireMaximumHitTaken','ColdMaximumHitTaken',
  'LightningMaximumHitTaken','ChaosMaximumHitTaken',
  // Exact numeric output names in pinned CalcDefence.lua; not estimates.
  'FireResistTotal','ColdResistTotal','LightningResistTotal','ChaosResistTotal',
  'FireResistOverCap','ColdResistOverCap','LightningResistOverCap','ChaosResistOverCap',
  'MissingFireResist','MissingColdResist','MissingLightningResist','MissingChaosResist',
  'EvadeChance','EffectiveSpellSuppressionChance','SpellSuppressionEffect','SpellSuppressionChanceOverCap',
  'LifeRecoup','ManaRecoup','EnergyShieldRecoup','EnergyShieldRecharge',
];
const scenarioKeys=[
  'enemyIsBoss','enemyLevel','conditionEnemyShocked','conditionShockEffect',
  'usePowerCharges','useFrenzyCharges','useEnduranceCharges',
  'buffOnslaught','buffUnholyMight','buffFortification',
  'conditionFullLife','conditionLeeching','conditionEnemyUnnerved',
  'buffAdrenaline','configLevelMode'
];
const array=value=>Array.isArray(value)?value:[];
const finite=value=>{
  if(value===null||value===undefined||value==='')return null;
  const n=Number(value);
  return Number.isFinite(n)?n:null;
};
const present=value=>(typeof value==='string' && value.length<=120)
  || typeof value==='boolean' || (typeof value==='number'&&Number.isFinite(value));

// Only bounded counts and whitelisted scalar metrics may cross the tunnel.
// The upstream item.raw and mastery descriptions remain local.
export function projectReadOnlyDiagnostics({stats,items,skills,masteries}){
  const groups=skills.groups;
  const visible=items.filter(item=>item.shown!==false);
  const empty=visible.filter(item=>!(Number(item.id)>0));
  const gems=groups.flatMap(group=>Array.isArray(group.gems)?group.gems:[]);
  return {
    missingStats:Object.keys(stats).filter(key=>stats[key]===null),
    skillGroups:groups.length,
    enabledSkillGroups:groups.filter(group=>group.enabled!==false).length,
    gems:gems.length,
    enabledGems:gems.filter(gem=>gem.enabled!==false).length,
    masteryEntries:Array.isArray(masteries?.masteries)?masteries.masteries.length:null,
    visibleSlots:visible.length,
    emptyVisibleSlotNames:empty.slice(0,36).map(item=>
      String(item.slot||'').slice(0,80)),
    hiddenSlotCount:items.length-visible.length
  };
}

export async function inspectPinnedXml({xml,sourceName,config,scratchDir,query={},expectedImport}){
  validateQuery(query);
  assertPobXml(xml);
  const adapterPath=await prepareAdapter(config.upstreamRoot,scratchDir);
  const runtime=await measurementRuntime(config,adapterPath);
  const client=new PinnedTransport({config,adapterPath,scratchDir});
  let result;
  try{
    await client.start();
    const load=await client.loadBuildXml(xml,'PoB Lab MCP read-only copy');
    const info=await client.getBuildInfo();
    assertImportedIdentity(expectedImport,info);
    const raw=await client.getStats(numericFields);
    const full=await client.exportFullStats();
    const tree=await client.getTree();
    const skills=await client.getSkills();
    const items=await client.getItems();
    const configValues=await client.getConfig();
    const specs=await client.listSpecs();
    const itemSets=await client.listItemSets();
    const masteries=await client.getMasteryOptions();
    if(!info?.className||!Array.isArray(tree?.nodes)||!Array.isArray(skills?.groups)||
       !Array.isArray(items)||finite(raw?.Life)===null){
      throw new Error('INCOMPLETE_HEADLESS_BUILD');
    }
    const active=skills.groups.find(g=>g.index===skills.mainSocketGroup);
    const stats=projectBaselineStats(raw,numericFields);
    const baseline_context=baselineContext({info,tree,skills,items,config:configValues,specs,sets:itemSets});
    const scenario=scenarioOf(configValues);
    const slots=items.filter(item=>item.shown!==false&&Number(item.id)>0);
    const equipment=slots.slice(0,36).map(item=>({
      slot:String(item.slot||'').slice(0,80),
      name:String(item.name||item.baseName||'').slice(0,160),
      baseName:String(item.baseName||'').slice(0,120),
      rarity:String(item.rarity||'').slice(0,32),
      type:typeof item.type==='string'?item.type.slice(0,80):null,
      modSignals:extractEquipmentSignals(item.raw),
      active:/^Flask \d+$/.test(item.slot)&&typeof item.active==='boolean'?item.active:null,
      savedActive:/^Flask \d+$/.test(item.slot)&&typeof item.savedActive==='boolean'?item.savedActive:null
    }));
    const groups=skills.groups.slice(0,32).map(g=>({
      index:g.index,
      slot:typeof g.slot==='string'?g.slot.slice(0,80):null,
      enabled:g.enabled!==false,
      isMain:g.index===skills.mainSocketGroup,
      includeInFullDPS:g.includeInFullDPS===true,
      mainActiveSkill:g.mainActiveSkill??null,
      skillNames:(g.skills||[]).slice(0,12).map(x=>String(x).slice(0,120)),
      gems:(g.gems||[]).slice(0,12).map(gem=>({
        index:gem.index,
        name:String(gem.name||'').slice(0,100),
        level:finite(gem.level),
        quality:finite(gem.quality),
        enabled:gem.enabled!==false
      }))
    }));
    const researchResult=await research(client,full,query,config.upstreamRoot);
    result = {
      source:'real_pinned_headless',
      file:sourceName, // basename only, supplied via allowlisted user selection
      status:'MEASURED_READ_ONLY',
      build:{className:info.className,ascendancy:info.ascendClassName??null,
        level:info.level??null,treeVersion:tree.treeVersion??null,targetVersion:info.treeVersion??null,convertedOnLoad:load?.converted===true},
      stats,baseline_context,measurement_runtime:runtime,
      ascendancies:{primary:{id:tree.ascendClassId??null,name:typeof tree.primaryAscendClassName==='string'?tree.primaryAscendClassName.slice(0,120):null},secondary:{id:tree.secondaryAscendClassId??null,name:typeof tree.secondaryAscendClassName==='string'?tree.secondaryAscendClassName.slice(0,120):null,selected:Number(tree.secondaryAscendClassId)>0},available:array(tree.availableSecondaryAscendancies).slice(0,40).filter(a=>Number.isInteger(a.id)&&a.id>0).map(a=>({id:a.id,name:String(a.name??'').slice(0,120),startNodeId:Number.isInteger(a.startNodeId)?a.startNodeId:null})),catalogStatus:array(tree.availableSecondaryAscendancies).length?'AVAILABLE_UNVERIFIED':'NO_CATALOG_FOR_LOADED_TREE',catalogTreeVersion:tree.treeVersion??null,verification:'POB_ENGINE_SELECTION_NOT_GUI_PARITY'},
      tree:{allocatedNodeCount:tree.nodes.length,
        allocatedNodeIds:tree.nodes.slice(0,500),
        allocatedNodeIdsTruncated:tree.nodes.length>500,
        masterySelections:masterySelections(tree),
        ascendancyPointsUsed:tree.ascendancyPointsUsed??null,pointBudget:projectTreeBudget(tree,info.level)},
      skillSelection:{mainSocketGroup:skills.mainSocketGroup??null,
        mainSkillNames:active?.skills??[],
        calcsSkillNumber:skills.calcsSkillNumber??null,
        selectedGroupLabel:typeof active?.label==='string'?active.label.slice(0,120):null,
        mainActiveSkillIndex:active?.mainActiveSkill??null,
        effectiveSkillName:baseline_context.effective_skill_name,skillPart:baseline_context.skill_part,
        skillPartName:baseline_context.skill_part_name,stageCount:baseline_context.skill_stage_count,mineCount:baseline_context.skill_mine_count},
      skillSelectionOptions:array(skills.selectionOptions).slice(0,384).map(o=>({groupIndex:o.groupIndex,skillIndex:o.skillIndex,name:String(o.name??'').slice(0,100),selectable:o.selectable===true,parts:array(o.parts).slice(0,32).map(p=>({index:p.index,name:String(p.name??'').slice(0,100)}))})),
      socketGroups:groups,
      dps:dpsDetails(skills,full),
      research:researchResult,
      availableStats:Object.keys(full??{}).filter(k=>!k.startsWith('_')&&typeof full[k]==='number'&&Number.isFinite(full[k])).sort().slice(0,1000),
      masteryOptions:array(masteries?.masteries).slice(0,30).map(m=>({nodeId:m.nodeId,nodeName:String(m.nodeName??'').slice(0,120),allocatedEffect:m.allocatedEffect??null,availableEffects:array(m.availableEffects).slice(0,20).map(e=>({effectId:e.effectId,stat:String(e.stat??'').slice(0,250)}))})),
      masteryAudit:projectMasteryAudit(tree,masteries,{enemyAilmentState:researchResult.enemy_ailment_state,scenario}),
      diagnostics:projectReadOnlyDiagnostics({stats,items,skills,masteries}),
      equipment:{equippedVisibleSlots:slots.length,items:equipment,
        note:'Raw modifier text is excluded. modSignals are only partial, exact whitelisted numeric matches (not complete item stats).'},
      specs:array(specs?.specs).slice(0,30).map(s=>({index:s.index,title:String(s.title??'').slice(0,120),active:s.active===true,treeVersion:s.treeVersion??null,nodeCount:s.nodeCount??null})),
      itemSets:array(itemSets?.itemSets).slice(0,30).map(s=>({id:s.id,title:String(s.title??'').slice(0,120),active:s.active===true,useSecondWeaponSet:s.useSecondWeaponSet===true})),
      activeSpec:array(specs?.specs).find(x=>x.active)?.title??null,
      activeItemSet:array(itemSets?.itemSets).find(x=>x.active)?.title??null,
      scenario,
      limitations:{
        full_gui_parity:'Topline DPS/Life/Mana/EHP approximately matched owner GUI on 2026-11-12; not every skill part',
        poe_330:'GUI_PARITY_UNVERIFIED',item_mutations:config.experimentsEnabled?'ISOLATED_EXPERIMENTS_ONLY':'DISABLED',source_xml_saved:'NO',
        maximum_hit:'Missing numeric maximum-hit fields are null, NOT inferred from EHP.',
        mastery_effect_text:'BOUNDED_ENGINE_DATA',item_modifier_text:'NOT_EXPOSED'
      }
    };
  }finally{
    await client.stop();
  }
  assertMeasurementRuntimeStable(runtime,await measurementRuntime(config,adapterPath));
  return result;
}
