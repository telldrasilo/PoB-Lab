// SPDX-License-Identifier: GPL-3.0-only
import { readFileSync } from 'node:fs';
import { CURRENT_SOURCE_PROFILE } from './build-lab-plan.mjs';

export const TECHNIQUE_LOOKUP_KIND = 'techniques';
const CORPUS_REVISION = 'bc41b402e73e96628c1d13c7618cb6733fe16f0e';
const CORPUS_PATH = 'research/build-encyclopedia';
const CORPUS_URL = 'https://github.com/telldrasilo/PoB-Lab/blob/' + CORPUS_REVISION + '/';
const paths = ['kind', 'profileId', 'query', 'limit'];
const limitDefault = 12;
let index;

const normalize = text => text.normalize('NFKC').toLowerCase().replaceAll('ё', 'е')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

function getIndex() {
  if (!index) {
    const rows = JSON.parse(readFileSync(new URL('./build-techniques-index.json', import.meta.url), 'utf8'));
    index = rows.map(row => {
      const aliases = row.aliases.map(normalize);
      const phrases = [row.title, ...row.keywords].map(normalize);
      const words = new Set([...aliases, ...phrases].flatMap(text => text.split(' ')));
      return { row, aliases, phrases, words };
    });
  }
  return index;
}

function link(path) {
  return CORPUS_URL + CORPUS_PATH + '/' + path;
}

export function validTechniqueLookup(args) {
  return args !== null && typeof args === 'object' && !Array.isArray(args) &&
    Object.keys(args).every(key => paths.includes(key)) &&
    args.kind === TECHNIQUE_LOOKUP_KIND && args.profileId === CURRENT_SOURCE_PROFILE.id &&
    typeof args.query === 'string' && args.query.length <= 100 && normalize(args.query).length > 0 &&
    (args.limit === undefined || Number.isInteger(args.limit) && args.limit >= 1 && args.limit <= limitDefault);
}

function rank(query, tokens, entry) {
  if (entry.aliases.includes(query)) return 4;
  if (entry.phrases.includes(query)) return 3;
  if ([...entry.aliases, ...entry.phrases].some(text => (' ' + text + ' ').includes(' ' + query + ' '))) return 2;
  return tokens.every(token => entry.words.has(token)) ? 1 : 0;
}

function project(row) {
  return {
    kind: 'encyclopedia-technique',
    id: row.path,
    title: row.title,
    task: row.task,
    prerequisites: [...row.prerequisites],
    provenance: {
      corpus: CORPUS_PATH,
      revision: CORPUS_REVISION,
      path: CORPUS_PATH + '/' + row.path,
      sha256: row.sha256,
      url: link(row.path),
    },
    evidence: {
      status: row.status,
      scope: row.scope,
      limits: row.limits,
      currentGameCompatibility: 'UNVERIFIED',
      authorIntent: 'UNKNOWN',
      caseLinks: row.casePaths.map(link),
      evidenceLinks: row.evidencePaths.map(link),
    },
  };
}

export function lookupTechniques(args) {
  if (!validTechniqueLookup(args)) throw Error('BUILD_LAB_TECHNIQUE_LOOKUP_INVALID');

  const query = normalize(args.query);
  const tokens = query.split(' ');
  const entries = getIndex();
  const matches = entries.map(entry => ({ score: rank(query, tokens, entry), row: entry.row }))
    .filter(entry => entry.score > 0)
    .sort((left, right) => right.score - left.score);
  const limit = args.limit ?? limitDefault;

  return {
    kind: TECHNIQUE_LOOKUP_KIND,
    profile: CURRENT_SOURCE_PROFILE,
    status: matches.length ? 'PARTIAL_TECHNIQUE_CATALOG' : 'TECHNIQUE_QUERY_NOT_INDEXED',
    coverage: { indexed: entries.length, scope: 'ENCYCLOPEDIA_RESEARCH_CARDS' },
    truncated: matches.length > limit,
    entries: matches.slice(0, limit).map(({ row }) => project(row)),
  };
}
