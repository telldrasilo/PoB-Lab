// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {readStructureRecord,verifySyntheticStructure} from './structure-result.mjs';
const fixture=[1,1,[1,0,0,0,0,0],[[4739,0,'Normal',false,false],[54447,0,'ClassStart',false,false]],[],
 [[1,true,1,null,'UNBOUND',[[1,'Spark','SparkPlayer',2,0,true,'GEM',false]]]],
 [['Amulet',1,'Bloodstone Amulet','Amulet','NORMAL',0,18,0,0,0]],0];
const row=(wire,kind='actual')=>(kind==='actual'?'POB2_STRUCTURE_V1':'POB2_STRUCTURE_EXPECTED_V1')+'\t'+JSON.stringify(wire);
test('active structural wire gives exact nodes, skill levels, slots and explicit scope',()=>{
 const r=verifySyntheticStructure(row(fixture,'expected'),row(fixture));
 assert.equal(r.tree.allocatedNodes[0].nodeId,4739);
 assert.equal(r.skillGroups[0].gems[0].level,2);
 assert.equal(r.equipped[0].base,'Bloodstone Amulet');
 assert.equal(r.coverage,'ACTIVE_STRUCTURE_CORE_SLOTS_ONLY');
});
test('strict limits, counts, ordered identities, types and marker uniqueness',()=>{
 for(const mutate of [x=>x.push(0),x=>x[3].push(x[3][0]),x=>x[2][4]=1,x=>x[3][0][1]=3,
  x=>x[5][0][5][0][0]=2,x=>x[6][0][0]='arbitrary',x=>x[7]=-1,x=>x[6][0][5]='0',
  x=>x[5][0][5][0][1]='x'.repeat(121),x=>x[3]=Array(4097).fill(x[3][0])]){
  const x=structuredClone(fixture);mutate(x);
  assert.throws(()=>readStructureRecord(row(x)),/SMOKE_/);
 }
 assert.throws(()=>readStructureRecord(row(fixture)+'\n'+row(fixture)),/SMOKE_MARKER_COUNT/);
 assert.throws(()=>readStructureRecord('a'.repeat(1024*1024+1)),/SMOKE_OUTPUT_LIMIT/);
});
test('structural mismatch or absent positive evidence cannot pass',()=>{
 for(const mutate of [x=>x[3][0][0]=4740,x=>x[5][0][5][0][3]=3,x=>x[6][0][2]='Solar Amulet',x=>x[7]=1]){
  const x=structuredClone(fixture);mutate(x);
  assert.throws(()=>verifySyntheticStructure(row(fixture,'expected'),row(x)),/SMOKE_REPEAT_MISMATCH/);
  assert.throws(()=>verifySyntheticStructure(row(x,'expected'),row(x)),/SMOKE_REPEAT_MISMATCH/);
 }
});
