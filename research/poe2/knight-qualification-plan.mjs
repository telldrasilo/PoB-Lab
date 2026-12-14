// SPDX-License-Identifier: GPL-3.0-only
import {knightStages} from './knight-profile.mjs';

export function knightQualificationPlan(name){
 const early=knightStages.filter(level=>level<=22);
 const late=knightStages.filter(level=>level>22);
 switch(name){
  case 'all':return {name,stages:knightStages,rows:19,controls:true,primary:true};
  case 'early':return {name,stages:early,rows:12,controls:false,primary:false};
  case 'late':return {name,stages:late,rows:7,controls:true,primary:true};
  default:throw Error('INVALID_KNIGHT_QUALIFICATION_SHARD');
 }
}
