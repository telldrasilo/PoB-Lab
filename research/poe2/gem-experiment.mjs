// SPDX-License-Identifier: GPL-3.0-only
// Internal typed single-operation experiment. No caller path, Lua, command,
// persistence, or generic RPC; only a native ordinary active gem level.
import {isDeepStrictEqual} from 'node:util';
import {compareObservedInspections} from './compare-inspections.mjs';
const invalid=()=>{throw Error('POB2_EXPERIMENT_INVALID');};
const mismatch=()=>{throw Error('POB2_EXPERIMENT_MISMATCH');};
const integer=(n,lo,hi)=>Number.isInteger(n)&&n>=lo&&n<=hi;
export function prepareGemExperiment(declarations,operation){
 const keys=['type','groupIndex','gemIndex','effectId','expectedLevel','level'];
 if(!operation||typeof operation!=='object'||Array.isArray(operation)||
  Object.keys(operation).length!==keys.length||keys.some(k=>!Object.hasOwn(operation,k))||
  operation.type!=='set_gem_level'||!integer(operation.groupIndex,1,32)||
  !integer(operation.gemIndex,1,12)||!integer(operation.expectedLevel,1,20)||
  !integer(operation.level,1,20)||operation.level===operation.expectedLevel||
  typeof operation.effectId!=='string'||!/^[A-Za-z0-9_./:-]{1,120}$/.test(operation.effectId))invalid();
 const {groupIndex,gemIndex,effectId,expectedLevel,level}=operation;
 const group=declarations.groups[groupIndex-1],gem=group?.gems[gemIndex-1];
 if(!group?.enabled||group.provided||!gem?.enabled||!gem.gameId||!gem.variantId||
  gem.effectId!==effectId||gem.level!==expectedLevel)invalid();
 const expected=structuredClone(declarations);
 expected.groups[groupIndex-1].gems[gemIndex-1].level=level;
 return {operation:{type:'set_gem_level',groupIndex,gemIndex,effectId,expectedLevel,level},
  wire:[groupIndex,gemIndex,effectId,expectedLevel,level],expected};
}
export function readExperimentOutcome(stdout){
 if(typeof stdout!=='string'||Buffer.byteLength(stdout)>1024*1024)mismatch();
 const rows=stdout.split(/\r?\n/).filter(x=>x.startsWith('POB2_EXPERIMENT_V1'));
 if(rows.length!==1)mismatch();
 const parts=rows[0].split('\t');
 if(parts.length!==3||parts[0]!=='POB2_EXPERIMENT_V1')mismatch();
 if(parts[1]==='APPLIED'&&parts[2]==='NONE')return {status:'APPLIED',reason:null};
 if(parts[1]==='REJECTED'&&['R2_GEM_REQUIREMENT','R2_GEM_REQUIREMENT_UNKNOWN',
  'R2_INVALID_GEM_LEVEL','R2_UNSUPPORTED_GEM','R2_GEM_IDENTITY','R2_INVALID_GEM_INDEX'].includes(parts[2]))
  return {status:'REJECTED',reason:parts[2]};
 mismatch();
}
export function verifyGemExperiment(plan,before,after,outcome){
 if(before.sourceSha256!==after.sourceSha256||
  before.declaredActiveStructure!=='VERIFIED_NATIVE_ACTIVE_SUBSET'||
  after.declaredActiveStructure!=='VERIFIED_NATIVE_ACTIVE_SUBSET')mismatch();
 const {groupIndex,gemIndex,effectId,expectedLevel,level}=plan.operation;
 const gem=before.structure.skillGroups[groupIndex-1]?.gems[gemIndex-1];
 if(!gem||gem.effectId!==effectId||gem.level!==expectedLevel)mismatch();
 if(outcome.status==='REJECTED'){
  if(!outcome.reason||!isDeepStrictEqual(before,after))mismatch();
 }else if(outcome.status==='APPLIED'&&outcome.reason===null){
  if(gem.support!==false||gem.origin!=='GEM')mismatch();
  const expected=structuredClone(before.structure);
  expected.skillGroups[groupIndex-1].gems[gemIndex-1].level=level;
  if(!isDeepStrictEqual(expected,after.structure))mismatch();
  // Preserve actual main skill, class, build and configured scenario, including
  // selected skill/part. Effective ailments may change and are reported by
  // the existing conservative observed-context comparator.
  for(const key of ['version','targetVersion','tree','class','level','autoLevel','activeSpec','itemSet',
   'configSet','weaponSet','mainGroup','skill','skillPart','enemyLevel','boss','effective','buffs','combat',
   'configuredShock','configuredShockEffect']){
   if(!isDeepStrictEqual(before.observation.context[key],after.observation.context[key]))mismatch();
  }
 }else mismatch();
 return {game:'poe2',operation:plan.operation,status:outcome.status,reason:outcome.reason,
  before,after,comparison:compareObservedInspections(before,after),
  candidatePersistence:'NOT_PERFORMED',independentReimport:'NOT_RUN',game1_0:'UNVERIFIED'};
}
