// SPDX-License-Identifier: GPL-3.0-only
import {KNIGHT,swordSets} from './knight-profile.mjs';

const rules=[
 ['ChargedSlashPlayer','Charged Slash','uses','Ready Stance','заряженный разрез','Readied spin and projectiles require Ready Stance.'],
 ['ChannelledBloodiedBladePlayer','Bloodied Blade','consumes','Parried','окровавленный клинок','Consume Parried on hit or spend a Frenzy Charge for explosions.'],
 ['PerforatePlayer','Perforate','uses','Blood Sand','перфорация пронзание','Drill and stance sets are distinct from the first strikes.'],
 ['CyclonePlayer','Cyclone','uses','Blood Sand','вихрь циклон','Blood Ground can grant Blood-Enhanced. Stance bonuses are conditional. Do not add them to base DPS.'],
 ['BladeConduitPlayer','Blade Conduit','grants','Shocked Ground','проводник клинок','A lightning nova can leave Shocked Ground. Uptime is unknown.'],
 ['WorldcutterPlayer','Worldcutter','uses','Blood Sand','рассекатель миров','Channel and release with a two-handed sword. Blood Stance creates Blood Ground.'],
 ['CulturalBannerVaalPlayer','Vaal Standard','grants','Blood Ground','знамя ваал кровавая земля','Bannerlord of the Vaal and a placed banner are needed. No assumed overlap.'],
 ['HonourboundBladeEmpowermentPlayer','Honourbound','consumes','Valour','доблесть честь','Trigger at maximum Valour. Strikes spend five Valour for Waves of Justice.'],
 ['SquireCompanionPlayer','Summon Squire','grants','Squire','оруженосец','Esteemed Mentor grants a companion. Equipment, commands and skill use require separate evidence.'],
];
const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export function lookupKnight({query,relation,limit=12}){
 const words=normalize(query).split(' ').filter(Boolean);
 const found=[];
 for(const [id,name,kind,effect,aliases,prerequisite] of rules){
  const statSets=swordSets[id]??[];
  const path='src/Data/Skills/'+(statSets.length?'act_str':'other')+'.lua';
  const label=normalize([id,name,effect,aliases,prerequisite,...statSets].join(' '));
  if((relation&&relation!==kind)||!words.length||!words.every(w=>label.includes(w)))continue;
  found.push({kind:'skill-rule',id,name,relation:kind,effect,prerequisite,statSets,profileId:KNIGHT.id,
   evidence:{source:'PINNED_ENGINE_DEFINITION',measured:false,inGame:'UNVERIFIED'},
   provenance:{revision:KNIGHT.pins.pob,path,key:id,
    url:'https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/'+KNIGHT.pins.pob+'/'+path}});
 }
 return {profile:KNIGHT,status:found.length?'PARTIAL_CATALOG':'QUERY_NOT_INDEXED',entries:found.slice(0,limit),
  truncated:found.length>limit,coverage:{pinnedSkillRules:rules.length}};
}
