// SPDX-License-Identifier: GPL-3.0-only
// Actual fixed public parser UNIT + pure repeat-verifier unit cases.
// The mocked readbacks below never constitute real engine evidence.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {verifyNativeDeclarations} from './native-declarations.mjs';
import {readFixedMainSkillProof,verifyAcceptedEndgameBaseline} from './public-main-skill-proof.mjs';
import {preparePublicEndgame,verifyPublicEndgameRepeat,validatePublicEndgameCase,GEMLING} from './public-endgame-result.mjs';
const bytes=readFileSync(new URL('./fixtures/public/gemling100.pob.txt',import.meta.url));
const p=preparePublicEndgame(bytes),d=p.declarations;
const field=value=>({status:'OBSERVED',value});
function readback(){
 return {game:'poe2',sourceSha256:GEMLING.xmlSha256,declaredActiveStructure:'VERIFIED_NATIVE_ACTIVE_SUBSET',
  structuralVerification:'PARTIAL',game1_0:'UNVERIFIED',setCatalog:structuredClone(d.setCatalog),
  attributeChoices:structuredClone(d.attributeChoices),treeJewelVerification:'SINGLE_TIME_LOST_EMERALD_NUMERIC',
  treeJewels:[[32763,3,'Time-Lost Emerald','RARE','TIME_LOST_EMERALD_VERY_LARGE',[7847,13407,38342,38537,39369,47514,51707],[7,2,10,8]],
   [60735,1,'Diamond','UNIQUE','HEART_OF_THE_WELL'],[61834,2,'Emerald','RARE']],
  inventory:d.inventory.map(itemId=>({itemId})),
  observation:{game:'poe2',schemaVersion:1,context:Object.fromEntries(Object.entries({
   version:'0.23.1',targetVersion:'0_1',tree:'0_5',class:'Mercenary',level:100,primaryAscendancy:'Mercenary3',
   autoLevel:false,activeSpec:1,itemSet:1,configSet:1,weaponSet:2,mainGroup:14,skill:'Twister',effective:true,
   buffs:true,combat:true,skillPart:1,enemyLevel:82,boss:'Pinnacle'}).map(([k,v])=>[k,field(v)])),
   stats:{Life:field(100),EnergyShield:field(0),Mana:field(100),Spirit:field(30),TotalDPS:field(10),AverageDamage:field(5),
    TotalEHP:field(100),PhysicalMaximumHitTaken:field(100),FireMaximumHitTaken:field(100),
    ColdMaximumHitTaken:field(100),LightningMaximumHitTaken:field(100),ChaosMaximumHitTaken:{status:'MISSING',value:null}}},
  structure:{schemaVersion:1,coverage:'ACTIVE_STRUCTURE_CORE_SLOTS_ONLY',activeSkillSet:1,omittedOccupiedSlots:3,
   tree:{allocatedNodes:d.nodes.map(([nodeId,mode])=>({nodeId,mode,free:false,granted:false})),masterySelections:[]},
   skillGroups:d.groups.map(g=>({enabled:g.enabled,mainActiveSkill:g.selector,slot:g.slot,
    gems:g.gems.map(x=>({name:'Resolved fixture gem',effectId:x.effectId,level:x.level,quality:x.quality,enabled:x.enabled}))})),
   equipped:Object.entries(d.equipped).map(([slot,itemId])=>({slot,itemId}))}};
}
test('fixed unchanged endgame blob passes real current parser without editing mechanics',()=>{
 assert.equal(p.expected.level,100);assert.equal(d.nodes.length,157);assert.equal(d.treeJewels.length,3);
 assert.equal(p.declaredScenario.explicitInputs,21);assert.equal(p.declaredScenario.twisterCorruptLevel,1);
 const changed=Buffer.from(bytes);changed[0]=changed[0]===65?66:65;
 assert.throws(()=>preparePublicEndgame(changed),/POB2_PUBLIC_ENDGAME_FIXTURE_MISMATCH/);
 assert.throws(()=>preparePublicEndgame(Buffer.from(bytes.toString('utf8').trim())),/POB2_PUBLIC_ENDGAME_FIXTURE_MISMATCH/);
});
test('identical complete projected readbacks pass narrowly, not effective scenario or GUI parity',()=>{
 const a=readback(),proof=verifyPublicEndgameRepeat(p,a,structuredClone(a));
 assert.equal(proof.result,'VERIFIED_PUBLIC_ENDGAME_REPEAT_PARTIAL');
 assert.deepEqual(proof.stats.EnergyShield,field(0));assert.deepEqual(proof.stats.ChaosMaximumHitTaken,{status:'MISSING',value:null});
 assert.equal(proof.declaredScenario.effectiveParity,'NOT_ESTABLISHED');
 assert.equal(proof.effectiveGemSupportParity,'NOT_ESTABLISHED');assert.equal(proof.effectiveEquipmentParity,'NOT_ESTABLISHED');
 assert.equal(proof.game1_0,'UNVERIFIED');assert.equal(proof.gui,'NOT_RUN');
 assert.equal(Object.hasOwn(proof,'inventory'),false);assert.equal(Object.hasOwn(proof,'xml'),false);
});
test('original native tree accepts the two exact weapon-set notables only with the verified fixed source',()=>{
 const a=readback(),s=a.structure;
 const sockets=new Set(d.treeJewels.map(([n])=>n)),radius=new Set(a.treeJewels[0][5]);
 for(const n of s.tree.allocatedNodes)n.type=sockets.has(n.nodeId)?'Socket':radius.has(n.nodeId)?'Notable':'Normal';
 for(const g of s.skillGroups)g.slotKind=g.slot===null?'UNBOUND':'CORE';
 for(const e of s.equipped){e.base='Resolved';e.type='Resolved';}
 const n={inventory:d.inventory,groups:d.groups.map(g=>[g.provided,g.gems.map(gem=>[gem.gameId,gem.variantId])]),
  setCatalog:d.setCatalog,attributeChoices:d.attributeChoices,treeJewels:a.treeJewels};
 const verify=(structure=s,native=n,hash=GEMLING.xmlSha256)=>verifyNativeDeclarations(d,a.observation,structure,native,hash);
 assert.equal(verify(),'VERIFIED_NATIVE_ACTIVE_SUBSET');
 assert.throws(()=>verify(s,n,'a'.repeat(64)),/POB2_IMPORT_STRUCTURE_MISMATCH/);
 for(const mutate of [x=>x.tree.allocatedNodes.find(n=>n.nodeId===38342).mode=0,
  x=>x.tree.allocatedNodes.find(n=>n.nodeId===47514).mode=1,
  x=>x.tree.allocatedNodes.find(n=>n.nodeId===38342).free=true]){
  const changed=structuredClone(s);mutate(changed);assert.throws(()=>verify(changed),/POB2_IMPORT_STRUCTURE_MISMATCH/);
 }
 const old=structuredClone(n);old.treeJewels[0][5]=[13407,38537,39369];
 assert.throws(()=>verify(s,old),/POB2_IMPORT_STRUCTURE_MISMATCH/);
});
test('divergent second run refuses',()=>{
 for(const change of [x=>x.observation.stats.TotalDPS.value++,x=>x.treeJewels[0][5].pop(),
  x=>x.structure.skillGroups[13].gems.pop(),x=>x.attributeChoices.pop()]){
  const a=readback(),b=structuredClone(a);change(b);
  assert.throws(()=>verifyPublicEndgameRepeat(p,a,b),/POB2_PUBLIC_ENDGAME_REPEAT_MISMATCH/);
 }
});
test('even repeatable wrong selection, missing content, invalid stats or false acceptance refuse',()=>{
 for(const change of [x=>x.sourceSha256='b'.repeat(64),x=>x.observation.context.weaponSet=field(1),
  x=>x.observation.context.configSet=field(2),x=>x.observation.context.mainGroup=field(13),
  x=>x.observation.context.skill=field('Chaos Bolt'),x=>x.structure.omittedOccupiedSlots=2,
  x=>x.treeJewels[0][5]=[13407],x=>x.treeJewels[1][2]='Sapphire',x=>x.structure.tree.allocatedNodes.pop(),
  x=>x.structure.equipped.pop(),x=>x.inventory.pop(),x=>x.structure.skillGroups[13].gems[0].level=21,
  x=>x.observation.stats.Life=field(0),x=>x.observation.stats.TotalEHP=field(Infinity),
  x=>{x.observation.stats.TotalDPS=field(0);x.observation.stats.AverageDamage={status:'MISSING',value:null};},
  x=>x.game1_0='VERIFIED']){
  const a=readback();change(a);
  assert.throws(()=>verifyPublicEndgameRepeat(p,a,structuredClone(a)),/POB2_PUBLIC_ENDGAME_REPEAT_MISMATCH/);
 }
});

test('operator wrapper checks exact bounded output, refuses unreviewed fields and false parity',()=>{
 const a=readback(),row=verifyPublicEndgameRepeat(p,a,structuredClone(a));
 assert.deepEqual(validatePublicEndgameCase(row),row);
 for(const change of [x=>x.rawXml='not allowed',x=>x.context.extra=field(1),
  x=>x.stats.Life.extra='not allowed',x=>x.declaredScenario.effectiveParity='VERIFIED',
  x=>x.effectiveEquipmentParity='VERIFIED',x=>x.treeJewels[0][5].push(99999),
  x=>x.result='PASS',x=>x.fixture='other',x=>x.stats.Life.value=NaN]){
  const bad=structuredClone(row);change(bad);
  assert.throws(()=>validatePublicEndgameCase(bad),/POB2_PUBLIC_ENDGAME_REPEAT_MISMATCH/);
 }
 const failure={fixture:GEMLING.key,result:'FAIL',reason:'INSPECT_ENGINE_FAILED',
  component:null,phase:'ENGINE_PHASE_EVIDENCE',diagnostic:'R2_ITEM_SLOT'};
 assert.deepEqual(validatePublicEndgameCase(failure),failure);
 for(const change of [x=>x.reason='arbitrary text',x=>x.extra='not allowed',x=>x.diagnostic='not allowed']){
  const bad=structuredClone(failure);change(bad);
  assert.throws(()=>validatePublicEndgameCase(bad),/POB2_PUBLIC_ENDGAME_REPEAT_MISMATCH/);
 }
});
test('fixed operator runner Bash syntax only (no engine run)',{skip:process.platform!=='linux'},()=>{
 const path=fileURLToPath(new URL('./run-public-endgame-linux.sh',import.meta.url));
 const r=spawnSync('bash',['-n',path],{encoding:'utf8'});
 assert.ifError(r.error);assert.equal(r.status,0,r.stderr);
});

test('fixed native MAIN proof keeps corruption, effective properties and all five supports distinct',()=>{
 // Model values, NOT observations from the original real engine.
 const p=[20,1,20,24,28,3,0,8,0,[
  ['SupportSalvoPlayer',1,0],['SupportProjectileAccelerationPlayerThree',1,0],
  ['SupportElementalArmamentPlayerTwo',1,0],['SupportGarukhansResolvePlayer',1,0],
  ['SupportRakiatasFlowPlayer',1,0]]];
 const wire=v=>'POB2_FIXED_MAIN_SKILL_V1\t'+JSON.stringify(v);
 assert.deepEqual(readFixedMainSkillProof(wire(p)),p);
 for(const edit of [v=>v[1]=0,v=>v[3]++,v=>v[4]++,v=>v[5]=null,
  v=>v[9].pop(),v=>v[9][1][0]=v[9][0][0],v=>v[9][4][1]=0,v=>v.push('extra')]){
  const bad=structuredClone(p);edit(bad);
  assert.throws(()=>readFixedMainSkillProof(wire(bad)),e=>e.component==='GEM');
 }
 for(const bad of ['',wire(p)+'\n'+wire(p),wire(p)+'extra','prefix '+wire(p)])
  assert.throws(()=>readFixedMainSkillProof(bad),e=>e.component==='GEM');
});
test('recorded real endgame receipt is exact regression baseline, not merely two equal runs',()=>{
 const baseline=JSON.parse(readFileSync(new URL('./fixtures/public/gemling100.baseline.json',import.meta.url),'utf8'));
 assert.deepEqual(verifyAcceptedEndgameBaseline(structuredClone(baseline.case),baseline),baseline.case);
 for(const edit of [v=>v.stats.TotalDPS.value+=0.01,v=>v.stats.Life.value++,
  v=>v.context.enemyLevel.value=83,v=>v.stats.ChaosMaximumHitTaken={status:'MISSING',value:null}]){
  const bad=structuredClone(baseline.case);edit(bad);
  assert.throws(()=>verifyAcceptedEndgameBaseline(bad,baseline),e=>e.component==='RECORD');
 }
 assert.throws(()=>verifyAcceptedEndgameBaseline(baseline.case,{...baseline,revision:'a'.repeat(40)}),e=>e.component==='RECORD');
});
