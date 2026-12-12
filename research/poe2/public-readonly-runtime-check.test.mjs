// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyReadonlyReference,readonlyPublicFailure} from './public-readonly-runtime-check.mjs';
import {validatePublicCampaignCase} from '../../src/public-ci-receipt.mjs';
import {validatePublicEndgameCase} from '../../src/public-endgame-ci-receipt.mjs';
const reference={sourceSha256:'a'.repeat(64),
 observation:{version:'0.23.1',context:{weaponSet:{value:2,status:'OBSERVED'}},stats:{Life:{value:785,status:'OBSERVED'}}},
 structure:{tree:{nodes:[1,2,3]},gems:[{name:'Twister',level:8}],equipment:[{slot:'Weapon 1',id:3}]}};
const projected=()=>({...structuredClone(reference),structuralVerification:'PARTIAL'});
test('separate native phase retains complete numerical, context and structural equality',()=>{
 assert.doesNotThrow(()=>verifyReadonlyReference(projected(),structuredClone(reference)));
 for(const change of [p=>p.observation.stats.Life.value++,p=>p.observation.context.weaponSet.value=1,
  p=>p.structure.tree.nodes.push(4),p=>p.structure.gems[0].level++,p=>p.structure.equipment[0].id++,
  p=>p.observation.stats.Life.status='MISSING',p=>p.structure.extra=true]){
  const changed=projected();change(changed);
  assert.throws(()=>verifyReadonlyReference(changed,reference),/INSPECT_SOURCE_CHANGED/);
 }
});
test('source substitution and overstated structural coverage never retain a passing native row',()=>{
 for(const change of [p=>p.sourceSha256='b'.repeat(64),p=>p.structuralVerification='COMPLETE',p=>delete p.structure]){
  const changed=projected();change(changed);
  assert.throws(()=>verifyReadonlyReference(changed,reference),/INSPECT_SOURCE_CHANGED/);
 }
});
test('malformed or incomplete reference is refused before native comparison',()=>{
 for(const changed of [null,[],{}, {...reference,extra:true},{...reference,sourceSha256:'bad'},
  {...reference,observation:null},{...reference,structure:[]}])
  assert.throws(()=>verifyReadonlyReference(projected(),changed),/INSPECT_SOURCE_UNSAFE/);
});
test('new runtime failures retain each existing installed receipt contract without raw diagnostics',()=>{
 for(const key of ['oracle25','mercenary41','gemling100'])for(const error of [
  Error('INSPECT_CLOSE_UNCONFIRMED'),Error('POB2_SYSTEM_TOOL_UNVERIFIED'),
  Object.assign(Error('private exception'),{component:'private',phase:'private',diagnostic:'private'})]){
  const row=readonlyPublicFailure(key,error);
  assert.equal(JSON.stringify(row).includes('private'),false);
  assert.doesNotThrow(()=>key==='gemling100'?validatePublicEndgameCase(row):validatePublicCampaignCase(row,key));
  if(error.message==='INSPECT_CLOSE_UNCONFIRMED')assert.equal(row.reason,error.message);
 }
});
