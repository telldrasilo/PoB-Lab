// SPDX-License-Identifier: GPL-3.0-only
// Common strict readback, NOT a runtime, transport or platform attestation.
// Call only after the independently isolated native child has completed and
// the supervisor has verified original input and runtime/source invariance.
import {readInspectionRecord,verifyInspectionIdentity} from './inspection-result.mjs';
import {readStructureRecord,readInventoryRecord,verifyInventory} from './structure-result.mjs';
import {readNativeIdentityRecord,verifyNativeDeclarations} from './native-declarations.mjs';
import {GEMLING} from '../../src/public-endgame-ci-receipt.mjs';
import {readFixedMainSkillProof} from './public-main-skill-proof.mjs';
export function readNativeProjection(prepared,declarations,sourceSha256,source,kind='actual'){
 const fixedGemling=sourceSha256===GEMLING.xmlSha256;
  const observation=verifyInspectionIdentity(prepared.expected,readInspectionRecord(source,kind));
  const structure=readStructureRecord(source,kind);
  const native=readNativeIdentityRecord(source,kind);
  const declaredActiveStructure=verifyNativeDeclarations(declarations,observation,structure,native,sourceSha256);
  const inventory=verifyInventory(readInventoryRecord(source,kind),declarations.inventory,structure,native.treeJewels??[]);
  if(native.extraSockets?.[1]&&!inventory.some(item=>item.itemId===native.extraSockets[1][1]&&
   item.base==='Sapphire'&&item.rarity==='RARE'&&item.type==='Jewel'))throw Error('R2_ITEM_READBACK');
  return {game:'poe2',sourceSha256,observation,structure,inventory,setCatalog:native.setCatalog,
   attributeChoices:native.attributeChoices,declaredActiveStructure,
   ...(native.extraSockets?{extraSockets:native.extraSockets}:{}),
   ...(native.minion?{minion:native.minion}:{}),
   ...(fixedGemling?{fixedMainSkillProof:readFixedMainSkillProof(source)}:{}),
   ...(native.treeJewels?{treeJewels:native.treeJewels,treeJewelVerification:
     native.treeJewels.some(row=>row[4]==='TIME_LOST_EMERALD_VERY_LARGE')?'SINGLE_TIME_LOST_EMERALD_NUMERIC':
     native.treeJewels.some(row=>row[4]==='AGAINST_THE_DARKNESS_SMALL')?'AGAINST_THE_DARKNESS_SMALL':
     native.treeJewels.some(row=>row[4]==='AGAINST_THE_DARKNESS_DEADEYE')?'AGAINST_THE_DARKNESS_DEADEYE':
     native.treeJewels.some(row=>row[4]==='TIME_LOST_SAPPHIRE_MARTIAL')?'TIME_LOST_SAPPHIRE_MARTIAL':
     native.treeJewels.some(row=>row[4]==='SCOPED_SAPPHIRE_MINION_MODIFIERS')?'SCOPED_SAPPHIRE_MINION_MODIFIERS':
     native.treeJewels.some(row=>row[4]==='HEART_OF_THE_WELL')?'ORDINARY_NUMERIC_AND_HEART_OF_THE_WELL':'ORDINARY_NUMERIC_ONLY'}:{}),
   structuralVerification:'PARTIAL',game1_0:'UNVERIFIED'};
}
