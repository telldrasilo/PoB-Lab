// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { makePoe2TradeLink } from './trade-links.mjs';

const base = { game: 'poe2', league: 'Standard', category: 'boots', rarity: 'rare' };
const decode = result => JSON.parse(gunzipSync(Buffer.from(new URL(result.url).pathname.split('/').at(-1), 'base64url')));
test('boots with exact hard requirements, price and character level', () => {
  const result = makePoe2TradeLink({ ...base, stats: [{ stat: 'life', min: 80 }, { stat: 'moveSpeed', min: 25 }, { stat: 'fireRes', min: 25 }], maxRequiredLevel: 65, price: { currency: 'exalted', max: 20 } });
  assert.equal(result.verification, 'OFFLINE_LINK_ONLY');
  assert.deepEqual(decode(result), {
    status: { option: 'available' }, stats: [{ type: 'and', filters: [
      { id: 'pseudo.pseudo_total_life', value: { min: 80 } },
      { id: 'pseudo.pseudo_increased_movement_speed', value: { min: 25 } },
      { id: 'pseudo.pseudo_total_fire_resistance', value: { min: 25 } },
    ] }], filters: { type_filters: { filters: { category: { option: 'armour.boots' }, rarity: { option: 'rare' } } }, req_filters: { filters: { lvl: { max: 65 } } }, trade_filters: { filters: { price: { option: 'exalted', max: 20 } } } },
  });
  assert.equal(result.url, makePoe2TradeLink({ ...base, stats: [{ stat: 'life', min: 80 }, { stat: 'moveSpeed', min: 25 }, { stat: 'fireRes', min: 25 }], maxRequiredLevel: 65, price: { currency: 'exalted', max: 20 } }).url);
});
test('unique identity and explicit league path', () => {
  const result = makePoe2TradeLink({ ...base, league: 'Hardcore Standard', category: 'amulet', rarity: 'unique', name: "Serpent's Egg", base: 'Gold Amulet', stats: [{ stat: 'chaosRes', min: 20, max: 23 }] });
  assert.equal(new URL(result.url).origin, 'https://www.pathofexile.com');
  assert.match(result.url, /\/trade2\/search\/poe2\/Hardcore%20Standard\//);
  assert.equal(decode(result).name, "Serpent's Egg");
  assert.equal(decode(result).type, 'Gold Amulet');
  assert.deepEqual(decode(result).stats[0].filters[0], { id: 'pseudo.pseudo_total_chaos_resistance', value: { min: 20, max: 23 } });
});
test('sword physical DPS uses equipment filter; local leech is not generic attack leech', () => {
  const result = makePoe2TradeLink({ ...base, category: 'sword', base: 'Flourished Longsword', minPhysicalDps: 180, stats: [{ stat: 'weaponManaLeech', min: 5 }, { stat: 'weaponLifeLeech', min: 6 }], status: 'securable' });
  assert.deepEqual(decode(result).filters.equipment_filters, { filters: { pdps: { min: 180 } } });
  assert.equal(decode(result).type, 'Flourished Longsword');
  assert.deepEqual(decode(result).stats[0].filters.map(x => x.id), ['explicit.stat_669069897', 'explicit.stat_55876295']);
  assert.equal(decode(result).status.option, 'securable');
});
test('ring separates total and explicit mana stats', () => {
  const result = makePoe2TradeLink({ ...base, category: 'ring', stats: [{ stat: 'mana', min: 60 }, { stat: 'manaRegen', min: 25 }, { stat: 'attackManaLeech', min: 5 }] });
  assert.deepEqual(decode(result).stats[0].filters.map(x => x.id), ['pseudo.pseudo_total_mana', 'explicit.stat_789117908', 'explicit.stat_707457662']);
});
test('malformed, unsupported, cross-game and private inputs fail closed', () => {
  const bad = [
    { game: 'poe1' }, { league: '../Standard' }, { league: 'SSF Standard' }, { league: 'Standard%2F' }, { league: ' Standard' }, { category: 'toString' }, { category: ['boots'] }, { rarity: 'magic' },
    { name: 'x' }, { rarity: 'unique' }, { rarity: 'unique', name: 'x' }, { base: 'https://example.org' }, { status: 'unknown' },
    { stats: [{ stat: 'unknown', min: 1 }] }, { stats: [{ stat: 'life' }] }, { stats: [{ stat: 'life', min: 2, max: 1 }] }, { stats: [{ stat: 'life', min: NaN }] },
    { stats: [{ stat: 'life', min: '5' }] }, { stats: [{ stat: 'life', min: 1 }, { stat: 'life', max: 2 }] }, { stats: Array(9).fill({ stat: 'life', min: 1 }) },
    { minPhysicalDps: 200 }, { minPhysicalDps: null }, { maxRequiredLevel: 101 }, { maxRequiredLevel: 1.5 }, { minItemLevel: 0 }, { price: { currency: 'fake', max: 5 } },
    { price: { currency: 'exalted', max: Infinity } }, { price: { currency: 'exalted', max: 0 } }, { account: 'private' }, { cookie: 'secret' }, { query: {} }, { url: 'https://example.org' },
  ];
  for (const patch of bad) assert.throws(() => makePoe2TradeLink({ ...base, ...patch }), /POE2_TRADE_LINK_ARGUMENT/);
  assert.throws(() => makePoe2TradeLink(null), /POE2_TRADE_LINK_ARGUMENT/);
});
