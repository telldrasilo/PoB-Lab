// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { CURRENT_SOURCE_PROFILE, PROFILE, lookupMechanics } from './build-lab-plan.mjs';
import { lookupTechniques, validTechniqueLookup } from './build-techniques.mjs';

const revision = 'bc41b402e73e96628c1d13c7618cb6733fe16f0e';
const upstream = '473b801a0c64ab8d735f92077334e49134c4c8c5';
const input = (query, overrides) => ({ kind: 'techniques', profileId: CURRENT_SOURCE_PROFILE.id, query, ...overrides });
const catalogPath = new URL('./build-techniques-index.json', import.meta.url);
const cardsPath = new URL('./techniques/', import.meta.url);

test('the bundled index covers exactly the 16 pinned cards and identifies their source bytes', () => {
  const rows = JSON.parse(readFileSync(catalogPath, 'utf8'));
  assert.equal(rows.length, 16);
  assert.deepEqual(rows.map(({ path }) => path),
    readdirSync(cardsPath).sort().map(name => 'techniques/' + name));

  for (const row of rows) {
    // Preserve the content digest independently of the platform checkout EOL.
    const card = readFileSync(new URL(row.path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
    assert.equal(createHash('sha256').update(card).digest('hex'), row.sha256, row.path);
    assert.ok(row.casePaths.length && row.evidencePaths.length);
  }
});

for (const [query, slug, casePath, proofPath, precondition] of [
  ['локальная оплата Life', 'local-and-global-costs', 'sheriff-life-cost-cycle', 'sheriff-life-cost-native', /Blood Rush/u],
  ['Blood Magic Atalui', 'local-and-global-costs', 'sheriff-life-cost-cycle', 'sheriff-life-cost-native', /Atalui/u],
  ['временные сопротивления', 'temporary-resistance-budget', 'angormus-hcssf-progression', 'angormus-resistance-native', /Armour/u],
  ['Rend leech', 'action-cycle-prerequisites', 'atlas-action-cycle', 'atlas-rend-leech-native', /Life Leech III/u],
  ['Minion Pact', 'expendable-minion-roles', 'benk-ssf-resource-cycle', 'benk-minion-pact-native', /Presence=1/u],
  ['смена ресурса Eldritch Battery', 'resource-pool-reassignment', 'lullaby-resource-transition', 'lullaby-eb-native', /Archmage/u],
]) {
  test('lookup ranks the relevant technique and pins its case and evidence for ' + query, () => {
    const response = lookupTechniques(input(query));
    assert.equal(response.status, 'PARTIAL_TECHNIQUE_CATALOG');
    assert.equal(response.profile.engineSha, upstream);
    assert.equal(response.profile.engineVersion, '0.24.0');
    assert.equal(response.profile.patchCompatibility, 'UNVERIFIED');
    const [entry] = response.entries;
    const path = 'techniques/' + slug + '.md';
    const base = 'https://github.com/telldrasilo/PoB-Lab/blob/' + revision + '/research/build-encyclopedia/';
    assert.equal(entry.kind, 'encyclopedia-technique');
    assert.equal(entry.id, path);
    assert.equal(entry.provenance.revision, revision);
    assert.equal(entry.provenance.url, base + path);
    assert.match(entry.prerequisites.join(' '), precondition);
    assert.equal(entry.evidence.status, 'NATIVE_SELECTED_EFFECT');
    assert.equal(entry.evidence.currentGameCompatibility, 'UNVERIFIED');
    assert.equal(entry.evidence.authorIntent, 'UNKNOWN');
    assert.ok(entry.evidence.limits.length);
    assert.ok(entry.evidence.caseLinks.includes(base + 'analyses/' + casePath + '.md'));
    assert.ok(entry.evidence.evidenceLinks.includes(base + 'analyses/evidence/' + proofPath + '.json'));
    assert.equal(Object.hasOwn(entry, 'relation'), false);
  });
}

test('normalization, tie order, truncation and unknown queries are deterministic', () => {
  const request = input('２-й');
  assert.equal(lookupTechniques(request).status, 'TECHNIQUE_QUERY_NOT_INDEXED');
  const full = lookupTechniques(input('Life'));
  assert.ok(full.entries.length > 1);
  const limited = lookupTechniques(input(' LIFE! ', { limit: 1 }));
  assert.deepEqual(limited.entries, full.entries.slice(0, 1));
  assert.equal(limited.truncated, true);
  assert.deepEqual(lookupTechniques(input('несуществующий термин')).entries, []);
  assert.equal(lookupTechniques(input('низкий уровень камня')).entries[0].evidence.status,
    'SNAPSHOTS_AND_PINNED_RULES');
});

test('only the explicit technique lookup is accepted, preserving mechanical relation semantics', () => {
  for (const args of [
    null, [], input('⚔'), input('x'.repeat(101)), input('life', { limit: 13 }),
    input('Minion Pact', { kind: undefined }), input('life', { relation: 'uses' }),
    input('life', { profileId: PROFILE.id }), input('life', { extra: true }),
  ]) {
    assert.equal(validTechniqueLookup(args), false);
    assert.throws(() => lookupTechniques(args), /BUILD_LAB_TECHNIQUE_LOOKUP_INVALID/u);
  }
  assert.equal(lookupMechanics({ profileId: CURRENT_SOURCE_PROFILE.id, query: 'Minion Pact' }).status,
    'QUERY_NOT_INDEXED');
  const shock = lookupMechanics({ profileId: CURRENT_SOURCE_PROFILE.id, query: 'shock', relation: 'grants' });
  assert.deepEqual(shock.entries, []);
  const consumed = lookupMechanics({ profileId: CURRENT_SOURCE_PROFILE.id, query: 'lightning infusion', relation: 'consumes' });
  assert.deepEqual(consumed.entries.map(row => [row.id, row.relation]), [['ArcPlayer', 'consumes']]);
});
