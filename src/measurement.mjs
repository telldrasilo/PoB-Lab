// Public bounded projection, no raw XML, notes, paths or arbitrary strings.
export const scenarioKeys=['enemyIsBoss','enemyLevel','conditionEnemyShocked','conditionShockEffect','usePowerCharges','useFrenzyCharges','useEnduranceCharges','powerCharges','frenzyCharges','enduranceCharges','buffOnslaught','buffUnholyMight','buffFortification','conditionFullLife','conditionLeeching','conditionEnemyUnnerved','buffAdrenaline','configLevelMode'];
export const scenarioOf=c=>Object.fromEntries(scenarioKeys.filter(k=>typeof c?.[k]==='boolean'||typeof c?.[k]==='number'&&Number.isFinite(c[k])||typeof c?.[k]==='string'&&c[k].length<=120).map(k=>[k,c[k]]));
export function dpsDetails(skills,full){
 const groups=(skills?.groups??[]).filter(g=>g.enabled!==false&&g.includeInFullDPS===true);
 const rows=(Array.isArray(full?._skillDPS)?full._skillDPS:[]).slice(0,40).filter(r=>typeof r?.dps==='number'&&Number.isFinite(r.dps)).map(r=>({name:String(r.name??'').slice(0,120),dps:r.dps,count:typeof r.count==='number'?r.count:null}));
 return {includedGroupIndices:groups.map(g=>g.index),skillDPS:rows,status:groups.length===0?'NO_GROUPS_MARKED':rows.length===0?'NO_SKILL_BREAKDOWN':'BREAKDOWN_AVAILABLE',note:'CombinedDPS is the selected skill output, not necessarily total build damage. FullDPS requires explicitly included groups and correct counts.'};
}
export function treeDiff(before,after){
 const b=new Set(before.nodes.map(Number)),a=new Set(after.nodes.map(Number));
 return {added:[...a].filter(n=>!b.has(n)).sort((a,b)=>a-b),removed:[...b].filter(n=>!a.has(n)).sort((a,b)=>a-b)};
}
export function masterySelections(tree){
 const m=tree?.masteryEffects;
 if(!m||typeof m!=='object')return {};
 return Object.fromEntries(Object.entries(m).filter(([k,v])=>/^\d+$/.test(k)&&Number.isInteger(Number(v))).map(([k,v])=>[k,Number(v)]));
}
