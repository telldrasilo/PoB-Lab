import { timingSafeEqual } from 'node:crypto';
import { basename } from 'node:path';

const BUILD = /^[\p{L}\p{N} _().-]{1,120}\.xml$/u;

export function safeBuildName(value) {
  if (typeof value !== 'string' || !BUILD.test(value) || value === '.' || value === '..' || basename(value) !== value || value.includes('..')) {
    throw new Error('INVALID_BUILD_NAME');
  }
  return value;
}

export function authorized(header, token) {
  if (!token || typeof header !== 'string' || !header.startsWith('Bearer ')) return false;
  const actual = Buffer.from(header.slice(7));
  const expected = Buffer.from(token);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

const FLAGS = new Set(['usePowerCharges', 'useFrenzyCharges', 'useEnduranceCharges', 'buffOnslaught', 'buffFortification', 'conditionLeeching', 'conditionFullLife']);
const BOSS = new Set(['None', 'Boss', 'Pinnacle', 'Uber']);
export function validateChanges(changes) {
  if (!Array.isArray(changes) || changes.length < 1 || changes.length > 8) throw new Error('INVALID_CHANGE_COUNT');
  return changes.map((entry) => {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) throw new Error('INVALID_CHANGE');
    const {type} = entry;
    if (type === 'flask' && Number.isInteger(entry.slot) && entry.slot >= 1 && entry.slot <= 5 && typeof entry.active === 'boolean') return { tool: 'toggle_flask', arguments: {flask_number: entry.slot, active: entry.active} };
    if (type === 'level' && Number.isInteger(entry.level) && entry.level >= 1 && entry.level <= 100) return { tool: 'set_character_level', arguments: {level: entry.level} };
    if (type === 'spec' && Number.isInteger(entry.index) && entry.index >= 1 && entry.index <= 30) return { tool: 'select_spec', arguments: {index: entry.index} };
    if (type === 'item_set' && Number.isInteger(entry.index) && entry.index >= 1 && entry.index <= 30) return { tool: 'select_item_set', arguments: {index: entry.index} };
    if (type === 'config' && FLAGS.has(entry.key) && typeof entry.value === 'boolean') return { tool: 'set_config', arguments: {config_name: entry.key, value: entry.value} };
    if (type === 'config' && entry.key === 'enemyIsBoss' && BOSS.has(entry.value)) return { tool: 'set_config', arguments: {config_name: entry.key, value: entry.value} };
    throw new Error('CHANGE_NOT_ALLOWED');
  });
}
