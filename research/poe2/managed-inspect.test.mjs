// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeNativeDeclarations} from './native-declarations.mjs';
import {inspectManaged,experimentManaged,sequenceManaged,inspectCandidateManaged} from './managed-inspect.mjs';
const xml='<?xml version="1.0" encoding="UTF-8"?><PathOfBuilding2><Build targetVersion="0_1" level="20" className="Witch" characterLevelAutoMode="false" mainSocketGroup="1"/><Tree activeSpec="1"><Spec treeVersion="0_5" classInternalId="1" ascendancyInternalId="" secondaryAscendClassId="0" nodes="4739,54447"/></Tree><Skills activeSkillSet="1"><SkillSet id="1"><Skill enabled="true"><Gem skillId="SparkPlayer" gemId="Metadata/Items/Gems/SkillGemSpark" variantId="Spark" level="2" quality="0" enabled="true"/></Skill></SkillSet></Skills><Items activeItemSet="1" useSecondWeaponSet="false"><ItemSet id="1" useSecondWeaponSet="false"/></Items></PathOfBuilding2>';
test('preflight rejects malformed/cross-game payload before any trusted launch path',async()=>{
 for(const value of ['<PathOfBuilding2/>',xml.replaceAll('PathOfBuilding2','PathOfBuilding'),'https://pobb.in/example'])
  await assert.rejects(inspectManaged(value,'xml',{work:'/nonexistent',parentNamespace:'invalid',outerUid:1000}),/INVALID_POB2_IMPORT/);
});
test('valid XML cannot launch without verified isolated environment',async()=>{
 await assert.rejects(inspectManaged(xml,'xml',{work:'/nonexistent',parentNamespace:'invalid',outerUid:1000}),/INSPECT_ISOLATION_REQUIRED/);
});

test('pre-staged read-only input mode is trusted boolean configuration and cannot enable mutations',async()=>{
 const env={work:'/nonexistent',parentNamespace:'invalid',outerUid:1000};
 for(const preparedInput of ['true',1,null])
  await assert.rejects(inspectManaged(xml,'xml',{...env,preparedInput}),/INSPECT_ISOLATION_REQUIRED/);
 const fixed={...env,preparedInput:true};
 await assert.rejects(inspectManaged(xml,'xml',fixed),/INSPECT_ISOLATION_REQUIRED/);
 await assert.rejects(experimentManaged(xml,'xml',fixed,{type:'allocate_passive',nodeId:18845}),/INSPECT_ISOLATION_REQUIRED/);
 await assert.rejects(sequenceManaged(xml,'xml',fixed,[]),/INSPECT_ISOLATION_REQUIRED/);
 await assert.rejects(inspectCandidateManaged(xml,'xml',fixed),/INSPECT_ISOLATION_REQUIRED/);
});

test('never trust a host-root or missing outer identity even with a namespace-looking token',async()=>{
 for(const outerUid of [0,undefined,-1,1.5,'1000'])
  await assert.rejects(inspectManaged(xml,'xml',{work:'/nonexistent',parentNamespace:'net:[123]',outerUid}),/INSPECT_ISOLATION_REQUIRED/);
});

test('ascended inputs do not silently acquire mutation capability',async()=>{
 const selected=xml.replace('ascendancyInternalId=""','ascendancyInternalId="Witch1"');
 const env={work:'/nonexistent',parentNamespace:'invalid',outerUid:1000};
 await assert.rejects(inspectManaged(selected,'xml',env),/INSPECT_ISOLATION_REQUIRED/);
 const op={type:'allocate_passive',nodeId:18845};
 await assert.rejects(experimentManaged(selected,'xml',env,op),/POB2_EXPERIMENT_INVALID/);
 await assert.rejects(inspectCandidateManaged(selected,'xml',env),/POB2_EXPERIMENT_INVALID/);
 await assert.rejects(sequenceManaged(selected,'xml',env,[op,{type:'refund_passive',nodeId:18845}]),/POB2_EXPERIMENT_INVALID/);
});

test('multi-set imports remain inspection-only even with one selected active set',async()=>{
 const expanded=xml.replace('</Skills>','<SkillSet id="9"/></Skills>');
 const env={work:'/nonexistent',parentNamespace:'invalid',outerUid:1000};
 await assert.rejects(inspectManaged(expanded,'xml',env),/INSPECT_ISOLATION_REQUIRED/);
 const op={type:'allocate_passive',nodeId:18845};
 await assert.rejects(experimentManaged(expanded,'xml',env,op),/POB2_EXPERIMENT_INVALID/);
 await assert.rejects(sequenceManaged(expanded,'xml',env,[op,{type:'refund_passive',nodeId:18845}]),/POB2_EXPERIMENT_INVALID/);
 await assert.rejects(inspectCandidateManaged(expanded,'xml',env),/POB2_EXPERIMENT_INVALID/);
});

test('explicit attribute inputs remain inspection-only until mutation invariants are qualified',async()=>{
 // The base fixture uses a self-closing Spec. Prove the intended change
 // actually exists before testing the profile guard.
 const anchor='nodes="4739,54447"/></Tree>';
 assert.equal(xml.split(anchor).length,2);
 const selected=xml.replace(anchor,'nodes="4739,54447"><Overrides><AttributeOverride strNodes="4739" dexNodes="" intNodes=""/></Overrides></Spec></Tree>');
 assert.notEqual(selected,xml);
 assert.deepEqual(decodeNativeDeclarations(selected,'xml').declarations.attributeChoices,[[4739,'Strength']]);
 const env={work:'/nonexistent',parentNamespace:'invalid',outerUid:1000};
 await assert.rejects(inspectManaged(selected,'xml',env),/INSPECT_ISOLATION_REQUIRED/);
 const op={type:'allocate_passive',nodeId:18845};
 await assert.rejects(experimentManaged(selected,'xml',env,op),/POB2_EXPERIMENT_INVALID/);
 await assert.rejects(sequenceManaged(selected,'xml',env,[op,{type:'refund_passive',nodeId:18845}]),/POB2_EXPERIMENT_INVALID/);
 await assert.rejects(inspectCandidateManaged(selected,'xml',env),/POB2_EXPERIMENT_INVALID/);
});

test('new tree-jewel profile remains read-only before any engine launch',async()=>{
 const selected=xml.replace('nodes="4739,54447"/>','nodes="4739,54447"><Sockets><Socket nodeId="4739" itemId="3"/></Sockets></Spec>')
  .replace('<ItemSet id="1"','<Item id="3">synthetic jewel</Item><ItemSet id="1"');
 assert.deepEqual(decodeNativeDeclarations(selected,'xml').declarations.treeJewels,[[4739,3]]);
 const env={work:'/nonexistent',parentNamespace:'invalid',outerUid:1000};
 await assert.rejects(inspectManaged(selected,'xml',env),/INSPECT_ISOLATION_REQUIRED/);
 await assert.rejects(experimentManaged(selected,'xml',env,{type:'allocate_passive',nodeId:18845}),/POB2_EXPERIMENT_INVALID/);
 await assert.rejects(sequenceManaged(selected,'xml',env,[]),/POB2_EXPERIMENT_INVALID/);
 await assert.rejects(inspectCandidateManaged(selected,'xml',env),/POB2_EXPERIMENT_INVALID/);
});
