// SPDX-License-Identifier: GPL-3.0-only
import {EXPERIMENT,rangerRequirements,validMigrationDesignArguments,validMigrationExperimentArguments} from './build-experiment-contract.mjs';
import {DESIGN} from './build-lab-service.mjs';
import {admitMigrationOperation,compareMigrationGemLevel,compareMigrationSupport,designMigrationRanger} from './migration-1_0-gem.mjs';
import {decodeMigrationDeclarations} from './migration-1_0-profile.mjs';

// runFresh is supplied only by a trusted, independently admitted supervisor.
export function createMigrationBuildLab(runFresh){
 if(typeof runFresh!=='function')throw Error('POE2_EXPERIMENT_EXECUTOR_REQUIRED');
 return async(name,args)=>{
  if(name===DESIGN){
   if(!validMigrationDesignArguments(args))throw Error('POE2_EXPERIMENT_ARGUMENTS');
   const missing=rangerRequirements.filter(value=>!args.available.includes(value));
   if(missing.length)return {status:'NEEDS_COMPONENTS',briefId:args.briefId,profileId:args.profileId,missing,artifact:null};
  }else{
   if(name!==EXPERIMENT||!validMigrationExperimentArguments(args))throw Error('POE2_EXPERIMENT_ARGUMENTS');
   const declared=decodeMigrationDeclarations(args.input,args.format);
   if(declared.mainGroup!==args.action.sourceGroup||declared.selectedWeaponSet!==args.action.weaponSet)
    throw Error('POE2_EXPERIMENT_SELECTION_MISMATCH');
  }
  return admitMigrationOperation(runFresh,async()=>{
   if(name===DESIGN)return await designMigrationRanger(runFresh);
   const original={input:args.input,format:args.format,skillId:args.action.skillId};
   const operation=args.operations[0];
   const report=operation.type==='toggleSupport'?
    await compareMigrationSupport({...original,supportId:operation.skillId,enabled:operation.enabled},runFresh):
    await compareMigrationGemLevel({...original,level:operation.level},runFresh);
   return args.exportScenario===1?report:{...report,artifact:null};
  });
 };
}
