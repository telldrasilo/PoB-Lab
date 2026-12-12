// SPDX-License-Identifier: GPL-3.0-only
// Internal fixed public-fixture evidence. The two inspections must already
// have passed managed native readback in independently prepared roots.
import {isDeepStrictEqual} from 'node:util';
const fail=()=>{throw Error('POB2_PUBLIC_REPEAT_MISMATCH');};
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const observed=f=>f?.status==='OBSERVED'?f.value:undefined;
const positive=f=>typeof observed(f)==='number'&&Number.isFinite(observed(f))&&observed(f)>0;
export function verifyPublicCampaignRepeat(fixture,first,second){
 if(!digest(fixture?.sourceSha256)||!['oracle25','mercenary41'].includes(fixture.key)||
  !first||!second||!isDeepStrictEqual(first,second))fail();
 const {observation:o,structure:s}=first;
 const c=o?.context;
 const declared={version:'0.23.1',targetVersion:'0_1',tree:'0_5',level:fixture.level,
  class:fixture.className,primaryAscendancy:fixture.ascendancy,autoLevel:false,
  activeSpec:1,itemSet:1,configSet:1,mainGroup:fixture.mainGroup,skill:fixture.skill,effective:true};
 if(first.game!=='poe2'||first.sourceSha256!==fixture.sourceSha256||
  first.declaredActiveStructure!=='VERIFIED_NATIVE_ACTIVE_SUBSET'||first.structuralVerification!=='PARTIAL'||
  first.game1_0!=='UNVERIFIED'||o?.game!=='poe2'||o.schemaVersion!==1||
  Object.entries(declared).some(([k,v])=>observed(c?.[k])!==v)||
  !isDeepStrictEqual(first.setCatalog,{specCount:1,skillSetIds:[1],itemSetIds:[1]})||
  s?.schemaVersion!==1||s.coverage!=='ACTIVE_STRUCTURE_CORE_SLOTS_ONLY'||s.activeSkillSet!==1||
  s.omittedOccupiedSlots!==0||s.tree?.allocatedNodes?.length!==fixture.nodes||
  first.attributeChoices?.length!==fixture.attrs||s.skillGroups?.length!==fixture.groups||
  s.skillGroups.reduce((n,g)=>n+g.gems.length,0)!==fixture.gems||
  first.inventory?.length!==fixture.items||s.equipped?.length!==fixture.items||
  !positive(o.stats?.Life)||!(positive(o.stats?.TotalDPS)||positive(o.stats?.AverageDamage)))fail();
 // No PlayerStat/cache comparisons, raw item/gem text, full equivalence or
 // mutation acceptance. Report only fixed-case projected engine observations.
 return {fixture:fixture.key,sourceSha256:fixture.sourceSha256,
  result:'VERIFIED_PUBLIC_CAMPAIGN_REPEAT_PARTIAL',version:observed(c.version),tree:observed(c.tree),
  className:observed(c.class),level:observed(c.level),primaryAscendancy:observed(c.primaryAscendancy),
  skill:observed(c.skill),context:Object.fromEntries(['configSet','weaponSet','skillPart','enemyLevel','boss','effective','buffs','combat'].map(k=>[k,c[k]])),
  stats:Object.fromEntries(['Life','EnergyShield','Mana','Spirit','TotalDPS','AverageDamage'].map(k=>[k,o.stats[k]])),
  windows:'NOT_RUN',gui:'NOT_RUN',live:'NOT_RUN',independentReimport:'NOT_RUN',game1_0:'UNVERIFIED'};
}
