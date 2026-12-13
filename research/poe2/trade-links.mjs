// SPDX-License-Identifier: GPL-3.0-only
// Offline browser links only. Format and stat IDs: PoB2 76a451c, see docs/POE2_TRADE_LINKS.md.
import { gzipSync } from 'node:zlib';

const CATEGORIES = Object.freeze({
  sword: 'weapon.twosword', boots: 'armour.boots', gloves: 'armour.gloves',
  helmet: 'armour.helmet', bodyArmour: 'armour.chest', ring: 'accessory.ring',
  amulet: 'accessory.amulet', belt: 'accessory.belt', jewel: 'jewel',
  lifeFlask: 'flask.life', manaFlask: 'flask.mana', shield: 'armour.shield',
  oneHandMace: 'weapon.onemace', twoHandMace: 'weapon.twomace',
});
const STATS = Object.freeze({
  life: 'pseudo.pseudo_total_life', mana: 'pseudo.pseudo_total_mana',
  fireRes: 'pseudo.pseudo_total_fire_resistance', coldRes: 'pseudo.pseudo_total_cold_resistance',
  lightningRes: 'pseudo.pseudo_total_lightning_resistance', chaosRes: 'pseudo.pseudo_total_chaos_resistance',
  elementalRes: 'pseudo.pseudo_total_elemental_resistance', moveSpeed: 'pseudo.pseudo_increased_movement_speed',
  strength: 'pseudo.pseudo_total_strength', dexterity: 'pseudo.pseudo_total_dexterity',
  intelligence: 'pseudo.pseudo_total_intelligence', manaRegen: 'explicit.stat_789117908',
  attackLifeLeech: 'explicit.stat_2557965901', attackManaLeech: 'explicit.stat_707457662',
  weaponLifeLeech: 'explicit.stat_55876295', weaponManaLeech: 'explicit.stat_669069897',
  explicitAttackSpeed: 'explicit.stat_681332047', explicitPhysicalDamage: 'explicit.stat_1509134228',
});
const CURRENCIES = new Set(['exalted', 'divine', 'chaos', 'regal', 'alch', 'vaal', 'aug', 'transmute', 'annul', 'mirror']);
const WEAPONS = new Set(['sword', 'oneHandMace', 'twoHandMace']);
const own = (obj, key) => Object.hasOwn(obj, key);
const fail = () => { throw new Error('POE2_TRADE_LINK_ARGUMENT'); };
function fields(obj, allowed, required = []) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj) ||
      Object.getPrototypeOf(obj) !== Object.prototype ||
      Object.keys(obj).some(key => !allowed.includes(key)) ||
      required.some(key => !own(obj, key))) fail();
}
function number(value, min, max, integer = false) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max ||
      (integer && !Number.isInteger(value))) fail();
  return value;
}
function label(value, max) {
  if (typeof value !== 'string' || value.length > max || !/^[A-Za-z0-9][A-Za-z0-9 '.,()_-]*$/.test(value) ||
      value !== value.trim()) fail();
  return value;
}
function range(filter) {
  const value = {};
  if (own(filter, 'min')) value.min = number(filter.min, 0, 1000000);
  if (own(filter, 'max')) value.max = number(filter.max, 0, 1000000);
  if ((!own(value, 'min') && !own(value, 'max')) || (value.min ?? 0) > (value.max ?? Infinity)) fail();
  return value;
}

export function makePoe2TradeLink(input) {
  fields(input, ['game', 'league', 'category', 'rarity', 'base', 'name', 'status', 'stats', 'maxRequiredLevel', 'minItemLevel', 'minPhysicalDps', 'price'], ['game', 'league', 'category', 'rarity']);
  if (input.game !== 'poe2' || typeof input.category !== 'string' || !own(CATEGORIES, input.category) || !['rare', 'nonunique', 'unique'].includes(input.rarity)) fail();
  const league = label(input.league, 80);
  if (/\bSSF\b/i.test(league)) fail();
  const status = own(input, 'status') ? input.status : 'available';
  if (!['available', 'securable', 'online', 'any'].includes(status)) fail();
  const type = { category: { option: CATEGORIES[input.category] }, rarity: { option: input.rarity } };
  if (own(input, 'minItemLevel')) type.ilvl = { min: number(input.minItemLevel, 1, 100, true) };
  const query = { status: { option: status }, stats: [{ type: 'and', filters: [] }], filters: { type_filters: { filters: type } } };
  if (own(input, 'base')) query.type = label(input.base, 100);
  if (input.rarity === 'unique') {
    if (!own(input, 'name') || !own(input, 'base')) fail();
    query.name = label(input.name, 100);
  } else if (own(input, 'name')) fail();
  const stats = own(input, 'stats') ? input.stats : [];
  if (!Array.isArray(stats) || stats.length > 8) fail();
  const seen = new Set();
  for (const filter of stats) {
    fields(filter, ['stat', 'min', 'max'], ['stat']);
    if (typeof filter.stat !== 'string' || !own(STATS, filter.stat) || seen.has(filter.stat)) fail();
    seen.add(filter.stat);
    query.stats[0].filters.push({ id: STATS[filter.stat], value: range(filter) });
  }
  if (own(input, 'maxRequiredLevel')) query.filters.req_filters = { filters: { lvl: { max: number(input.maxRequiredLevel, 0, 100, true) } } };
  if (own(input, 'minPhysicalDps')) {
    if (!WEAPONS.has(input.category)) fail();
    query.filters.equipment_filters = { filters: { pdps: { min: number(input.minPhysicalDps, 0.01, 1000000) } } };
  }
  if (own(input, 'price')) {
    fields(input.price, ['currency', 'max'], ['currency', 'max']);
    if (!CURRENCIES.has(input.price.currency)) fail();
    query.filters.trade_filters = { filters: { price: { option: input.price.currency, max: number(input.price.max, 0.01, 1000000) } } };
  }
  // PoB's unauthenticated browser flow encodes the bare query (not {query, sort}).
  const encoded = gzipSync(JSON.stringify(query)).toString('base64').replaceAll('+', '-').replaceAll('/', '_');
  return { game: 'poe2', league, query, url: "https://www.pathofexile.com/trade2/search/poe2/" + encodeURIComponent(league) + "/" + encoded, verification: 'OFFLINE_LINK_ONLY' };
}
