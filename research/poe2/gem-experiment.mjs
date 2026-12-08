// SPDX-License-Identifier: GPL-3.0-only
// Internal typed single-operation experiment. No caller path, Lua, command,
// persistence, or generic RPC; only a native ordinary active gem level.
import {isDeepStrictEqual} from 'node:util';
import {finishExperiment} from './experiment-result.mjs';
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
export {readExperimentOutcome} from './experiment-result.mjs';
export function verifyGemExperiment(plan,before,after,outcome){
 const {groupIndex,gemIndex,effectId,expectedLevel,level}=plan.operation;
 const gem=before.structure.skillGroups[groupIndex-1]?.gems[gemIndex-1];
 if(!gem||gem.effectId!==effectId||gem.level!==expectedLevel)mismatch();
 return finishExperiment(plan,before,after,outcome,()=>{
  if(gem.support!==false||gem.origin!=='GEM')mismatch();
  const expected=structuredClone(before.structure);
  expected.skillGroups[groupIndex-1].gems[gemIndex-1].level=level;
  if(!isDeepStrictEqual(expected,after.structure))mismatch();
 });
}
