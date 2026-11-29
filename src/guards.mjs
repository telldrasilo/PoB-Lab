import { timingSafeEqual } from 'node:crypto';
import { basename } from 'node:path';
import {assertXmlBudget} from './xml-budget.mjs';

const BUILD = /^[\p{L}\p{N} _().-]{1,120}\.xml$/u;

export function safeBuildName(value) {
  if (typeof value !== 'string' || !BUILD.test(value) || value === '.' || value === '..' || basename(value) !== value || value.includes('..')) {
    throw new Error('INVALID_BUILD_NAME');
  }
  // Win32 device aliases are reserved even when followed by an extension.
  const stem=value.split('.')[0].trim();
  if(/^(?:CON|PRN|AUX|NUL|COM[0-9¹²³]|LPT[0-9¹²³])$/i.test(stem))throw Error('INVALID_BUILD_NAME');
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


// Preflight only: the engine still validates XML syntax/semantics. Accept only
// plain, bounded UTF-8 PoB XML; never allow DTD/entity declarations or XInclude.
export const MAX_XML_BYTES=5*1024*1024;
export function assertPobXml(xml,errorCode='INVALID_POB_XML'){
  if(typeof xml!=='string'||Buffer.byteLength(xml,'utf8')>MAX_XML_BYTES||
     /[\x00-\x08\x0b\x0c\x0e-\x1f\ufffd]/u.test(xml)||
     /<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xml)||
     /http:\/\/www\.w3\.org\/2001\/XInclude/i.test(xml)||
     !/^\uFEFF?\s*(?:<\?xml\s+[^?]*\?>\s*)?<PathOfBuilding(?:\s|\/?>)/u.test(xml)||
     !/(?:<\/PathOfBuilding\s*>|<PathOfBuilding\s*\/>)\s*$/u.test(xml))
    throw Error(errorCode);
  const decl=xml.match(/^\uFEFF?\s*<\?xml\s+([^?]*)\?>/u);
  if(decl){
    const encoding=decl[1].match(/\bencoding\s*=\s*(['"])(.*?)\1/i);
    if(encoding&&!/^utf-8$/i.test(encoding[2]))throw Error(errorCode);
  }
  assertXmlBudget(xml,errorCode);
  return xml;
}

// Decode the actual request bytes, not a lossy UTF-8 string. Retain BOM so
// JSON.parse keeps rejecting it as before. The gateway bounds bytes upstream.
export function decodeRpcBody(bytes){
  return JSON.parse(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes));
}

export function validRpcId(id){
  return typeof id==='string'||typeof id==='number'&&Number.isFinite(id);
}
