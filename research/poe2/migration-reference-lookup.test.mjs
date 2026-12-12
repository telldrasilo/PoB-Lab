// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuildLabService, validBuildLabArguments, buildLabTools, LOOKUP, DESIGN } from './build-lab-service.mjs';
import { MIGRATION_1_0_PROFILE as profile } from './migration-1_0-profile.mjs';

const service = createBuildLabService({ runIsolatedTrial() { throw Error('lookup started an engine'); } });
const lookup = (query, extra) => service.call(LOOKUP, { profileId: profile.id, query, ...extra });
test('exact 1.0 sources describe an optional effect and its producer, with bounded relation filtering', async () => {
  const found = await lookup('насыщение молнией');
  assert.deepEqual(found.entries.map(row => row.id), ['ArcPlayer', 'OrbOfStormsPlayer']);
  assert.equal(found.entries[0].provenance.revision, profile.pins.pob);
  assert.equal(found.entries[0].evidence.measured, false);
  assert.equal((await lookup('lightning infusion', { relation: 'grants' })).entries[0].id, 'OrbOfStormsPlayer');
  assert.deepEqual((await lookup('Spark', { relation: 'triggers' })).entries, []);
  const one = await lookup('lightning infusion', { limit: 1 });
  assert.equal(one.truncated, true);
  assert.deepEqual(one.entries, found.entries.slice(0, 1));
});
test('archived builds, techniques and bilingual craft cards retain their own source identity', async () => {
  const { coverage, entries } = await lookup('Gemling Twister');
  assert.equal(coverage.archivedBuildLineages, 32);
  assert.equal(coverage.craftingCards, 191);
  const build = entries.find(row => row.kind === 'archived-build');
  assert.equal(build.profileId, null);
  assert.equal(build.patch, '0.5.5');
  assert.equal(new URL(build.provenance.originalUrl).hostname, 'poe.ninja');
  assert.equal(build.evidence.currentProfileCalculation, 'NOT_RUN');
  const card = (await lookup('флюкс')).entries.find(row => row.id === 'flux.conversion');
  assert.equal(card.applicability, 'transition');
  assert.ok(card.versionNote);
  assert.match(card.provenance.url, /#fluxconversion$/u);
  assert.equal((await lookup('Rend leech')).entries.find(row => row.kind === 'encyclopedia-technique').profileId, 'poe2-pob2-0240-tree-05');
  assert.deepEqual((await lookup('флюкс', { relation: 'uses' })).entries, []);
  assert.deepEqual((await lookup('unindexed phrase')).entries, []);
});
test('only lookup advertises the candidate profile', async () => {
  assert.ok(buildLabTools.find(tool => tool.name === LOOKUP).inputSchema.properties.profileId.enum.includes(profile.id));
  assert.equal(validBuildLabArguments(DESIGN, { profileId: profile.id, briefId: 'witch-campaign-boss-shock', available: [] }), false);
  await assert.rejects(lookup('spark', { limit: 13 }), /BUILD_LAB_ARGUMENTS_INVALID/u);
  await assert.rejects(lookup('spark', { url: 'https://example.invalid' }), /BUILD_LAB_ARGUMENTS_INVALID/u);
});
