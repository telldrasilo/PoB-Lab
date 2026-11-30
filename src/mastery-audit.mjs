// Narrow read-only audit of an exact selected passive effect. Do not guess
// whether unsupported or scenario-dependent conditions are permanently wasted.
import {masterySelections} from './measurement.mjs';
export const LIFE_ARMOUR_EFFECT='15% increased maximum life if there are no life modifiers on equipped body armour';
export const FIRE_IGNITE_EFFECT='critical strikes do not inherently ignite, 100% increased damage with hits against ignited enemies';
const FIRE_IGNITE_EFFECT_ID=6216;
const positive=n=>Number.isSafeInteger(n)&&n>0;
const boundedText=(v,n)=>typeof v==='string'?v.slice(0,n):null;
const list=v=>Array.isArray(v)?v:[];
// Consume only the already projected MAIN observation, and cross-check
// its explicit input against the scenario from the same inspection.
function igniteCondition(observation){
 const rows=observation?.enemyAilmentState,scenario=observation?.scenario;
 const names=['Ignite','Chill','Freeze','Shock','Scorch','Brittle','Sap'];
 if(!Array.isArray(rows)||rows.length!==names.length||names.some((name,i)=>rows[i]?.name!==name)||!scenario||typeof scenario!=='object'||Array.isArray(scenario))return null;
 const row=rows[0],hasConfigured=Object.hasOwn(scenario,'conditionEnemyIgnited'),configured=hasConfigured?scenario.conditionEnemyIgnited:null;
 if(hasConfigured&&typeof configured!=='boolean'||row.configured!==configured||typeof row.effective!=='boolean'||
    row.configured_magnitude!==null||row.applied_magnitude!==null)return null;
 return {configured:row.configured,effective:row.effective};
}
export function projectMasteryAudit(tree,engine,combatObservation){
 const nodes=new Set(list(tree?.nodes).filter(positive)),selections=masterySelections(tree);
 const allocated=Object.entries(selections).map(([n,e])=>[Number(n),e])
  .filter(([n,e])=>nodes.has(n)&&positive(e)).sort(([a],[b])=>a-b);
 const options=list(engine?.masteries);
 const findings=allocated.slice(0,30).map(([nodeId,effectId])=>{
  const matches=options.filter(m=>m?.nodeId===nodeId);
  const selected=matches.length===1&&matches[0].allocatedEffect===effectId?matches[0]:null;
  const effects=list(selected?.availableEffects).filter(e=>e?.effectId===effectId);
  const effect=effects.length===1&&typeof effects[0].stat==='string'?effects[0].stat:null;
  const common={nodeId,effectId,nodeName:boundedText(selected?.nodeName,120),description:boundedText(effect,250)};
  if(effect===null)return {...common,status:'unknown',reason:'SELECTION_EVIDENCE_INCOMPLETE'};
  if(tree.treeVersion==='3_30'&&effectId===FIRE_IGNITE_EFFECT_ID&&effect.trim().toLowerCase()===FIRE_IGNITE_EFFECT){
   const ignite=igniteCondition(combatObservation);
   return {...common,status:'conditional',
    reason:ignite===null?'EFFECTIVE_IGNITE_UNOBSERVED':ignite.effective?'EFFECTIVE_IGNITE_ON':'EFFECTIVE_IGNITE_OFF',
    scope:'CONDITIONAL_HIT_BONUS_ONLY',
    evidence:{ignite,uptime:'UNVERIFIED',inherent_critical_ignite:'DISABLED_BY_SELECTED_EFFECT'},
    suggestedAction:'COMPARE_MATCHED_IGNITE_SCENARIOS'};
  }
  if(effect.trim().toLowerCase()!==LIFE_ARMOUR_EFFECT)
   return {...common,status:'unknown',reason:'CONDITION_NOT_IMPLEMENTED'};
  const observation=engine?.bodyArmourLifeCondition;
  const hasLife=observation?.status==='OBSERVED'&&typeof observation.hasLifeModifier==='boolean'?observation.hasLifeModifier:null;
  if(hasLife===null)return {...common,status:'unknown',reason:observation?.status==='NO_EFFECTIVE_BODY_ARMOUR'?'NO_EFFECTIVE_BODY_ARMOUR':'ITEM_CONDITION_UNOBSERVED',slot:'Body Armour'};
  return {...common,status:hasLife?'inactive':'active',
   reason:hasLife?'EFFECTIVE_BODY_ARMOUR_HAS_LIFE_MODIFIER':'EFFECTIVE_BODY_ARMOUR_HAS_NO_LIFE_MODIFIER',
   scope:'ITEM_CONDITION_ONLY',slot:'Body Armour',evidence:{enginePredicate:'Item.FindModifierSubstring',hasLifeModifier:hasLife},
   suggestedAction:hasLife?'REVIEW_MASTERY_OR_BODY_ARMOUR':null};
 });
 return {scope:'SELECTED_MASTERY_CONDITIONS_ONLY',allocatedCount:allocated.length,truncated:allocated.length>30,
  findings,note:'Active means the checked condition is satisfied, not proof of net benefit. Conditional effects are not refund candidates solely because the current scenario is off. Unknown is not inactive.'};
}
