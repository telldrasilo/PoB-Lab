// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import { BRIEF_ID, CURRENT_SOURCE_PROFILE, PROFILE, fixedCampaignPlan, lookupMechanics, planCampaignShock } from './build-lab-plan.mjs';

const profileId = PROFILE.id;

test('lookup without a build distinguishes Shock sources, conditions, modifiers and exclusions', () => {
  const found = lookupMechanics({ profileId, query: 'ШОК ПО БОССУ' });
  assert.equal(found.entries.find(x => x.name === 'Orb of Storms').relation, 'applies');
  assert.equal(found.entries.find(x => x.name === 'Lightning Conduit').relation, 'uses');
  assert.equal(found.entries.find(x => x.name === 'Overcharge').relation, 'amplifies');
  assert.equal(found.entries.find(x => x.name === 'Shock Conduction').relation, 'triggers');
  assert.equal(found.entries.find(x => x.name === 'Elemental Focus').relation, 'blocks');
  assert.equal(found.coverage.length, 12);
  assert.equal(found.coverage.find(x => x.family === 'jewels').status, 'NOT_INDEXED');
  assert.equal(found.coverage.find(x => x.family === 'jewels').upstreamCount, 8);
  assert.equal(found.coverage.find(x => x.family === 'jewels').indexed, 0);
  assert.equal(found.coverage.find(x => x.family === 'environment').upstreamCount, null);
  assert.ok(found.entries.every(x => x.provenance.sha === PROFILE.engineSha && x.prerequisite));
  const limited = lookupMechanics({ profileId, query: 'shock', relation: 'applies', limit: 2 });
  assert.equal(limited.entries.length, 2);
  assert.equal(limited.truncated, true);
  assert.ok(limited.entries.every(x => x.relation === 'applies'));
  assert.equal(lookupMechanics({ profileId, query: 'unknown' }).status, 'QUERY_NOT_INDEXED');
});

test('unsupported games, profiles, cases and component confirmations fail closed', () => {
  assert.throws(() => lookupMechanics({ profileId: 'poe1', query: 'shock' }), /PROFILE_UNSUPPORTED/);
  assert.throws(() => lookupMechanics({ profileId: '0.5.5f', query: 'shock' }), /PROFILE_UNSUPPORTED/);
  assert.throws(() => lookupMechanics({ profileId, query: 'shock', limit: 13 }), /LOOKUP_INVALID/);
  assert.throws(() => planCampaignShock({ profileId, briefId: 'duelist' }), /BRIEF_UNSUPPORTED/);
  assert.throws(() => planCampaignShock({ profileId, briefId: BRIEF_ID, available: ['some-url'] }),
    /AVAILABILITY_INVALID/);
});

test('current source audit is explicit and does not relabel enrolled evidence', () => {
  const current = lookupMechanics({ profileId: CURRENT_SOURCE_PROFILE.id, query: 'shock' });
  assert.ok(current.entries.every(x => x.provenance.sha === CURRENT_SOURCE_PROFILE.engineSha));
  assert.equal(current.profile.patchCompatibility, 'UNVERIFIED');
  assert.notEqual(current.profile.treeSha256, PROFILE.treeSha256);
  assert.equal(current.coverage.find(x => x.family === 'socketables').upstreamCount, 305);
  assert.equal(fixedCampaignPlan().profile, PROFILE);
  assert.equal(fixedCampaignPlan(CURRENT_SOURCE_PROFILE.id).profile, CURRENT_SOURCE_PROFILE);
});

test('three repeatable dependency plans use a cold Arc fallback and report missing components', () => {
  const fixed = fixedCampaignPlan();
  assert.deepEqual(fixedCampaignPlan(), fixed);
  assert.deepEqual(fixed.candidates.map(x => x.groups.map(g => g.name)),
    [['Arc'], ['Arc', 'Orb of Storms'], ['Arc', 'Lightning Conduit']]);
  assert.ok(fixed.candidates.every(x => x.missing.length === 0 && x.scenarioGroups.coldBoss === 1));
  assert.equal(fixed.candidates[2].scenarioGroups.preparedBoss, 2);
  assert.equal(fixed.candidates[2].groups[1].level, 13);
  assert.deepEqual(fixed.components.OrbOfStormsPlayer, {
    name: 'Orb of Storms', level: 5, quality: 0, type: 'skill',
    requirements: { tier: 3, uncutSkillGemLevel: 5, characterLevel: 14, intelligence: 28 },
  });
  assert.match(fixed.progression.next, /level 5 Uncut Skill Gem/);
  const partial = planCampaignShock({ profileId, briefId: BRIEF_ID, available: ['ArcPlayer'] });
  assert.ok(partial.candidates[1].missing.includes('OrbOfStormsPlayer'));
  assert.ok(partial.candidates[2].missing.includes('LightningConduitPlayer'));
  assert.ok(partial.candidates.every(x => !x.missing.includes('ArcPlayer')));
});
