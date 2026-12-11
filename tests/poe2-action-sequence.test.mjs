// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {evaluateActionSequence} from '../research/poe2/action-sequence.mjs';
import {evaluateAtlasSequence} from '../research/poe2/atlas-action-sequence.mjs';

const pool = (life = 0, mana = 0, energyShield = 0) => ({life, mana, energyShield});
const caps = pool(100, 100, 100);
const action = (extra = {}) => ({weaponSet: 2, cost: pool(), ...extra});
const step = (atMs, event, id) => id === undefined ? {atMs, event} : {atMs, event, action: id};
const plan = (steps, horizonMs, current = pool(50, 50, 50)) => ({steps, horizonMs, current, weaponSet: 2});
const run = (steps, rules, options = {}) => evaluateActionSequence(
  plan(steps, options.horizonMs ?? 4000, options.current),
  {caps, flows: options.flows ?? pool(), actions: rules},
);
const last = result => result.trace.at(-1);

test('insufficient upfront cost never spends resources or schedules a hit', () => {
  const report = run([step(0, 'use', 'cast'), step(500, 'hit')],
    {cast: action({cost: pool(4, 51), requiresResolution: true, hitGain: pool(20)})});
  assert.equal(report.firstBlocker.reason, 'UPFRONT_COST');
  assert.deepEqual(last(report).pools, pool(50, 50, 50));
  assert.equal(report.trace.length, 2);
});

test('channel reaches its exact resource boundary between events', () => {
  const report = run([step(0, 'startChannel', 'beam'), step(3500, 'stopChannel')],
    {beam: action({cost: pool(0, 20), drain: pool(0, 18)})}, {flows: pool(0, 6)});
  assert.equal(report.firstBlocker.reason, 'RESOURCE_EXHAUSTED');
  assert.equal(last(report).atMs, 2500);
  assert.equal(last(report).pools.mana, 0);
});
test('stopping a channel caps subsequent recovery and permits a later restart', () => {
  const report = run([step(0, 'startChannel', 'beam'), step(1000, 'stopChannel'),
    step(3000, 'startChannel', 'beam'), step(3500, 'stopChannel')],
    {beam: action({cost: pool(0, 20), drain: pool(0, 30)})}, {flows: pool(0, 45)});
  assert.equal(report.status, 'COMPLETE_IN_MODEL');
  assert.equal(report.trace[3].pools.mana, 80);
  assert.equal(report.trace[4].pools.mana, 87.5);
  assert.equal(last(report).pools.mana, 100);
});
test('cooldown starts on payment and refuses an early repeat', () => {
  const report = run([step(0, 'use', 'cast'), step(999, 'use', 'cast')],
    {cast: action({cost: pool(0, 10), cooldownMs: 1000})});
  assert.equal(report.firstBlocker.reason, 'COOLDOWN');
  assert.equal(last(report).pools.mana, 40);
});
test('a single leech instance ends at its expiry, before an equal-time action', () => {
  const rules = {hit: action({requiresResolution: true,
    leech: {rate: 10, durationMs: 1000, atFullLife: 'stop'}})};
  const events = [step(0, 'use', 'hit'), step(100, 'hit'), step(1099, 'wait'),
    step(1100, 'wait'), step(1101, 'wait')];
  const result = run(events, rules);
  assert.equal(result.trace.find(row => row.atMs === 1099).leeching, true);
  assert.deepEqual(result.trace.filter(row => row.atMs === 1100).map(row => [row.event, row.leeching]),
    [['leechExpired', false], ['wait', false]]);
  assert.equal(result.trace.find(row => row.atMs === 1101).leeching, false);
  assert.equal(last(result).pools.life, 60);
  assert.deepEqual(run(events, rules), result);
});
test('unresolved hit, wrong set and unordered input do not imply a completed action', () => {
  assert.equal(run([step(0, 'use', 'hit')], {hit: action({requiresResolution: true})})
    .firstBlocker.reason, 'ACTION_OUTCOME_PENDING');
  assert.equal(run([step(0, 'use', 'hit')], {hit: action({weaponSet: 1})})
    .firstBlocker.reason, 'WEAPON_SET');
  assert.throws(() => run([step(20, 'wait'), step(20, 'wait')], {}), /POE2_ACTION_SEQUENCE_STEP/);
  assert.throws(() => run(Array.from({length: 17}, (_, i) => step(i, 'wait')), {}),
    /POE2_ACTION_SEQUENCE_INPUT/);
});

const atlas = JSON.parse(readFileSync(new URL('../research/poe2/evidence/atlas-package2-live-2026-12-11.json', import.meta.url),
  'utf8')).observations;
const atlasPlan = ({event = 'hit', oilAt = 900, current = pool(1300, 100, 26)} = {}) =>
  plan([step(0, 'use', 'rend'), step(400, event), step(oilAt, 'startChannel', 'oil')], 4000, current);

test('actual Atlas observations separate one-hit uncertainty and explicit mean-hit branch', () => {
  const diagnostic = evaluateAtlasSequence(atlasPlan(), atlas);
  assert.equal(diagnostic.firstBlocker.reason, 'SINGLE_HIT_LEECH_AMOUNT');
  assert.equal(diagnostic.firstBlocker.atMs, 400);
  const conditional = evaluateAtlasSequence(atlasPlan(), atlas, {meanHit: true});
  assert.equal(conditional.model, 'CONDITIONAL_MEAN_HIT');
  assert.equal(conditional.requirements.deficits.dex.amount, 22);
  assert.equal(conditional.firstBlocker.reason, 'CHANNEL_PAYMENT_TIMING');
  assert.equal(conditional.firstBlocker.staticObservation.speed, 11.1684);
  assert.equal(last(conditional).leeching, true);
  assert.ok(Math.abs(last(conditional).pools.life - 1309.376) < 1e-9);
  assert.equal(conditional.cycleDps, null);
});
test('miss, no target, disabled support and expiry select the measured leech-off Oil context', () => {
  const controls = [
    [atlasPlan({event: 'miss'}), {meanHit: true}],
    [atlasPlan({event: 'noTarget'}), {meanHit: true}],
    [atlasPlan(), {leechSupport: false}],
    [atlasPlan({oilAt: 3000}), {meanHit: true}],
  ];
  for (const [input, options] of controls) {
    const report = evaluateAtlasSequence(input, atlas, options);
    assert.equal(report.firstBlocker.staticObservation.speed, 10.1352);
    assert.equal(last(report).leeching, false);
  }
});
test('Atlas refuses insufficient upfront mana before the channel timing gap', () => {
  const report = evaluateAtlasSequence(atlasPlan({oilAt: 500, current: pool(1300, 20, 26)}),
    atlas, {meanHit: true});
  assert.equal(report.firstBlocker.reason, 'UPFRONT_COST');
  assert.deepEqual(report.firstBlocker.resources, ['mana']);
});
test('Atlas stops at full life and weapon swap when their leech rules are unknown', () => {
  const full = evaluateAtlasSequence(atlasPlan({current: pool(1408, 100, 26)}), atlas, {meanHit: true});
  assert.equal(full.firstBlocker.reason, 'LIFE_LEECH_AT_FULL_LIFE');
  assert.equal(last(full).pools.life, 1412);
  assert.ok(full.firstBlocker.atMs > 400 && full.firstBlocker.atMs < 900);
  const swapPlan = atlasPlan();
  swapPlan.steps[2] = {...step(800, 'swap'), weaponSet: 1};
  assert.equal(evaluateAtlasSequence(swapPlan, atlas, {meanHit: true}).firstBlocker.reason,
    'LEECH_ACROSS_WEAPON_SWAP');
});
test('Atlas refuses mixed or changed native context and unqualified repeats', () => {
  const mixed = structuredClone(atlas);
  mixed.oilOn.metrics.ManaUnreserved -= 1;
  assert.throws(() => evaluateAtlasSequence(atlasPlan(), mixed), /POE2_ATLAS_READBACK/);
  const repeated = atlasPlan();
  repeated.steps.splice(2, 0, step(500, 'use', 'rend'));
  assert.throws(() => evaluateAtlasSequence(repeated, atlas), /POE2_ATLAS_SINGLE_USE/);
});
