// SPDX-License-Identifier: GPL-3.0-only
// Candidate-only adapter. The trusted caller provides a fresh isolated
// process/root with the exact staged profile for each call. No MCP registration.
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {deflateSync} from 'node:zlib';
import {decodePob2ImportForIdentity} from './import-build.mjs';
import {MIGRATION_1_0_PROFILE as profile, decodeMigrationDeclarations} from './migration-1_0-profile.mjs';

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
const hash=text=>createHash('sha256').update(text,'utf8').digest('hex');
function check(ok,reason) { if (!ok) throw Error('POB2_MIGRATION_'+reason); }
const uint=(n,max)=>Number.isSafeInteger(n)&&n>=1&&n<=max;
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const exact=(o,keys)=>object(o)&&keys.length===Object.keys(o).length&&keys.every(k=>Object.hasOwn(o,k));

function source(input,format,skillId) {
 const structure=decodeMigrationDeclarations(input,format);
 let configSet=null, configCount=0, setId=null, group=0, mainLevel=null;
 function declarations(stack,name,a) {
  const path=stack.join('/');
  if (path==='PathOfBuilding2'&&name==='Config') {
   check(configSet===null&&/^[1-9]\d{0,9}$/.test(a.activeConfigSet),'CONFIG_SET');
   configSet=Number(a.activeConfigSet);
   check(uint(configSet,2147483647),'CONFIG_SET');
  } else if (path==='PathOfBuilding2/Config'&&name==='ConfigSet') {
   check(++configCount===1&&String(configSet)===a.id,'CONFIG_SET');
  } else if (path==='PathOfBuilding2/Skills'&&name==='SkillSet') {
   setId=Number(a.id); group=0;
  } else if (path==='PathOfBuilding2/Skills/SkillSet'&&name==='Skill') {
   group++;
  } else if (path==='PathOfBuilding2/Skills/SkillSet/Skill'&&name==='Gem'&&
             setId===structure.activeSkillSet&&group===structure.mainGroup&&a.skillId===skillId) {
   check(mainLevel===null&&a.enabled==='true'&&a.gemId&&a.variantId&&/^(?:[1-9]|1[0-9]|20)$/.test(a.level),'GEM_IDENTITY');
   mainLevel=Number(a.level);
  }
 }
 const {xml}=decodePob2ImportForIdentity(input,format,profile,declarations);
 check(configCount===1&&mainLevel!==null,'SELECTION');
 check(Buffer.byteLength(xml)<=768*1024,'SOURCE_SIZE');
 return {xml,structure,configSet,mainLevel,digest:hash(xml)};
}
function parseTrial(stdout,requested,skillId,edited) {
 check(typeof stdout==='string'&&Buffer.byteLength(stdout)<=1024*1024,'REPLY');
 const lines=stdout.trimEnd().split(/\r?\n/);
 const frames=lines.filter(l=>l.startsWith(marker));
 check(frames.length===1&&lines.at(-1)===frames[0],'REPLY');
 let envelope;
 try { envelope=JSON.parse(frames[0].slice(marker.length)); } catch { check(false,'REPLY'); }
 if (exact(envelope,['status','reason'])&&envelope.status==='REJECTED') {
  check(typeof envelope.reason==='string'&&/^MIGRATION_[A-Z_]{1,50}$/.test(envelope.reason),'REPLY');
  return {reason:envelope.reason};
 }
 check(exact(envelope,['status','record'])&&envelope.status==='OK','REPLY');
 const r=envelope.record, d=requested.structure, identity=d.expected;
 const keys=['version','tree','target','sourceSha256','structure','skillId','gemLevel','className',
  'characterLevel','selectedSet','effectiveSet','spec','itemSet','skillSet','configSet','mainGroup',
  'enemyLevel','skillPart','boss','stats'];
 check(exact(r,edited?[...keys,'xml']:keys),'REPLY');
 const {stats,xml,sourceSha256,gemLevel,...context}=r;
 check(r.version===profile.engineVersion&&r.tree===identity.treeVersion&&r.target===identity.targetVersion&&
  sourceSha256===requested.digest&&typeof r.structure==='string'&&/^[a-f0-9]{64}$/.test(r.structure)&&
  r.skillId===skillId&&uint(gemLevel,20)&&(edited||gemLevel===requested.mainLevel)&&r.className===identity.className&&r.characterLevel===identity.level&&
  r.selectedSet===d.selectedWeaponSet&&[1,2].includes(r.selectedSet)&&r.effectiveSet===r.selectedSet&&
  r.spec===identity.activeSpec&&r.itemSet===d.activeItemSet&&r.skillSet===d.activeSkillSet&&
  r.mainGroup===d.mainGroup&&r.configSet===requested.configSet&&uint(r.enemyLevel,100)&&
  (r.boss===null||['None','Boss','Pinnacle','Uber'].includes(r.boss))&&
  (r.skillPart===null||uint(r.skillPart,128)),'IDENTITY');
 check(exact(stats,migrationGemMetrics)&&Object.values(stats).every(value=>
  value===null||(typeof value==='string'&&value.length<=32&&
    /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(value)&&Number.isFinite(Number(value)))),'METRICS');
 check(Number(stats.Life)>0,'METRICS');
 if (edited) check(typeof xml==='string'&&xml.length>0&&Buffer.byteLength(xml)<=768*1024,'EXPORT');
 return {measurement:{context,gemLevel,stats},xml};
}

// Returning an artifact requires matching the complete private structure and
// all measured fields after independently importing the exact exported bytes.
export async function compareMigrationGemLevel({input,format,skillId,level},runFresh) {
 check(typeof runFresh==='function'&&typeof skillId==='string'&&/^[A-Za-z][A-Za-z0-9_]{0,95}$/.test(skillId)&&uint(level,20),'ARGUMENT');
 const original=source(input,format,skillId);
 async function trial(s,newLevel) {
  const bytes=Buffer.from(JSON.stringify({xml:s.xml,skillId,level:newLevel}));
  check(bytes.length<=2*1024*1024,'SOURCE_SIZE');
  return parseTrial(await runFresh(bytes),s,skillId,newLevel!==undefined);
 }
 const identity={scope,profileId:profile.id,pins:profile.pins,sourceSha256:original.digest};
 const baseline=await trial(original);
 if (baseline.reason) return {...identity,status:'REFUSED',reason:baseline.reason,baseline:null,artifact:null};
 const candidate=await trial(original,level);
 const repeat=await trial(original);
 check(!repeat.reason&&isDeepStrictEqual(baseline.measurement,repeat.measurement),'BASELINE_REPEAT');
 if (candidate.reason) return {...identity,status:'REFUSED',reason:candidate.reason,baseline:baseline.measurement,artifact:null};
 check(candidate.measurement.gemLevel===level&&baseline.measurement.gemLevel!==level&&
  isDeepStrictEqual(baseline.measurement.context,candidate.measurement.context),'INCOMPARABLE');
 const code=deflateSync(Buffer.from(candidate.xml,'utf8')).toString('base64url');
 const artifact=source(code,'code',skillId);
 check(artifact.xml===candidate.xml,'EXPORT');
 const reimport=await trial(artifact);
 check(!reimport.reason&&isDeepStrictEqual(candidate.measurement,reimport.measurement),'REIMPORT');
 const delta={};
 for (const k of migrationGemMetrics) {
  const a=baseline.measurement.stats[k], b=candidate.measurement.stats[k];
  if (a!==null&&b!==null) {
   const change=Number(b)-Number(a);
   check(Number.isFinite(change),'METRICS');
   delta[k]=change;
  }
 }
 return {...identity,status:'REIMPORT_VERIFIED',baseline:baseline.measurement,candidate:candidate.measurement,
  delta,artifact:{code,sha256:artifact.digest},uptime:'UNVERIFIED',sustain:'UNVERIFIED'};
}
