// SPDX-License-Identifier: GPL-3.0-only
// Fixed, already published Gemling example. Offline preflight and private
// repeat verification only; no tool registration, owner data, path or URL.
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as same} from 'node:util';
import {decodeNativeDeclarations} from './native-declarations.mjs';
import {decodePob2Import} from './import-build.mjs';

export const GEMLING=Object.freeze({
 key:'gemling100',blob:'639c15f38f18ea42d1b3bb19aba6ea654388ec64',
 codeSha256:'77f1487428bf7c74a399bd87eee07654d70e95d3bc66ba8751144f7f40f7405d',
 xmlSha256:'38c5338bf478cc44f587726b59a8c39f5e0d462deeb55ac1ebabef6c8eb397c0',
 xmlBytes:49830
});
const fail=()=>{throw Error('POB2_PUBLIC_ENDGAME_REPEAT_MISMATCH');};
const fixtureFail=()=>{throw Error('POB2_PUBLIC_ENDGAME_FIXTURE_MISMATCH');};
const requireFixture=x=>{if(!x)fixtureFail();};
const sha256=x=>createHash('sha256').update(x).digest('hex');
const expectedIdentity={game:'poe2',level:100,className:'Mercenary',targetVersion:'0_1',autoLevel:false,activeSpec:1,treeVersion:'0_5'};
const catalog={specCount:1,skillSetIds:[1],itemSetIds:[1]};
const socketPairs=[[32763,3],[60735,1],[61834,2]];
const jewelRows=[
 [32763,3,'Time-Lost Emerald','RARE','TIME_LOST_EMERALD_VERY_LARGE',[13407,38537,39369],[7,2,10,8]],
 [60735,1,'Diamond','UNIQUE','HEART_OF_THE_WELL'],
 [61834,2,'Emerald','RARE']
];
const effectIds=['TwisterPlayer','SupportSalvoPlayer','SupportProjectileAccelerationPlayerThree',
 'SupportElementalArmamentPlayerTwo','SupportGarukhansResolvePlayer','SupportRakiatasFlowPlayer'];
const selectedActive=['Charm 1','Charm 2','Charm 3','Flask 1','Flask 2'];
const scenarioKeys=['DisableEHPGainOnBlock','conditionBeenHitRecently','conditionCritRecently',
 'conditionEnemyBleeding','conditionEnemyBlinded','conditionEnemyChilled','conditionEnemyIgnited',
 'conditionMoving','useEnduranceCharges','useFrenzyCharges','usePowerCharges'];
export function preparePublicEndgame(bytes){
 requireFixture(Buffer.isBuffer(bytes)&&bytes.length===12789);
 requireFixture(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex')===GEMLING.blob);
 const code=bytes.toString('utf8');
 requireFixture(sha256(code.trim())===GEMLING.codeSha256);
 const parsed=decodeNativeDeclarations(code,'code'),d=parsed.declarations;
 requireFixture(same(parsed.expected,expectedIdentity)&&Buffer.byteLength(parsed.xml)===GEMLING.xmlBytes&&
  sha256(parsed.xml)===GEMLING.xmlSha256&&d.primaryAscendancy==='Mercenary3'&&
  d.mainGroup===14&&d.skillSet===1&&d.itemSet===1&&d.weaponSet===2&&same(d.setCatalog,catalog)&&
  d.nodes.length===157&&d.nodes.filter(n=>n[1]===1).length===24&&d.nodes.filter(n=>n[1]===2).length===24&&
  d.masteries.length===0&&same(['Strength','Dexterity','Intelligence'].map(choice=>
   d.attributeChoices.filter(x=>x[1]===choice).length),[3,25,15])&&
  d.groups.length===21&&d.groups.filter(g=>g.provided).length===5&&
  d.groups.reduce((n,g)=>n+g.gems.length,0)===62&&
  d.groups.every(g=>g.gems.every(gem=>gem.gameId!==null&&gem.variantId!==null))&&
  d.groups[13].enabled&&d.groups[13].selector===1&&same(d.groups[13].gems.map(g=>g.effectId),effectIds)&&
  d.groups[13].gems[0].level===20&&d.groups[13].gems[0].quality===20&&
  d.inventory.length===19&&Object.keys(d.equipped).length===16&&
  d.equipped['Weapon 1']===4&&d.equipped['Weapon 1 Swap']===15&&d.equipped['Weapon 2 Swap']===17&&
  same(d.treeJewels,socketPairs));
 // These are fixed serialized inputs, NOT their effective in-combat state.
 let configCount=0,activeConfig=null,inputCount=0,questCount=0,enemyLevelInput=null,enemyLevelPlaceholder=null;
 let group=0,gem=0;
 const configIds=[],flags=Object.fromEntries(scenarioKeys.map(k=>[k,null])),active=[],corrupted=[];
 const seenInputs=new Set(),seenPlaceholders=new Set();
 decodePob2Import(code,'code',(stack,name,a)=>{
  const path=stack.join('/');
  if(path==='PathOfBuilding2'&&name==='Config'){configCount++;activeConfig=a.activeConfigSet;}
  if(path==='PathOfBuilding2/Config'&&name==='ConfigSet')configIds.push(a.id);
  if(path==='PathOfBuilding2/Config/ConfigSet'){
   if(name==='Input'){
    requireFixture(typeof a.name==='string'&&!seenInputs.has(a.name));seenInputs.add(a.name);inputCount++;
    if(a.name.startsWith('quest'))questCount++;
    if(Object.hasOwn(flags,a.name)){requireFixture(a.boolean==='true');flags[a.name]=true;}
    if(a.name==='enemyLevel'){requireFixture(/^(?:[1-9]|[1-9][0-9]|100)$/.test(a.number??''));enemyLevelInput=Number(a.number);}
   }else if(name==='Placeholder'){
    requireFixture(typeof a.name==='string'&&!seenPlaceholders.has(a.name));seenPlaceholders.add(a.name);
    if(a.name==='enemyLevel'){requireFixture(/^(?:[1-9]|[1-9][0-9]|100)$/.test(a.number??''));enemyLevelPlaceholder=Number(a.number);}
   }
  }
  if(path==='PathOfBuilding2/Items/ItemSet'&&name==='Slot'&&a.active==='true'&&a.itemId!=='0')active.push(a.name);
  if(path==='PathOfBuilding2/Skills/SkillSet'&&name==='Skill'){group++;gem=0;}
  if(path==='PathOfBuilding2/Skills/SkillSet/Skill'&&name==='Gem'){
   gem++;if(a.corrupted==='true')corrupted.push([group,gem,a.skillId,a.level,a.corruptLevel]);
  }
 });
 requireFixture(configCount===1&&activeConfig==='1'&&same(configIds,['1'])&&inputCount===21&&questCount===8&&
  Object.values(flags).every(x=>x===true)&&enemyLevelInput===null&&enemyLevelPlaceholder===82&&
  same(active.sort(),selectedActive)&&same(corrupted,[[14,1,'TwisterPlayer','20','1']]));
 return {...parsed,code,declaredScenario:{flags,explicitInputs:inputCount,questChoices:questCount,
  activeConsumableSlots:selectedActive.slice(),enemyLevelInput,enemyLevelPlaceholder,
  twisterBaseLevel:20,twisterCorruptLevel:1,effectiveParity:'NOT_ESTABLISHED'}};
}
const observed=f=>f?.status==='OBSERVED'?f.value:undefined;
const exact=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&
 Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const positive=f=>finite(observed(f))&&observed(f)>0;
const unavailable=new Set(['MISSING','INVALID_TYPE','NONFINITE']);
const field=(x,valid)=>exact(x,['status','value'])&&(x.status==='OBSERVED'?valid(x.value):unavailable.has(x.status)&&x.value===null);
const integer=(lo,hi)=>x=>Number.isInteger(x)&&x>=lo&&x<=hi;
const bool=x=>typeof x==='boolean';
const contextFields={configSet:integer(1,1),weaponSet:integer(2,2),skillPart:integer(0,1024),
 enemyLevel:integer(1,100),boss:x=>['None','Boss','Pinnacle','Uber'].includes(x),effective:bool,buffs:bool,combat:bool};
const stats=['Life','EnergyShield','Mana','Spirit','TotalDPS','AverageDamage','TotalEHP','PhysicalMaximumHitTaken',
 'FireMaximumHitTaken','ColdMaximumHitTaken','LightningMaximumHitTaken','ChaosMaximumHitTaken'];
// Inputs must be the two private, independently successful inspectManaged
// results for the verified fixed bytes. Do not accept saved PlayerStat as a
// baseline or treat a mock/this verifier alone as native engine acceptance.
export function verifyPublicEndgameRepeat(prepared,first,second){
 if(!prepared||!first||!second||!same(first,second)||
  sha256(prepared.xml)!==GEMLING.xmlSha256)fail();
 const d=prepared.declarations,{observation:o,structure:s}=first,c=o?.context;
 const ctx={version:'0.23.1',targetVersion:'0_1',tree:'0_5',class:'Mercenary',level:100,
  primaryAscendancy:'Mercenary3',autoLevel:false,activeSpec:1,itemSet:1,configSet:1,
  weaponSet:2,mainGroup:14,skill:'Twister',effective:true};
 if(first.game!=='poe2'||first.sourceSha256!==GEMLING.xmlSha256||
  first.declaredActiveStructure!=='VERIFIED_NATIVE_ACTIVE_SUBSET'||first.structuralVerification!=='PARTIAL'||
  first.game1_0!=='UNVERIFIED'||o?.game!=='poe2'||o.schemaVersion!==1||
  Object.entries(ctx).some(([k,v])=>observed(c?.[k])!==v)||
  !Object.entries(contextFields).every(([k,v])=>field(c?.[k],v))||!Number.isInteger(observed(c.enemyLevel))||
  !same(first.setCatalog,catalog)||!same(first.attributeChoices,d.attributeChoices)||
  first.treeJewelVerification!=='SINGLE_TIME_LOST_EMERALD_NUMERIC'||!same(first.treeJewels,jewelRows)||
  s?.schemaVersion!==1||s.coverage!=='ACTIVE_STRUCTURE_CORE_SLOTS_ONLY'||s.activeSkillSet!==1||
  s.omittedOccupiedSlots!==3||!Array.isArray(s.tree?.allocatedNodes)||
  !same(s.tree.allocatedNodes.map(n=>[n.nodeId,n.mode]),d.nodes)||
  s.tree.allocatedNodes.some(n=>n.free||n.granted)||
  !same(s.tree.masterySelections,[])||!Array.isArray(s.skillGroups)||s.skillGroups.length!==21||
  !Array.isArray(first.inventory)||!same(first.inventory.map(i=>i.itemId),d.inventory)||
  !Array.isArray(s.equipped)||s.equipped.length!==16||
  !same(Object.fromEntries(s.equipped.map(e=>[e.slot,e.itemId])),d.equipped)||
  !stats.every(k=>field(o.stats?.[k],finite))||!positive(o.stats.Life)||
  !(positive(o.stats.TotalDPS)||positive(o.stats.AverageDamage)))fail();
 for(let i=0;i<d.groups.length;i++){
  const g=d.groups[i],a=s.skillGroups[i];
  if(a?.enabled!==g.enabled||a.mainActiveSkill!==g.selector||a.slot!==g.slot||
   !Array.isArray(a.gems)||a.gems.length!==g.gems.length)fail();
  for(let j=0;j<g.gems.length;j++){
   const e=g.gems[j],gem=a.gems[j];
   if(gem?.effectId!==e.effectId||!gem.name||gem.level!==e.level||gem.quality!==e.quality||gem.enabled!==e.enabled)fail();
  }
 }
 return {fixture:GEMLING.key,sourceSha256:GEMLING.xmlSha256,result:'VERIFIED_PUBLIC_ENDGAME_REPEAT_PARTIAL',
  version:'0.23.1',tree:'0_5',className:'Mercenary',level:100,primaryAscendancy:'Mercenary3',skill:'Twister',
  context:Object.fromEntries(Object.keys(contextFields).map(k=>[k,c[k]])),
  stats:Object.fromEntries(stats.map(k=>[k,o.stats[k]])),
  treeJewels:structuredClone(jewelRows),declaredScenario:prepared.declaredScenario,
  effectiveEquipmentParity:'NOT_ESTABLISHED',effectiveGemSupportParity:'NOT_ESTABLISHED',
  windows:'NOT_RUN',gui:'NOT_RUN',live:'NOT_RUN',independentReimport:'NOT_RUN',game1_0:'UNVERIFIED'};
}

// Independent bounded output validation for the operator wrapper. A successful
// result exposes only fixed public IDs and the explicitly typed observations.
const safeFailures=new Set(['POB2_PUBLIC_ENDGAME_FIXTURE_MISMATCH','POB2_PUBLIC_ENDGAME_REPEAT_MISMATCH',
 'POB2_NATIVE_STRUCTURE_UNSUPPORTED','POB2_IMPORT_STRUCTURE_MISMATCH','INVALID_POB2_IMPORT',
 'SMOKE_RECORD_INVALID','SMOKE_MARKER_COUNT','SMOKE_REPEAT_MISMATCH','SMOKE_OUTPUT_LIMIT',
 'R2_ITEM_READBACK','INSPECT_ISOLATION_REQUIRED','INSPECT_SOURCE_UNSAFE','INSPECT_SOURCE_CHANGED',
 'INSPECT_ENGINE_FAILED','INSPECT_SPAWN_FAILED','INSPECT_TIMEOUT','INSPECT_OUTPUT_LIMIT',
 'INSPECT_CLOSE_UNCONFIRMED','INSPECT_INVALID_UTF8','INSPECT_STREAM_FAILED','POB2_PUBLIC_ENDGAME_CHECK_FAILED']);
export function validatePublicEndgameCase(row){
 if(row?.fixture!==GEMLING.key)fail();
 if(row.result==='FAIL'){
  if(!exact(row,['fixture','result','reason','component','phase','diagnostic'])||!safeFailures.has(row.reason)||
   ![null,'TREE','GEM','ITEM','SELECTION','DECLARATION','RECORD'].includes(row.component)||
   ![null,'ENGINE_PHASE_BOOTSTRAP','ENGINE_PHASE_IMPORT','ENGINE_PHASE_EVIDENCE'].includes(row.phase)||
   ![null,'R2_ITEM_READBACK','R2_ITEM_SLOT','R2_ITEM_CALC_SLOT','R2_ITEM_IDENTITY','R2_ITEM_MOD_PARSE'].includes(row.diagnostic))fail();
  return row;
 }
 const fixed={fixture:GEMLING.key,sourceSha256:GEMLING.xmlSha256,result:'VERIFIED_PUBLIC_ENDGAME_REPEAT_PARTIAL',
  version:'0.23.1',tree:'0_5',className:'Mercenary',level:100,primaryAscendancy:'Mercenary3',skill:'Twister',
  effectiveEquipmentParity:'NOT_ESTABLISHED',effectiveGemSupportParity:'NOT_ESTABLISHED',
  windows:'NOT_RUN',gui:'NOT_RUN',live:'NOT_RUN',independentReimport:'NOT_RUN',game1_0:'UNVERIFIED'};
 const declared={flags:Object.fromEntries(scenarioKeys.map(k=>[k,true])),explicitInputs:21,questChoices:8,
  activeConsumableSlots:selectedActive,enemyLevelInput:null,enemyLevelPlaceholder:82,
  twisterBaseLevel:20,twisterCorruptLevel:1,effectiveParity:'NOT_ESTABLISHED'};
 if(!exact(row,[...Object.keys(fixed),'context','stats','treeJewels','declaredScenario'])||
  Object.entries(fixed).some(([k,v])=>row[k]!==v)||!same(row.treeJewels,jewelRows)||
  !same(row.declaredScenario,declared)||!exact(row.context,Object.keys(contextFields))||
  !Object.entries(contextFields).every(([k,v])=>field(row.context[k],v))||
  observed(row.context.configSet)!==1||observed(row.context.weaponSet)!==2||observed(row.context.effective)!==true||
  !Number.isInteger(observed(row.context.enemyLevel))||!exact(row.stats,stats)||
  !stats.every(k=>field(row.stats[k],finite))||!positive(row.stats.Life)||
  !(positive(row.stats.TotalDPS)||positive(row.stats.AverageDamage)))fail();
 return row;
}
