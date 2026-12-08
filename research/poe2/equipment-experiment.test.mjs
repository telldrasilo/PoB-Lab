// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareEquipmentExperiment,verifyEquipmentExperiment} from './equipment-experiment.mjs';
import {readExperimentOutcome} from './experiment-result.mjs';
import {readInventoryRecord,verifyInventory} from './structure-result.mjs';
import {OBSERVATION_FIELDS,OBSERVATION_CONTEXT_FIELDS} from './inspection-result.mjs';
const rows=[[1,'Felled Greatclub','Two Hand Mace','NORMAL',20,1,0,0,0],
 [2,'Oak Greathammer','Two Hand Mace','NORMAL',20,1,11,0,0]];
const row='POB2_INVENTORY_V1\t'+JSON.stringify(rows);
const inventory=readInventoryRecord(row);
const declarations={weaponSet:1,inventory:[1,2],equipped:{'Weapon 1':2}};
const operation={type:'equip_inventory_item',slot:'Weapon 1',expectedItemId:2,itemId:1};
const applied={status:'APPLIED',reason:null};
const field=value=>({status:'OBSERVED',value});
function result(){
 return {game:'poe2',sourceSha256:'a'.repeat(64),declaredActiveStructure:'VERIFIED_NATIVE_ACTIVE_SUBSET',
  structuralVerification:'PARTIAL',game1_0:'UNVERIFIED',inventory:structuredClone(inventory),
  observation:{game:'poe2',schemaVersion:1,
   context:Object.fromEntries(OBSERVATION_CONTEXT_FIELDS.map(k=>[k,field(k==='skill'?'Leap Slam':1)])),
   stats:Object.fromEntries(OBSERVATION_FIELDS.map(k=>[k,field(10)]))},
  structure:{schemaVersion:1,coverage:'ACTIVE_STRUCTURE_CORE_SLOTS_ONLY',activeSkillSet:1,
   tree:{allocatedNodes:[]},skillGroups:[],equipped:[{slot:'Weapon 1',...inventory[1]}]}};
}
test('inventory wire strict and independently matched to declarations and occupied slots',()=>{
 assert.equal(inventory[0].base,'Felled Greatclub');
 assert.deepEqual(readInventoryRecord(row.replace('POB2_INVENTORY_V1','POB2_INVENTORY_BEFORE_V1'),'expected'),inventory);
 assert.deepEqual(verifyInventory(inventory,[1,2],result().structure),inventory);
 for(const invalid of [[rows[1],rows[0]],[rows[0],rows[0]],
  [[1,null,'Two Hand Mace','NORMAL',20,1,0,0,0]],[[1,'Base','Type','NORMAL','20',1,0,0,0]]])
  assert.throws(()=>readInventoryRecord('POB2_INVENTORY_V1\t'+JSON.stringify(invalid)),/SMOKE_/);
 assert.throws(()=>readInventoryRecord(row+'\n'+row),/SMOKE_MARKER_COUNT/);
 assert.throws(()=>verifyInventory(inventory,[1],result().structure),/R2_ITEM_READBACK/);
 const changed=result().structure;changed.equipped[0].quality=19;
 assert.throws(()=>verifyInventory(inventory,[1,2],changed),/R2_ITEM_READBACK/);
});
test('typed equipment plan changes only an exact occupied slot to an unused inventory ID',()=>{
 const p=prepareEquipmentExperiment(declarations,operation);
 assert.deepEqual(p.wire,[2,1]);assert.equal(p.expected.equipped['Weapon 1'],1);
 assert.equal(declarations.equipped['Weapon 1'],2);
 for(const op of [{...operation,path:'x'},{...operation,slot:'Weapon 2'},{...operation,itemId:9},
  {...operation,expectedItemId:1},{...operation,itemId:2},{...operation,itemId:'1'}])
  assert.throws(()=>prepareEquipmentExperiment(declarations,op),/POB2_EXPERIMENT_INVALID/);
 for(const dec of [{...declarations,weaponSet:2},{...declarations,equipped:{...declarations.equipped,'Weapon 2':1}},
  {...declarations,equipped:{...declarations.equipped,'Amulet':1}}])
  assert.throws(()=>prepareEquipmentExperiment(dec,operation),/POB2_EXPERIMENT_INVALID/);
});
test('applied replacement matches pre-existing candidate exactly and preserves inventory',()=>{
 const before=result(),after=structuredClone(before),p=prepareEquipmentExperiment(declarations,operation);
 after.structure.equipped[0]={slot:'Weapon 1',...inventory[0]};
 after.observation.stats.TotalDPS.value=8;
 assert.equal(verifyEquipmentExperiment(p,before,after,applied).comparison.stats.TotalDPS.absolute,-2);
 for(const mutate of [x=>x.inventory.pop(),x=>x.inventory[0].quality=1,x=>x.structure.equipped[0].base='Other',
  x=>x.structure.equipped[0].itemId=2,x=>x.structure.equipped.push({slot:'Amulet'}),
  x=>x.observation.stats.Str.value=11,x=>x.structure.tree.allocatedNodes.push({nodeId:1})]){
  const altered=structuredClone(after);mutate(altered);
  assert.throws(()=>verifyEquipmentExperiment(p,before,altered,applied),/POB2_EXPERIMENT_MISMATCH/);
 }
});
test('equipment requirement refusal has exact unchanged state and operation-specific code',()=>{
 const before=result(),after=structuredClone(before),p=prepareEquipmentExperiment(declarations,operation);
 const rejected=readExperimentOutcome('POB2_EXPERIMENT_V1\tREJECTED\tR2_ITEM_REQUIREMENT','equip_inventory_item');
 assert.equal(verifyEquipmentExperiment(p,before,after,rejected).status,'REJECTED');
 assert.throws(()=>readExperimentOutcome('POB2_EXPERIMENT_V1\tREJECTED\tR2_GEM_REQUIREMENT','equip_inventory_item'),/POB2_EXPERIMENT_MISMATCH/);
 after.inventory.pop();
 assert.throws(()=>verifyEquipmentExperiment(p,before,after,rejected),/POB2_EXPERIMENT_MISMATCH/);
});
