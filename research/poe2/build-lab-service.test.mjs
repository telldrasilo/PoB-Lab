// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { inflateSync } from 'node:zlib';
import { createServer } from 'node:http';
import { createHandler } from '../../src/server.mjs';
import { preparePoe2BuildLabStartup } from '../../src/poe2-readonly-startup.mjs';
import { createBuildLabService, decodeBuildLabTrial, LOOKUP, DESIGN } from './build-lab-service.mjs';
import { BRIEF_ID, CURRENT_SOURCE_PROFILE, fixedCampaignPlan } from './build-lab-plan.mjs';
import { captureName, candidateFiles } from './build-lab-ci.mjs';

const profileId = CURRENT_SOURCE_PROFILE.id;
const plan = fixedCampaignPlan(profileId);
const args = { profileId, briefId: BRIEF_ID, available: [...new Set(plan.candidates.flatMap(c => c.required))] };
const packed = value => ({ status: 'OBSERVED', value });
const wire = (trial, content) => 'POB2_BUILD_LAB_WIRE_V1\t' + JSON.stringify({ version: 1, trial, ...content }) + '\n';
const fields = ['pack', 'coldBoss', 'preparedBoss'];
const xml = i => `<PathOfBuilding2><Build targetVersion="0_1" level="52" className="Witch" characterLevelAutoMode="false"/><Tree activeSpec="1"><Spec treeVersion="0_5" classInternalId="1"/></Tree><Skills/><Notes>case ${i}</Notes></PathOfBuilding2>`;
test('the startup gate is opt-in and turns host binding failure into an unavailable PoE2 feature', async () => {
  let calls = 0;
  const loadTrial = async () => { calls++; throw Error('example host path'); };
  assert.deepEqual(await preparePoe2BuildLabStartup({loadTrial}), {poe2BuildLab:null,state:'DISABLED',reason:null});
  assert.equal(calls, 0);
  assert.deepEqual(await preparePoe2BuildLabStartup({enabled:true,loadTrial}),
    {poe2BuildLab:null,state:'UNAVAILABLE',reason:'POB2_STARTUP_UNVERIFIED'});
  const bound = await preparePoe2BuildLabStartup({enabled:true,loadTrial:async()=>fixtureRunner().runIsolatedTrial});
  assert.equal(bound.state,'CANDIDATE_BOUND');
  assert.equal(typeof bound.poe2BuildLab.call,'function');
});
function fixtureRunner(behavior = '') {
  const files = Object.fromEntries(candidateFiles.map((f, i) => [f, xml(i)]));
  const captured = plan.candidates.map((candidate, i) => ({
    id: candidate.id,
    exact: Array.from({ length: i === 0 ? 6 : 7 }, (_, k) => `${i}:${k}`),
    measurements: fields.map((scenario, j) => ({
      context: { version: packed('0.24.0'), skill: packed(candidate.groups[candidate.scenarioGroups[scenario] - 1].name),
        effectiveShock: packed(j === 2) },
      stats: { Life: packed(654), CurrentShock: packed(j === 2 ? 30 : 0),
        AverageDamage: packed(i === 1 && j === 2 ? 60 : 20) },
      lightningInfused: i === 1 && j === 2,
    })),
    control: i > 0 ? { context: { skill: packed(candidate.groups[1].name), effectiveShock: packed(false) },
      stats: { AverageDamage: packed(20), ManaCost: packed(20) } } : null,
  }));
  files[captureName] = JSON.stringify(captured);
  const seen = [];
  return {
    seen,
    async runIsolatedTrial(bytes) {
      const r = JSON.parse(bytes.toString('utf8'));
      seen.push(r);
      if (r.trial === '1') {
        if (behavior === 'engine-failed') throw Error('INSPECT_ENGINE_FAILED');
        const selection = Object.fromEntries(r.indices.map(index => [
          candidateFiles[index - 1], files[candidateFiles[index - 1]],
        ]));
        const projected = structuredClone(r.indices.map(index => captured[index - 1]));
        if (behavior === 'measurement-mismatch') projected[0].measurements[2].stats.AverageDamage.value += 1;
        selection[captureName] = JSON.stringify(projected);
        if (behavior === 'extra-file') selection.extra = 'unexpected';
        return wire('1', { files: selection });
      }
      if (behavior === 'uncertain') throw Error('INSPECT_CLOSE_UNCONFIRMED');
      assert.equal(r.xml, files[candidateFiles[r.index - 1]]);
      const sha256 = createHash('sha256').update(r.xml).digest('hex');
      const { exact, measurements, control } = captured[r.index - 1];
      return wire('2', { proof: { index: r.index,
        exact: behavior === 'mismatch' ? ['wrong'] : exact, measurements, control, sha256 } });
    },
  };
}

test('release codes only after separate reimports of each exact candidate', async () => {
  const runner = fixtureRunner();
  const service = createBuildLabService(runner);
  const result = await service.call(DESIGN, args);
  assert.equal(result.status, 'REIMPORT_VERIFIED_FIXED_SCOPE');
  assert.deepEqual(runner.seen.map(r => [r.trial, r.index]), [['1', undefined], ['2', 1], ['2', 2], ['2', 3]]);
  for (const [i, candidate] of result.candidates.entries()) {
    assert.deepEqual(candidate.required, plan.candidates[i].required);
    assert.deepEqual(candidate.groups, plan.candidates[i].groups);
    assert.equal(candidate.preparation, plan.candidates[i].preparation);
    assert.equal(candidate.fallback, plan.candidates[i].fallback);
    const restored = inflateSync(Buffer.from(candidate.artifact.code, 'base64url'));
    assert.equal(restored.toString('utf8'), xml(i));
    assert.equal(createHash('sha256').update(restored).digest('hex'), candidate.artifact.id);
  }
});

test('available stages build and independently reimport only their full variants', async () => {
  const base = plan.candidates[0].required;
  for (const [extra, indices] of [
    [[], [1]],
    [['OrbOfStormsPlayer'], [1, 2]],
    [['LightningConduitPlayer'], [1, 3]],
    [['OrbOfStormsPlayer', 'LightningConduitPlayer'], [1, 2, 3]],
  ]) {
    const runner = fixtureRunner();
    const result = await createBuildLabService(runner).call(DESIGN, { ...args, available: [...base, ...extra] });
    assert.equal(result.status, 'REIMPORT_VERIFIED_FIXED_SCOPE');
    assert.deepEqual(result.candidates.map(row => row.id), indices.map(index => plan.candidates[index - 1].id));
    assert.deepEqual(runner.seen.map(row => row.index), [undefined, ...indices]);
    for (const request of runner.seen) assert.deepEqual(request.indices, indices);
    for (const [i, candidate] of result.candidates.entries())
      assert.equal(inflateSync(Buffer.from(candidate.artifact.code, 'base64url')).toString(), xml(indices[i] - 1));
    assert.equal(result.blocked.length, 3 - indices.length);
    for (const candidate of result.blocked) {
      assert.deepEqual(candidate.missing, [candidate.id === 'orb-infusion' ? 'OrbOfStormsPlayer' : 'LightningConduitPlayer']);
      assert.equal(candidate.artifact, undefined);
      assert.equal(candidate.measurements, undefined);
    }
    if (!indices.includes(2)) assert.equal(result.comparison.arcPreparedAverageHitDelta, null);
  }
});

test('partial wire refuses invalid selection and reimport outside the selection', () => {
  const bytes = fields => Buffer.from(JSON.stringify({ version: 1, plan: JSON.stringify(plan), ...fields }));
  for (const indices of [[], [2], [3, 1], [1, 1], [1, 4], null, ['1']]) {
    assert.throws(() => decodeBuildLabTrial(bytes({ trial: '1', indices })), /BUILD_LAB_WORKER_REQUEST/);
  }
  assert.throws(() => decodeBuildLabTrial(bytes({ trial: '2', indices: [1, 3], index: 2, xml: xml(1) })),
    /BUILD_LAB_WORKER_REQUEST/);
  assert.equal(decodeBuildLabTrial(bytes({ trial: '2', indices: [1, 3], index: 3, xml: xml(2) })).index, 3);
});

test('missing components, divergent evidence, and uncertain close never release an artifact', async () => {
  const runner = fixtureRunner('mismatch');
  const service = createBuildLabService(runner);
  const missing = await service.call(DESIGN, { ...args, available: ['ArcPlayer'] });
  assert.equal(missing.status, 'NEEDS_COMPONENTS');
  assert.ok(missing.plan.candidates.every(candidate => candidate.missing.includes('lapis-int')));
  assert.deepEqual(missing.plan.components['lapis-int'], { slot: 'Amulet', base: 'Lapis Amulet',
    implicit: '+15 to Intelligence', rarity: 'Magic', itemLevel: 44, explicit: '+24 to Intelligence' });
  assert.equal(runner.seen.length, 0);
  await assert.rejects(service.call(DESIGN, args), /BUILD_LAB_REIMPORT_MISMATCH/);
  assert.equal(runner.seen.length, 2);
  const uncertain = fixtureRunner('uncertain');
  const isolated = createBuildLabService(uncertain);
  await assert.rejects(isolated.call(DESIGN, args), /INSPECT_CLOSE_UNCONFIRMED/);
  await assert.rejects(isolated.call(DESIGN, args), /BUILD_LAB_QUARANTINED/);
  assert.equal(uncertain.seen.length, 2);
  const baseArgs = { ...args, available: plan.candidates[0].required };
  await assert.rejects(createBuildLabService(fixtureRunner('engine-failed')).call(DESIGN, baseArgs), /INSPECT_ENGINE_FAILED/);
  await assert.rejects(createBuildLabService(fixtureRunner('extra-file')).call(DESIGN, baseArgs), /BUILD_LAB_CAPTURE_INVALID/);
  await assert.rejects(createBuildLabService(fixtureRunner('measurement-mismatch')).call(DESIGN, baseArgs), /BUILD_LAB_REIMPORT_MISMATCH/);
  const lookup = await isolated.call(LOOKUP, { profileId, query: 'shock' });
  assert.ok(lookup.entries.some(row => row.relation === 'applies'));
  assert.equal(uncertain.seen.length, 2);
});

test('gateway keeps catalogue unchanged without the PoE2 binding and strictly validates bound lookup', async () => {
  const token = 'synthetic-token-for-poe2-unit-tests';
  const runner = fixtureRunner();
  for (const enabled of [false, true]) {
    const poe2BuildLab = enabled ? createBuildLabService(runner) : null;
    const server = createServer(createHandler({ token, lab: {}, poe2BuildLab, experimentsEnabled: true, importsEnabled: true }));
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
      async function call(method, params) {
        const response = await fetch('http://127.0.0.1:' + server.address().port + '/mcp', {
          method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        });
        return response.json();
      }
      const names = (await call('tools/list', {})).result.tools.map(t => t.name);
      assert.deepEqual(names, ['pob_status', 'pob_list_builds', 'pob_inspect_build', 'pob_simulate',
        'pob_import_build', ...(enabled ? [LOOKUP, DESIGN] : [])]);
      const invalid = await call('tools/call', { name: LOOKUP, arguments: { profileId, query: 'shock', build_name: 'x.xml' } });
      assert.equal(invalid.error.message, enabled ? 'INVALID_TOOL_PARAMETERS_ARGUMENTS' : 'UNKNOWN_TOOL');
      if (enabled) {
        const valid = await call('tools/call', { name: LOOKUP, arguments: { profileId, query: 'шок по боссу' } });
        assert.equal(JSON.parse(valid.result.content[0].text).effect, 'shock');
      }
    } finally { await new Promise(resolve => server.close(resolve)); }
  }
  assert.equal(runner.seen.length, 0);
});
