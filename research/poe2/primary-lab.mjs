// SPDX-License-Identifier: GPL-3.0-only
// One current calculation binding. Historical IDs are handled separately by the gateway.
import {PRIMARY} from './primary-profile.mjs';
import {projectKnightStage} from './knight-stages.mjs';
import {createMigrationImportAdapter,admitMigrationOperation,parseDesignReply} from './migration-1_0-gem.mjs';
import {MIGRATION_1_0_PROFILE} from './migration-1_0-profile.mjs';
import {BRIEF_ID,CURRENT_SOURCE_PROFILE} from './build-lab-plan.mjs';
import {createBuildLabService,LOOKUP,DESIGN,buildLabTools,validBuildLabArguments} from './build-lab-service.mjs';
import {createBuildExperimentService} from './build-experiment-result.mjs';
import {lookupMigrationReferences} from './migration-reference-lookup.mjs';
import {lookupKnight} from './knight-lookup.mjs';
import {validTechniqueLookup,lookupTechniques} from './build-techniques.mjs';
import {EXPERIMENT,validPrimaryExperiment,primaryExperimentSchema,experimentTool,
 migrationDesignSchema,validMigrationDesignArguments,rangerRequirements} from './build-experiment-contract.mjs';

const stageLevel = {type:'integer',minimum:1,maximum:100,description:'Explicit single Level N slice only. Omit to retain the complete saved build.'};
const current=schema=>({...schema,required:schema.required.filter(k=>k!=='profileId'),
 properties:{...schema.properties,profileId:{const:PRIMARY.id}}});
export function primaryTools({experiments,desktop,archives}){
 const merged=[];
 for(const tool of [...buildLabTools,experimentTool]){
  if(tool.name!==LOOKUP&&!experiments)continue;
  const old=archives.find(t=>t.name===tool.name)?.inputSchema;
  let variants;
  if(tool.name===EXPERIMENT){
   const source={...primaryExperimentSchema,properties:{...primaryExperimentSchema.properties,stageLevel}};
   variants=[source];
   if(desktop){
    const {input,format,...properties}=source.properties;
    variants.push({...source,required:[...source.required.filter(k=>!['input','format'].includes(k)),'build_name','source_file_sha256'],
     properties:{...properties,build_name:{type:'string',minLength:1,maxLength:255},source_file_sha256:{type:'string',pattern:'^[a-f0-9]{64}$'}}});
   }
  }else if(tool.name===DESIGN)variants=[current(tool.inputSchema),current(migrationDesignSchema)];
  else{
   const schema=current(tool.inputSchema);
   schema.properties.kind={const:'techniques'};
   schema.not={required:['kind','relation']};
   variants=[schema];
  }
  if(old)variants.push(...(old.oneOf??[old]));
  merged.push({...tool,description:(tool.name===DESIGN?'Compare Witch or Lightning Arrow Ranger campaign variants. Empty availability previews requirements.':tool.description)+
   ' Omit profileId for the accepted PoE 2 engine. Other revisions require explicit replay.',
   inputSchema:{type:'object',oneOf:variants}});
 }
 return merged;
}
export function validPrimaryCall(name,args,desktop){
 if(Object.hasOwn(args,'profileId')&&args.profileId!==PRIMARY.id)return false;
 const archived={...args,profileId:CURRENT_SOURCE_PROFILE.id};
 if(name===LOOKUP)return args.kind===undefined?validBuildLabArguments(name,archived):validTechniqueLookup(archived);
 if(name===DESIGN)return validBuildLabArguments(name,archived)||validMigrationDesignArguments({...args,profileId:MIGRATION_1_0_PROFILE.id});
 if(name!==EXPERIMENT)return false;
 const {stageLevel:level,build_name,source_file_sha256,...rest}=args;
 if(level!==undefined&&(!Number.isInteger(level)||level<1||level>100))return false;
 if(build_name===undefined)return source_file_sha256===undefined&&validPrimaryExperiment(rest);
 return Boolean(desktop&&typeof build_name==='string'&&build_name.length>0&&build_name.length<=255&&
  typeof source_file_sha256==='string'&&/^[a-f0-9]{64}$/.test(source_file_sha256)&&
  !('input' in rest)&&!('format' in rest)&&validPrimaryExperiment({...rest,input:'local',format:'code'}));
}
function lookup(args){
 if(args.kind==='techniques'){
  const result=lookupTechniques({...args,profileId:CURRENT_SOURCE_PROFILE.id});
  return {...result,profile:PRIMARY,corpusProfile:result.profile,currentProfileCalculation:'NOT_RUN'};
 }
 const a=lookupKnight(args),b=lookupMigrationReferences(args,PRIMARY),limit=args.limit??12;
 const entries=[...a.entries.map(row=>({...row,profileId:PRIMARY.id})),...b.entries];
 return {...b,profile:PRIMARY,entries:entries.slice(0,limit),status:entries.length?'PARTIAL_CATALOG':'QUERY_NOT_INDEXED',
  truncated:a.truncated||b.truncated||entries.length>limit,coverage:{...b.coverage,attackRules:a.coverage.pinnedSkillRules}};
}
export function createPrimaryLab(runFresh){
 const inspect=createMigrationImportAdapter({runFresh,knight:PRIMARY.id,historicalImport:()=>{throw Error('POB2_ARCHIVE_PROFILE_REQUIRED');}});
 const experiment=createBuildExperimentService({runIsolatedTrial:runFresh,primary:true});
 const witch=createBuildLabService({runIsolatedTrial:runFresh,primary:true});
 async function source(input,format,level,fn){
  if(level===undefined)return fn(input,format);
  const slice=projectKnightStage(input,format,level,true);
  return {...await fn(slice.code,'code'),loadout:{level,originalSha256:slice.originalSha256,scope:'SINGLE_LINKED_STAGE'}};
 }
 async function design(args){
  if(args.briefId===BRIEF_ID)return witch.call(DESIGN,{...args,profileId:PRIMARY.id});
  const missing=rangerRequirements.filter(x=>!args.available.includes(x));
  const base={briefId:args.briefId,profileId:PRIMARY.id,pins:PRIMARY.pins};
  if(missing.length)return {...base,status:'NEEDS_COMPONENTS',missing,artifact:null};
  const {input,skillId,weaponId}=parseDesignReply(await runFresh(Buffer.from(JSON.stringify({profileId:PRIMARY.id,design:args.briefId}))));
  const report=await experiment({game:'poe2',version:1,input,format:'code',action:{skillId,sourceGroup:1,weaponSet:1},
   operations:[{type:'setGemLevel',skillId,group:1,level:2}],scenarios:[{}],exportScenario:1});
  const pair=report.results[0];
  if(!(pair.delta.TotalDPS>0&&[pair.baseline,pair.candidate].every(o=>o.metrics.ManaCost.value>0&&o.context.enemyLevel===12&&o.context.boss==='None'&&
   o.metrics.Spirit.value===1&&['FireResist','ColdResist','LightningResist'].every(k=>o.metrics[k].value===0))))throw Error('POB2_MIGRATION_DESIGN_READBACK');
  return {...base,...report,...pair,status:'REIMPORT_VERIFIED',campaign:{act:1,resistancePenalty:0,configuredQuestRewardsClaimed:0,passivePointsSpent:0},
   equipment:[{slot:'Weapon 1',base:'Crude Bow',rarity:'NORMAL',itemId:weaponId}]};
 }
 return Object.freeze({
  inspect:(input,format,level)=>source(input,format,level,inspect),
  async call(name,args,desktop){
   if(!validPrimaryCall(name,args,desktop))throw Error('POE2_EXPERIMENT_ARGUMENTS');
   if(name===LOOKUP)return lookup(args);
   return admitMigrationOperation(runFresh,async()=>{
    if(name===DESIGN)return design(args);
    const {input,format,stageLevel,build_name,source_file_sha256,...rest}=args;
    const test=(data,kind)=>source(data,kind,stageLevel,(input,format)=>experiment({...rest,input,format}));
    return build_name===undefined?test(input,format):desktop.withSource(build_name,code=>test(code,'code'),source_file_sha256);
   });
  }
 });
}
