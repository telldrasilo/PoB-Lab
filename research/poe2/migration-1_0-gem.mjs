// SPDX-License-Identifier: GPL-3.0-only
// Candidate-only adapter. The trusted caller provides a fresh isolated
// process/root with the exact staged profile for each call. No MCP registration.
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {deflateSync} from 'node:zlib';
import {POE2_PROFILE} from './engine-profile.mjs';
import {decodePob2ImportForIdentity,validateDecodedPob2XmlForIdentity} from './import-build.mjs';
import {MIGRATION_1_0_PROFILE as profile,decodeMigrationDeclarations,decodeMigrationXmlDeclarations,validMigrationNativeReason} from './migration-1_0-profile.mjs';

import {KNIGHT,PRIMARY,swordSets} from './knight-profile.mjs';
export const migrationGemMetrics = Object.freeze([
 'Life','Mana','Spirit','EnergyShield','LifeUnreserved','ManaUnreserved','SpiritUnreserved',
 'EnergyShieldUnreserved','TotalDPS','AverageDamage','Speed','ManaCost','LifeCost','ESCost',
 'LifeRegen','ManaRegen','EnergyShieldRegen','TotalEHP','PhysicalMaximumHitTaken',
 'FireMaximumHitTaken','ColdMaximumHitTaken','LightningMaximumHitTaken','ChaosMaximumHitTaken',
 'FireResist','ColdResist','LightningResist','ChaosResist',
 'LifeLeechRate','ManaLeechRate','EnergyShieldLeechRate','SkillTriggerRate','TriggerRateCap',
]);
const marker='POB2_MIGRATION_GEM_TRIAL_V1\t';
const scope='SELECTED_ORDINARY_GEM_LEVEL';
const contagionMetrics=Object.freeze([...migrationGemMetrics,'TotalDot','TotalDotInstance','ChaosDot','Duration']);
const metricsFor=skillId=>skillId==='ContagionPlayer'?contagionMetrics:migrationGemMetrics;
const hash=text=>createHash('sha256').update(text,'utf8').digest('hex');
function check(ok,reason) { if (!ok) throw Error('POB2_MIGRATION_'+reason); }
const uint=(n,max)=>Number.isSafeInteger(n)&&n>=1&&n<=max;
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const exact=(o,keys)=>object(o)&&keys.length===Object.keys(o).length&&keys.every(k=>Object.hasOwn(o,k));

// Exact display names from the pinned gem registry. Only propose a MAIN
// candidate or correlate Rapid Attacks. Native FindSkillGem resolves all IDs.
const namedGems=new Map([
 ['Charged Slash','ChargedSlashPlayer'],['Bloodied Blade','ChannelledBloodiedBladePlayer'],
 ['Perforate','PerforatePlayer'],['Cyclone','CyclonePlayer'],['Blade Conduit','BladeConduitPlayer'],
 ['Worldcutter','WorldcutterPlayer'],['Rapid Attacks I','SupportRapidAttacksPlayer']
]);
function source(input,format,skillId,decoded=false,knight=false) {
 const structure=decoded?decodeMigrationXmlDeclarations(input,knight):decodeMigrationDeclarations(input,format,knight);
 const configIds=new Set();
 let configSet=null, setId=null, group=0, mainLevel=null;
 let specIndex=0, activeSpec=null, currentItemSet=null;
 const groups=[],equipment=[];
 let selectedGem=null,statSet=null,rapid=false,part=null;
 const ordinarySlots=/^(?:Weapon [12](?: Swap| Set 3)?|Helmet|Body Armour|Gloves|Boots|Amulet|Ring [123]|Belt|Flask [12]|Charm [123])$/;
 function declarations(stack,name,a) {
  const path=stack.join('/');
  if(knight&&path==='PathOfBuilding2/Skills/SkillSet/Skill'&&name==='Gem'&&
    a.skillId===undefined&&a.gemId===undefined&&a.variantId===undefined){
   check(typeof a.nameSpec==='string'&&/^[A-Za-z0-9 :'.-]{1,96}$/.test(a.nameSpec),'GEM_IDENTITY');
  }
  if (path==='PathOfBuilding2'&&name==='Config') {
   check(configSet===null&&/^[1-9]\d{0,9}$/.test(a.activeConfigSet),'CONFIG_SET');
   configSet=Number(a.activeConfigSet);
   check(uint(configSet,2147483647),'CONFIG_SET');
  } else if (path==='PathOfBuilding2/Config'&&name==='ConfigSet') {
   check(configIds.size<30&&/^[1-9]\d{0,9}$/.test(a.id)&&uint(Number(a.id),2147483647)&&
    !configIds.has(a.id),'CONFIG_SET');
   configIds.add(a.id);
  } else if (path==='PathOfBuilding2/Tree'&&name==='Spec') {
   if (++specIndex===structure.expected.activeSpec) {
    const asc=a.ascendancyInternalId??'';
    check(asc===''||/^[A-Za-z][A-Za-z0-9_]{0,79}$/.test(asc),'ASCENDANCY');
    activeSpec={nodeIds:a.nodes===''?[]:a.nodes.split(',').map(Number),
     ascendancyId:asc||null,weaponNodes:structure.treeSpecs[specIndex-1].weaponNodes};
   }
  } else if (path==='PathOfBuilding2/Items'&&name==='ItemSet') {
   currentItemSet=Number(a.id);
  } else if (path==='PathOfBuilding2/Items/ItemSet'&&name==='Slot'&&currentItemSet===structure.activeItemSet&&ordinarySlots.test(a.name)) {
   check(/^(?:0|[1-9]\d{0,9})$/.test(a.itemId)&&Number(a.itemId)<=2147483647,'ITEM');
   equipment.push({slot:a.name,itemId:Number(a.itemId)});
  } else if (path==='PathOfBuilding2/Skills'&&name==='SkillSet') {
   setId=Number(a.id); group=0;
  } else if (path==='PathOfBuilding2/Skills/SkillSet'&&name==='Skill') {
   group++;
   if (setId===structure.activeSkillSet) groups.push({index:group,enabled:a.enabled==='true',gems:[]});
  } else if (path==='PathOfBuilding2/Skills/SkillSet/Skill'&&name==='Gem'&&setId===structure.activeSkillSet) {
   const gems=groups[group-1].gems;
   const byName=knight&&a.skillId===undefined&&a.gemId===undefined&&a.variantId===undefined&&!!a.nameSpec;
   if(byName)a.skillId=namedGems.get(a.nameSpec)??(knight===PRIMARY.id?'name:'+a.nameSpec:null);
   check(gems.length<32&&(byName||/^[A-Za-z][A-Za-z0-9_]{0,95}$/.test(a.skillId))&&
    /^(?:[1-9]\d?|100)$/.test(a.level)&&/^(?:0|[1-9]\d?|100)$/.test(a.quality??'0'),'GEM_IDENTITY');
   gems.push({skillId:a.skillId,level:Number(a.level),quality:Number(a.quality??0),enabled:a.enabled==='true'});
   if(knight&&skillId&&group===structure.mainGroup){
    selectedGem=a.skillId;
    if(a.skillId===skillId){
     check((knight===PRIMARY.id||Object.hasOwn(swordSets,skillId))&&[undefined,'nil'].includes(a.statSetIndex),'GEM_IDENTITY');
     if(a.skillPart!==undefined){
      part=Number(a.skillPart);
      check(uint(part,128)&&String(part)===a.skillPart,'SELECTION');
     }
    }else if(a.skillId==='SupportRapidAttacksPlayer'&&a.enabled==='true')rapid=true;
   }
   if (group===structure.mainGroup&&a.skillId===skillId) {
    check(mainLevel===null&&a.enabled==='true'&&(byName||a.gemId&&a.variantId)&&uint(Number(a.level),20),'GEM_IDENTITY');
    mainLevel=Number(a.level);
   }
  } else if(knight&&skillId&&path==='PathOfBuilding2/Skills/SkillSet/Skill/Gem'&&
    name==='StatSetIndex'&&setId===structure.activeSkillSet&&group===structure.mainGroup&&selectedGem===skillId&&(a.grantedEffect===skillId||skillId.startsWith('name:'))){
   check(statSet===null&&/^[1-9]$/.test(a.index)&&(swordSets[skillId]?.[Number(a.index)-1]||knight===PRIMARY.id&&!Object.hasOwn(swordSets,skillId)),'SELECTION');
   statSet=Number(a.index);
  }
 }
 const {xml}=decoded?validateDecodedPob2XmlForIdentity(input,profile,declarations):
  decodePob2ImportForIdentity(input,format,profile,declarations);
 check((knight||configIds.size===1)&&configIds.has(String(configSet)),'CONFIG_SET');
 check(activeSpec&&(skillId===undefined||mainLevel!==null),'SELECTION');
 check(Buffer.byteLength(xml)<=768*1024,'SOURCE_SIZE');
 return {xml,structure,configSet,mainLevel,activeSpec,groups,equipment,digest:hash(xml),
  knight,statSet:statSet??1,rapid,part};
}
function parseTrial(stdout,requested,skillId,edited,exportXml=edited,supportId) {
 check(typeof stdout==='string'&&Buffer.byteLength(stdout)<=1024*1024,'REPLY');
 const lines=stdout.trimEnd().split(/\r?\n/);
 const frames=lines.filter(l=>l.startsWith(marker));
 check(frames.length===1&&lines.at(-1)===frames[0],'REPLY');
 let envelope;
 try { envelope=JSON.parse(frames[0].slice(marker.length)); } catch { check(false,'REPLY'); }
 if (exact(envelope,['status','reason'])&&envelope.status==='REJECTED') {
  check(validMigrationNativeReason(envelope.reason),'REPLY');
  return {reason:envelope.reason};
 }
 check(exact(envelope,['status','record'])&&envelope.status==='OK','REPLY');
 const r=envelope.record, d=requested.structure, identity=d.expected;
 const keys=['version','tree','target','sourceSha256','structure','skillId','gemLevel','className',
  'characterLevel','selectedSet','effectiveSet','spec','itemSet','skillSet','configSet','mainGroup',
  'enemyLevel','skillPart','boss','stats'];
 if(requested.knight===PRIMARY.id&&skillId.startsWith('name:')){
  check(r?.resolvedName===skillId.slice(5)&&typeof r.skillId==='string'&&/^[A-Za-z][A-Za-z0-9_]{0,95}$/.test(r.skillId),'IDENTITY');
  skillId=r.skillId;
  keys.push('resolvedName');
 }
 const generic=requested.knight===PRIMARY.id&&r?.statSet!==undefined;
 if(requested.knight){
  if(Object.hasOwn(swordSets,skillId)&&!generic)keys.push('sword');else keys.push('statSet');
  if(r?.unmodelledRefresh===true)keys.push('unmodelledRefresh');
 }
 if(skillId==='RaiseZombiePlayer') keys.push('companion');
 if(supportId)keys.push('support');
 check(exact(r,exportXml?[...keys,'xml']:keys),'REPLY');
 const {stats,xml,sourceSha256,gemLevel,companion,support,resolvedName,...context}=r;
 check(r.version===profile.engineVersion&&r.tree===identity.treeVersion&&r.target===identity.targetVersion&&
  sourceSha256===requested.digest&&typeof r.structure==='string'&&/^[a-f0-9]{64}$/.test(r.structure)&&
  r.skillId===skillId&&uint(gemLevel,20)&&(edited||gemLevel===requested.mainLevel)&&r.className===identity.className&&r.characterLevel===identity.level&&
  r.selectedSet===d.selectedWeaponSet&&[1,2].includes(r.selectedSet)&&r.effectiveSet===r.selectedSet&&
  r.spec===identity.activeSpec&&r.itemSet===d.activeItemSet&&r.skillSet===d.activeSkillSet&&
  r.mainGroup===d.mainGroup&&r.configSet===requested.configSet&&uint(r.enemyLevel,100)&&
  (r.boss===null||['None','Boss','Pinnacle','Uber'].includes(r.boss))&&
  (r.skillPart===null||uint(r.skillPart,128)),'IDENTITY');
 if(requested.knight&&(generic||!Object.hasOwn(swordSets,skillId))){
  check(r.statSet===requested.statSet&&(!requested.part||r.skillPart===requested.part),'SELECTION');
 }else if(requested.knight){
  const s=r.sword;
  check(exact(s,['revision','statSet','label','rapidAttacks','requirements','spiritBase','manaPerSecond','lifePerSecond','esPerSecond','weaponId'])&&
   s.revision===KNIGHT.pins.pob&&s.statSet===requested.statSet&&s.label===swordSets[skillId][s.statSet-1]&&
   s.rapidAttacks===requested.rapid&&r.skillPart===requested.part&&
   (uint(s.weaponId,2147483647)||s.weaponId===null&&stats?.TotalDPS===null&&stats.AverageDamage===null)&&
   requested.equipment.some(slot=>slot.slot===(r.selectedSet===1?'Weapon 1':'Weapon 1 Swap')&&slot.itemId===(s.weaponId??0))&&
   exact(s.requirements,['level','Str','Dex','Int'])&&Object.values(s.requirements).every(n=>Number.isInteger(n)&&n>=0&&n<=1000)&&
   [s.spiritBase,s.manaPerSecond,s.lifePerSecond,s.esPerSecond].every(n=>n===null||Number.isFinite(n)),'IDENTITY');
 }
 check(exact(stats,metricsFor(skillId))&&Object.values(stats).every(value=>
  value===null||(typeof value==='string'&&value.length<=32&&
    /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(value)&&Number.isFinite(Number(value)))),'METRICS');
 check(Number(stats.Life)>0,'METRICS');
 if (exportXml) check(typeof xml==='string'&&xml.length>0&&Buffer.byteLength(xml)<=768*1024,'EXPORT');
 const measurement={context,gemLevel,stats};
 if(supportId) {
  const inGroup=requested.groups[d.mainGroup-1].gems.filter(g=>g.skillId===supportId);
  check(exact(support,['skillId','enabled','applied'])&&support.skillId===supportId&&
   typeof support.enabled==='boolean'&&support.applied===support.enabled&&inGroup.length===1&&
   (edited||support.enabled===inGroup[0].enabled)&&gemLevel===requested.mainLevel,'SUPPORT_READBACK');
  measurement.support=support;
 }
 if(skillId==='RaiseZombiePlayer') {
  check(exact(companion,['type','skillId','life','dps'])&&companion.type==='RaisedZombie'&&
   typeof companion.skillId==='string'&&/^[A-Za-z][A-Za-z0-9_]{0,95}$/.test(companion.skillId)&&
   [companion.life,companion.dps].every(n=>typeof n==='string'&&n.length<=32&&
    /^(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(n)&&Number.isFinite(Number(n))&&Number(n)>0),'MINION_READBACK');
  measurement.companion=companion;
 }
 return {measurement,xml};
}

// Internal native boundary: validate source before execution, then correlate
// the bounded native reply with the same decoded XML and operation. The higher
// adapter still owns repeats, cross-trial comparability and cold reimport.
export function validateMigrationTrialSource(request){
 if(request.design===undefined)source(request.xml,'xml',request.skillId,true,request.profileId===PRIMARY.id?PRIMARY.id:request.profileId===KNIGHT.id);
}
export function validateMigrationTrialReply(stdout,request){
 if(request.design!==undefined){
  try{parseDesignReply(stdout);}catch(error){
   if(typeof error?.message==='string'&&error.message.startsWith('POB2_')&&
     validMigrationNativeReason(error.message.slice(5)))return;
   throw error;
  }
  return;
 }
 const original=source(request.xml,'xml',request.skillId,true,request.profileId===PRIMARY.id?PRIMARY.id:request.profileId===KNIGHT.id);
 const edited=request.level!==undefined||request.support?.enabled!==undefined;
 const reply=parseTrial(stdout,original,request.skillId,edited,edited||request.export===true,request.support?.skillId);
 if(reply.reason)return;
 check(request.level===undefined||reply.measurement.gemLevel===request.level,'INCOMPARABLE');
 check(request.support?.enabled===undefined||reply.measurement.support.enabled===request.support.enabled,'SUPPORT_READBACK');
}

// Returning an artifact requires matching the complete private structure and
// all measured fields after independently importing the exact exported bytes.
export function compareMigrationGemLevel(request,runFresh) {
 return compareMigrationEdit(request,runFresh);
}
export function compareMigrationSupport({input,format,skillId,supportId,enabled},runFresh) {
 return compareMigrationEdit({input,format,skillId},runFresh,{skillId:supportId,enabled});
}
async function compareMigrationEdit({input,format,skillId,level},runFresh,support,campaign) {
 check(typeof runFresh==='function'&&typeof skillId==='string'&&/^[A-Za-z][A-Za-z0-9_]{0,95}$/.test(skillId)&&
  (support?support.skillId==='SupportRapidCastingPlayer'&&typeof support.enabled==='boolean':uint(level,20)),'ARGUMENT');
 const original=source(input,format,skillId);
 async function trial(s,edit=false) {
  const mutation=support?{support:{skillId:support.skillId,enabled:edit?support.enabled:undefined}}:{level:edit?level:undefined};
  const bytes=Buffer.from(JSON.stringify({xml:s.xml,skillId,...mutation,campaign}));
  check(bytes.length<=2*1024*1024,'SOURCE_SIZE');
  return parseTrial(await runFresh(bytes),s,skillId,edit,edit,support?.skillId);
 }
 const identity={scope:support?'SELECTED_RAPID_CASTING_SUPPORT':scope,profileId:profile.id,pins:profile.pins,sourceSha256:original.digest};
 const baseline=await trial(original);
 if (baseline.reason) return {...identity,status:'REFUSED',reason:baseline.reason,baseline:null,artifact:null};
 const candidate=await trial(original,true);
 const repeat=await trial(original);
 check(!repeat.reason&&isDeepStrictEqual(baseline.measurement,repeat.measurement),'BASELINE_REPEAT');
 if (candidate.reason) return {...identity,status:'REFUSED',reason:candidate.reason,baseline:baseline.measurement,artifact:null};
 const expectedChange=support?candidate.measurement.support.enabled===support.enabled&&
  baseline.measurement.support.enabled!==support.enabled&&baseline.measurement.gemLevel===candidate.measurement.gemLevel:
  candidate.measurement.gemLevel===level&&baseline.measurement.gemLevel!==level;
 check(expectedChange&&isDeepStrictEqual(baseline.measurement.context,candidate.measurement.context),'INCOMPARABLE');
 if(skillId==='RaiseZombiePlayer') {
  const a=baseline.measurement.companion,b=candidate.measurement.companion;
  check(a.type===b.type&&a.skillId===b.skillId,'INCOMPARABLE');
 }
 const code=deflateSync(Buffer.from(candidate.xml,'utf8')).toString('base64url');
 const artifact=source(code,'code',skillId);
 check(artifact.xml===candidate.xml,'EXPORT');
 const reimport=await trial(artifact);
 check(!reimport.reason&&isDeepStrictEqual(candidate.measurement,reimport.measurement),'REIMPORT');
 const delta={};
 for (const k of metricsFor(skillId)) {
  const a=baseline.measurement.stats[k], b=candidate.measurement.stats[k];
  if (a!==null&&b!==null) {
   const change=Number(b)-Number(a);
   check(Number.isFinite(change),'METRICS');
   delta[k]=change;
  }
 }
 if(skillId==='RaiseZombiePlayer') {
  const a=baseline.measurement.companion,b=candidate.measurement.companion;
  delta.MinionLife=Number(b.life)-Number(a.life);
  delta.MinionTotalDPS=Number(b.dps)-Number(a.dps);
 }
 return {...identity,status:'REIMPORT_VERIFIED',baseline:baseline.measurement,candidate:candidate.measurement,
  delta,artifact:{code,sha256:artifact.digest},uptime:'UNVERIFIED',sustain:'UNVERIFIED'};
}

// Internal optional binding for the existing explicit-game import. Profile routing
// checks every spec before invoking either independently configured executor.
const routingPolicy={...profile,treeVersions:[...POE2_PROFILE.treeVersions,profile.treeVersion]};
// One isolated executor may serve import, design and experiment. Hold its
// admission through repeat and cold reimport, including between native calls.
const executorStates=new WeakMap();
export async function admitMigrationOperation(runFresh,operation) {
 const state=executorStates.get(runFresh);
 check(state!=='quarantined','QUARANTINED');
 check(state!=='busy','BUSY');
 executorStates.set(runFresh,'busy');
 try {
  return await operation();
 } catch(error) {
  if(/TIMEOUT|CLOSE_UNCONFIRMED|TERMINATION_UNVERIFIED|QUARANTINED/.test(error?.message??''))
   executorStates.set(runFresh,'quarantined');
  throw error;
 } finally {
  if(executorStates.get(runFresh)==='busy')executorStates.delete(runFresh);
 }
}
export function createKnightImportAdapter(runFresh){
 return createMigrationImportAdapter({runFresh,knight:true,historicalImport:()=>{throw Error('POB2_MIGRATION_MIXED_PROFILE');}});
}
export function createMigrationImportAdapter({runFresh,historicalImport,knight=false}={}) {
 check(typeof runFresh==='function'&&typeof historicalImport==='function','EXECUTOR');
 return async(input,format)=>{
  let current=false,historical=false;
  decodePob2ImportForIdentity(input,format,routingPolicy,(stack,name,a)=>{
   if(stack.join('/')==='PathOfBuilding2/Tree'&&name==='Spec') {
    if(a.treeVersion===profile.treeVersion)current=true;else historical=true;
   }
  });
  check(!(current&&historical),'MIXED_PROFILE');
  if(historical&&knight===PRIMARY.id)throw Error('POB2_ARCHIVE_PROFILE_REQUIRED');
  if(historical)return historicalImport(input,format);
  return admitMigrationOperation(runFresh,async()=>{
   const {original,inspect}=prepareInspection(input,format,knight,runFresh);
   const first=await inspect(original,true);
   const repeat=await inspect(original,false);
   check(isDeepStrictEqual(first.measurement,repeat.measurement),'BASELINE_REPEAT');
   const code=deflateSync(Buffer.from(first.xml,'utf8')).toString('base64url');
   const {original:exported,inspect:coldInspect}=prepareInspection(code,'code',knight,runFresh);
   const cold=await coldInspect(exported,false);
   check(exported.xml===first.xml&&isDeepStrictEqual(first.measurement,cold.measurement),'REIMPORT');
   const selected=knight===PRIMARY.id?PRIMARY:knight?KNIGHT:profile;
   const disabled=knight&&first.measurement.context.sword?.weaponId===null;
   return {game:'poe2',profileId:selected.id,pins:selected.pins,
    scope:disabled?'DISABLED_MAIN_SKILL':knight===PRIMARY.id?'SELECTED_ACTIVE_GEM':'SINGLE_SET_ORDINARY_ACTIVE_GEM',
    sourceSha256:original.digest,exportSha256:exported.digest,independentReimport:'VERIFIED',
    context:first.measurement.context,gemLevel:first.measurement.gemLevel,stats:first.measurement.stats,
    ...(first.measurement.companion?{companion:first.measurement.companion}:{}),
    tree:original.activeSpec,skills:knight?exported.groups:original.groups,equipment:original.equipment,
    limitations:{...(first.measurement.context.unmodelledRefresh?{bleedingRefresh:'NOT_MODELLED'}:{}),
     ...(original.structure.staleInactiveWeapons?{inactiveWeaponReferences:'MISSING_ITEMS'}:{}),
     ...(disabled?{mainSkill:'DISABLED_NO_WEAPON'}:{}),
     ...(disabled&&first.measurement.context.sword.requirements.level>first.measurement.context.characterLevel?
      {gemLevelRequirement:'UNMET'}:{}),
     gamePatch:'UNVERIFIED',modifierCoverage:'NOT_ESTABLISHED',uptime:'UNVERIFIED',sustain:'UNVERIFIED'}};
  });
 };
}

// A bounded native design brief. The returned code belongs to the measured
// level-two candidate, after a fresh process reimport.
export function parseDesignReply(stdout) {
 check(typeof stdout==='string'&&Buffer.byteLength(stdout)<=1024*1024,'DESIGN_REPLY');
 const lines=stdout.trimEnd().split(/\r?\n/);
 const frames=lines.filter(l=>l.startsWith(marker));
 check(frames.length===1&&frames[0]===lines.at(-1),'DESIGN_REPLY');
 const reply=JSON.parse(frames[0].slice(marker.length));
 if(exact(reply,['status','reason'])&&reply.status==='REJECTED'&&validMigrationNativeReason(reply.reason))
  throw Error('POB2_'+reply.reason);
 check(exact(reply,['status','record'])&&reply.status==='OK'&&
  exact(reply.record,['xml','sourceSha256','weaponId']),'DESIGN_REPLY');
 const {xml,sourceSha256,weaponId}=reply.record;
 check(typeof xml==='string'&&Buffer.byteLength(xml)<=768*1024&&uint(weaponId,2147483647)&&hash(xml)===sourceSha256,'DESIGN_REPLY');
 const input=deflateSync(Buffer.from(xml,'utf8')).toString('base64url');
 const skillId='LightningArrowPlayer';
 const prepared=source(input,'code',skillId);
 check(prepared.structure.expected.className==='Ranger'&&prepared.structure.expected.level===12&&
  prepared.mainLevel===1&&prepared.equipment.some(s=>s.slot==='Weapon 1'&&s.itemId===weaponId),'DESIGN_IDENTITY');
 return {input,skillId,weaponId};
}
export async function designMigrationRanger(runFresh) {
 const briefId='ranger-lightning-arrow-campaign';
 const stdout=await runFresh(Buffer.from(JSON.stringify({design:briefId})));
 const {input,skillId,weaponId}=parseDesignReply(stdout);
 const result=await compareMigrationEdit({input,format:'code',skillId,level:2},runFresh,undefined,'act1-unclaimed');
 check(result.status==='REIMPORT_VERIFIED'&&result.delta.TotalDPS>0&&
  Number(result.baseline.stats.ManaCost)>0&&Number(result.candidate.stats.ManaCost)>0&&
  result.baseline.context.enemyLevel===12&&result.baseline.context.boss==='None'&&
  result.baseline.context.selectedSet===1&&[result.baseline,result.candidate].every(({stats})=>
   stats.Spirit==='1'&&['FireResist','ColdResist','LightningResist'].every(key=>stats[key]==='0')),'DESIGN_READBACK');
 return {briefId,campaign:{act:1,resistancePenalty:0,configuredQuestRewardsClaimed:0,passivePointsSpent:0},
  equipment:[{slot:'Weapon 1',base:'Crude Bow',rarity:'NORMAL',itemId:weaponId}],
  ...result};
}

function prepareInspection(input,format,knight,runFresh){
 const preflight=source(input,format,undefined,false,knight);
 const main=preflight.groups[preflight.structure.mainGroup-1];
 check(main?.enabled&&main.gems.length>0,'MAIN_SKILL_UNSUPPORTED');
 // The ordinal is only a candidate. Native readback must independently
 // establish that this exact gem drives MAIN, or refuse the operation.
 const skillId=main.gems.find(g=>g.enabled)?.skillId;
 check(skillId,'MAIN_SKILL_UNSUPPORTED');
 const original=source(input,format,skillId,false,knight);
 async function inspect(s,save) {
  const bytes=Buffer.from(JSON.stringify({xml:s.xml,skillId,export:save,...(knight===PRIMARY.id&&Object.hasOwn(swordSets,skillId)?{sword:true}:{}),...(knight?{profileId:knight===PRIMARY.id?PRIMARY.id:KNIGHT.id}:{})}));
  check(bytes.length<=2*1024*1024,'SOURCE_SIZE');
  const reply=parseTrial(await runFresh(bytes),s,skillId,false,save);
  if(reply.reason)throw Error('POB2_'+reply.reason);
  return reply;
 }
 return {original,inspect};
}
export async function verifyPrimaryArtifact(code,runFresh){
 const {original,inspect}=prepareInspection(code,'code',PRIMARY.id,runFresh);
 return (await inspect(original,false)).measurement.context;
}
