import test from 'node:test';
import assert from 'node:assert/strict';
import {allowedItemSignalNames,extractEquipmentSignals} from '../src/item-signals.mjs';

test('whitelisted flat, resistance and spell item evidence',()=>{
  const raw=[
    'Rare Body Armour','Rarity: RARE','Astral Plate',
    '+100 to maximum Life','+50% to Fire Resistance',
    '+21% to Chaos Resistance','42% increased Spell Damage',
    '12% increased Cast Speed','+30 to maximum Mana',
    '+17% to Global Critical Strike Multiplier'
  ].join('\n');
  assert.deepEqual(extractEquipmentSignals(raw),[
    {stat:'flatLife',value:100},
    {stat:'fireResistancePct',value:50},
    {stat:'chaosResistancePct',value:21},
    {stat:'spellDamageIncreasedPct',value:42},
    {stat:'castSpeedIncreasedPct',value:12},
    {stat:'flatMana',value:30},
    {stat:'globalCriticalMultiplierPct',value:17}
  ]);
  assert.equal(new Set(allowedItemSignalNames).size,allowedItemSignalNames.length);
});

test('unknown/conditional modifiers and private text are never emitted',()=>{
  const raw=[
    'Owner: someone@example.com','api-key: sk-secret-never-share',
    '+10 to maximum Life and Mana','+10 to maximum Life while Focused',
    '+20% to Fire Resistance (crafted)',
    '+50 to maximum Life\tprivate path',
    '3% increased Cast Speed if a Rare Enemy is Nearby',
    '+30 to maximum Life'
  ].join('\r\n');
  const result=extractEquipmentSignals(raw);
  assert.deepEqual(result,[{stat:'flatLife',value:30}]);
  for(const secret of ['someone@example.com','sk-secret','private path','while Focused'])
    assert.ok(!JSON.stringify(result).includes(secret));
  assert.deepEqual(extractEquipmentSignals({raw}),[]);
  assert.deepEqual(extractEquipmentSignals(null),[]);
});

test('item evidence is size and cardinality bounded',()=>{
  const longLine='A'.repeat(121);
  const huge=[longLine,...Array.from({length:30},()=>'+100 to maximum Life'),
    '+90000 to maximum Life'].join('\n');
  assert.equal(extractEquipmentSignals(huge).length,16);
  assert.ok(extractEquipmentSignals(huge).every(x=>x.value===100));
  assert.deepEqual(extractEquipmentSignals('A'.repeat(16384)+'\n+100 to maximum Life'),[]);
});
