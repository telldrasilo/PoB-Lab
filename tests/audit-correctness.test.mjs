import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptOps} from '../src/adapter.mjs';
import {dpsDetails,treeDiff} from '../src/measurement.mjs';
import {validateExperiment} from '../src/simulation.mjs';
import {Lab} from '../src/lab.mjs';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
test('adapter patch exact and fails closed',()=>{
 const s='  build.itemsTab.activeItemSet[slotName].active = active\n      entry.active = set[slotName].active and true or false\n    secondaryAscendClassId = tonumber(spec.curSecondaryAscendClassId or 0) or 0,\n  local classId = params.classId or current.classId or 0';
 const result=adaptOps(s);
 assert.match(result,/slot.active = active/);
 assert.match(result,/entry.savedActive/);
 assert.throws(()=>adaptOps('unrecognized'),/PATCH_MISMATCH/);
 assert.throws(()=>adaptOps(s+s),/PATCH_MISMATCH/);
});
test('DPS inclusion and complete tree diff',()=>{
 assert.equal(dpsDetails({groups:[{index:1,includeInFullDPS:false}]},{}).status,'NO_GROUPS_MARKED');
 assert.deepEqual(dpsDetails({groups:[{index:2,includeInFullDPS:true}]},{_skillDPS:[{name:'Arc',dps:123,count:1}]}).includedGroupIndices,[2]);
 assert.deepEqual(treeDiff({nodes:[1,2,3]},{nodes:[1,4]}),{added:[4],removed:[2,3]});
});
test('UTF8 limits enforced',()=>{
 const op={type:'equip_item',slot:'Belt',item_text:'Rarity: RARE\n'+'ж'.repeat(6000)};
 assert.throws(()=>validateExperiment([op]),/CHANGE_NOT_ALLOWED/);
});
test('source hash enforced even when calculation fails',async()=>{
 const root=await mkdtemp(join(tmpdir(),'pob-audit-'));
 try{
  const file=join(root,'Test.xml');await writeFile(file,'<PathOfBuilding/>');
  const lab=new Lab({buildsDir:root});
  await assert.rejects(()=>lab.withRealHeadlessRead('Missing.xml'),/BUILD_NOT_FOUND/);
  await assert.rejects(()=>lab.withRealHeadlessRead('Test.xml',async()=>{throw Error('SYNTHETIC_FAILURE')}),/SYNTHETIC_FAILURE/);
  assert.equal(await readFile(file,'utf8'),'<PathOfBuilding/>');
  assert.equal(lab.busy,false);
 }finally{await rm(root,{recursive:true,force:true});}
});
