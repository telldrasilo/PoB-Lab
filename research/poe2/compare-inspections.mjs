// SPDX-License-Identifier: GPL-3.0-only
// Descriptive comparison of independently validated internal observations.
// Equal projected context is NOT proof of complete combat equivalence.
// No ranking, scenario inference, item-ID equality or missing-as-zero.
import {isDeepStrictEqual} from 'node:util';
import {OBSERVATION_FIELDS,OBSERVATION_CONTEXT_FIELDS} from './inspection-result.mjs';
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const exactKeys=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&
 Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const percentMetrics=new Set(['Life','LifeUnreserved','Mana','ManaUnreserved','EnergyShield','Armour','Evasion',
 'PhysicalMaximumHitTaken','FireMaximumHitTaken','ColdMaximumHitTaken','LightningMaximumHitTaken',
 'ChaosMaximumHitTaken','TotalEHP','TotalDPS','AverageDamage','Speed','ManaCost','ManaPerSecondCost',
 'LifeCost','LifePerSecondCost','ESCost','ESPerSecondCost']);
const unavailable=new Set(['MISSING','INVALID_TYPE','NONFINITE']);
const observedNumber=x=>x?.status==='OBSERVED'&&typeof x.value==='number'&&Number.isFinite(x.value);
const validField=(x,kind)=>exactKeys(x,['value','status'])&&
 (x.status==='OBSERVED'?(kind==='number'?observedNumber(x):
  typeof x.value==='number'?Number.isFinite(x.value):typeof x.value==='boolean'||typeof x.value==='string'):
  unavailable.has(x.status)&&x.value===null);
function verify(r){
 const o=r?.observation,s=r?.structure;
 if(r?.treeJewels!==undefined||r?.game!=='poe2'||!digest(r.sourceSha256)||o?.game!=='poe2'||o.schemaVersion!==1||
  r.structuralVerification!=='PARTIAL'||r.game1_0!=='UNVERIFIED'||
  !exactKeys(o.context,OBSERVATION_CONTEXT_FIELDS)||!exactKeys(o.stats,OBSERVATION_FIELDS)||
  !Object.values(o.context).every(x=>validField(x,'context'))||
  !Object.values(o.stats).every(x=>validField(x,'number'))||
  s?.schemaVersion!==1||s.coverage!=='ACTIVE_STRUCTURE_CORE_SLOTS_ONLY'||
  !Array.isArray(s.tree?.allocatedNodes)||!Array.isArray(s.skillGroups)||!Array.isArray(s.equipped))
  throw Error('INSPECT_COMPARISON_INVALID');
}
function equipmentProjection(s){
 // itemId is local to the saved build; never compare IDs across builds.
 return new Map(s.equipped.map(({itemId,...item})=>[item.slot,item]));
}
function difference(a,b){
 const keys=[...new Set([...a.keys(),...b.keys()])];
 return keys.flatMap(k=>isDeepStrictEqual(a.get(k),b.get(k))?[]:
  [{key:k,before:a.get(k)??null,after:b.get(k)??null}]);
}
function delta(a,b,name){
 if(!observedNumber(a)||!observedNumber(b))
  return {before:a,after:b,absolute:null,percent:null,status:'UNAVAILABLE'};
 const absolute=b.value-a.value;
 if(!Number.isFinite(absolute))return {before:a,after:b,absolute:null,percent:null,status:'NONFINITE_DELTA'};
 const rawPercent=percentMetrics.has(name)&&a.value>0?absolute/a.value*100:null;
 return {before:a,after:b,absolute,percent:Number.isFinite(rawPercent)?rawPercent:null,status:'DESCRIPTIVE'};
}
export function compareObservedInspections(before,after){
 verify(before);verify(after);
 const a=before.observation,b=after.observation;
 const differences=OBSERVATION_CONTEXT_FIELDS.filter(k=>!isDeepStrictEqual(a.context[k],b.context[k]));
 const unknown=OBSERVATION_CONTEXT_FIELDS.filter(k=>a.context[k].status!=='OBSERVED'||b.context[k].status!=='OBSERVED');
 if(before.structure.activeSkillSet!==after.structure.activeSkillSet)differences.push('activeSkillSet');
 const status=differences.length?'OBSERVED_CONTEXT_MISMATCH':'OBSERVED_CONTEXT_MATCH_PARTIAL';
 // No numerical deltas across mismatched observed scenarios. Structural
 // differences remain useful, and same-context results are still descriptive.
 const stats=differences.length?null:Object.fromEntries(OBSERVATION_FIELDS.map(k=>[k,delta(a.stats[k],b.stats[k],k)]));
 const nodes=s=>new Map(s.tree.allocatedNodes.map(n=>[n.nodeId,n]));
 const groups=s=>new Map(s.skillGroups.map(g=>[g.index,g]));
 // A missing projection is unknown, not an empty set of choices.
 const choices=Array.isArray(before.attributeChoices)&&Array.isArray(after.attributeChoices)?
  difference(new Map(before.attributeChoices),new Map(after.attributeChoices)):null;
 return {game:'poe2',beforeSha256:before.sourceSha256,afterSha256:after.sourceSha256,
  context:{status,differences,unknown,fullEquivalence:'NOT_ESTABLISHED'},stats,
  structure:{coverage:'PARTIAL',nodes:difference(nodes(before.structure),nodes(after.structure)),
   attributeChoices:choices,skillGroups:difference(groups(before.structure),groups(after.structure)),
   equipment:difference(equipmentProjection(before.structure),equipmentProjection(after.structure))},
  ranking:'NOT_PERFORMED',game1_0:'UNVERIFIED'};
}
