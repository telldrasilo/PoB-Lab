import test from 'node:test';
import assert from 'node:assert/strict';
import {numericFields,projectReadOnlyDiagnostics} from '../src/read-engine.mjs';

test('read-only stats cover existing parity CLI metrics',()=>{
  for(const field of ['CritChance','CritMultiplier','Ward','PhysicalDamageReduction',
    'LifeRegen','ManaRegen','EffectiveMovementSpeedMod']){
    assert.ok(numericFields.includes(field),field);
  }
  assert.equal(new Set(numericFields).size,numericFields.length);
});

test('diagnostics expose bounded counts and missing metrics, never raw item lines',()=>{
  const diagnostics=projectReadOnlyDiagnostics({
    stats:{Life:4538,CritChance:null,LifeRegen:45},
    items:[
      {id:17,slot:'Amulet',shown:true,type:'unique',raw:'SECRET RAW ITEM MOD'},
      {id:0,slot:'Ring 2',shown:true,raw:'OTHER SECRET'},
      {id:99,slot:'Hidden',shown:false,raw:'HIDDEN SECRET'}
    ],
    skills:{groups:[
      {index:1,enabled:true,gems:[{enabled:true},{enabled:false}]},
      {index:2,enabled:false,gems:[{enabled:true}]}
    ]},
    masteries:{masteries:[{raw:'PRIVATE MASTERY TEXT'},{}]}
  });
  assert.deepEqual(diagnostics,{
    missingStats:['CritChance'],skillGroups:2,enabledSkillGroups:1,
    gems:3,enabledGems:2,masteryEntries:2,visibleSlots:2,
    emptyVisibleSlotNames:['Ring 2'],hiddenSlotCount:1
  });
  assert.ok(!JSON.stringify(diagnostics).includes('SECRET'));
  assert.ok(!JSON.stringify(diagnostics).includes('PRIVATE'));
});

test('unknown masteries are null, not zero; empty slots are bounded',()=>{
  const diagnostics=projectReadOnlyDiagnostics({
    stats:{Life:null},items:Array.from({length:50},(_,index)=>({
      id:0,shown:true,slot:'S'.repeat(90)+index})),
    skills:{groups:[]},masteries:null
  });
  assert.equal(diagnostics.masteryEntries,null);
  assert.equal(diagnostics.emptyVisibleSlotNames.length,36);
  assert.ok(diagnostics.emptyVisibleSlotNames.every(name=>name.length<=80));
});
