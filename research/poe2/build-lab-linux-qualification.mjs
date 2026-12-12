// SPDX-License-Identifier: GPL-3.0-only
// Fixed CI check for the current PoE2 Build Lab worker. Production admission
// retains its separate root-owned manifest and artifact verification.
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { CURRENT_SOURCE_PROFILE, fixedCampaignPlan } from './build-lab-plan.mjs';
import { createBuildLabService, DESIGN, decodeBuildLabTrial } from './build-lab-service.mjs';
import { createLinuxBuildLabRuntime, createLinuxExperimentRuntime } from './linux-readonly-runtime.mjs';
import { createBuildExperimentService } from './build-experiment-result.mjs';
import { decodeExperimentTrial } from './build-experiment-contract.mjs';
import { inspectPreparedArtifact } from './readonly-snapshot-supervisor.mjs';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const insist = (ok, code) => { if (!ok) throw Error(code); };

async function qualify(work, engineSha) {
  const profile = CURRENT_SOURCE_PROFILE;
  insist(process.platform === 'linux' && process.getuid() !== 0 && isAbsolute(work ?? '') &&
    engineSha === profile.engineSha, 'BUILD_LAB_LINUX_SCOPE');
  const artifactRoot = join(work, 'artifact');
  const codeRoot = join(work, 'project');
  const scratchRoot = join(work, 'scratch');
  const stateRoot = join(work, 'state');
  const source = join(artifactRoot, 'inspect', 'src');
  for (const [file, digest] of [
    ['Data/Gems.lua', profile.gemsSha256],
    ['TreeData/0_5/tree.lua', profile.treeSha256],
  ]) insist(sha256(await readFile(join(source, file))) === digest, 'BUILD_LAB_LINUX_SOURCE');
  const project = { profile: 'project' };
  const expectedDigest = (await inspectPreparedArtifact(artifactRoot)).digest;
  const expectedCodeDigest = (await inspectPreparedArtifact(codeRoot, project)).digest;
  const runtime = { artifactRoot, scratchRoot, stateRoot, codeRoot, expectedDigest, expectedCodeDigest };
  const run = await createLinuxBuildLabRuntime(runtime);
  const requests = [];
  const service = createBuildLabService({ runIsolatedTrial: async bytes => {
    const { trial, index } = decodeBuildLabTrial(bytes);
    requests.push(trial === '1' ? 'capture' : index);
    const reply = await run(bytes);
    insist((await readdir(scratchRoot)).length === 0 && (await readdir(stateRoot)).length === 0,
      'BUILD_LAB_LINUX_CLEANUP');
    return reply;
  } });
  const plan = fixedCampaignPlan(profile.id);
  const result = await service.call(DESIGN, {
    profileId: profile.id, briefId: plan.briefId,
    available: [...new Set(plan.candidates.flatMap(candidate => candidate.required))],
  });
  insist(result.status === 'REIMPORT_VERIFIED_FIXED_SCOPE' &&
    requests.length === 4 && requests[0] === 'capture' &&
    requests.slice(1).every((value, i) => value === i + 1), 'BUILD_LAB_LINUX_REIMPORT');
  // Compare the published rounded Windows values after the service has
  // already required exact Linux capture-to-reimport equality.
  const windowsPrepared = [22.31775, 67.4492, 243.7435];
  for (const [i, row] of result.candidates.entries()) {
    const compressed = Buffer.from(row.artifact.code, 'base64url');
    const xml = inflateSync(compressed, { maxOutputLength: 65_536 });
    insist(row.sha256 === sha256(xml) &&
      Math.abs(row.measurements[2].averageHit - windowsPrepared[i]) < 0.001,
    'BUILD_LAB_LINUX_PARITY');
  }
  requests.length = 0;
  const base = await service.call(DESIGN, {
    profileId: profile.id, briefId: plan.briefId, available: plan.candidates[0].required,
  });
  insist(base.status === 'REIMPORT_VERIFIED_FIXED_SCOPE' &&
    base.candidates.length === 1 && base.blocked.length === 2 &&
    base.candidates[0].artifact.code === result.candidates[0].artifact.code &&
    requests.length === 2 && requests[0] === 'capture' && requests[1] === 1, 'BUILD_LAB_LINUX_BASE_REIMPORT');
  // Same already-enrolled recipe and staging. The experiment executor
  // gets fixed public Oracle25 only, never an RPC or owner build.
  const runExperiment = await createLinuxExperimentRuntime(runtime);
  const phases = [];
  const experiment = createBuildExperimentService({runIsolatedTrial:async bytes => {
    phases.push(decodeExperimentTrial(bytes).phase);
    return runExperiment(bytes);
  }});
  const input = (await readFile(join(codeRoot,'research/poe2/fixtures/public/oracle25.pob.txt'),'utf8')).trim();
  const measured = await experiment({version:1,game:'poe2',profileId:profile.id,input,format:'code',
    action:{sourceGroup:2,skillId:'BonestormPlayer',weaponSet:1},
    operations:[{type:'setItemResistance',slot:'Boots',element:'lightning',from:11,to:12}],
    scenarios:[{}],exportScenario:1});
  insist(measured.results[0].delta.LightningResist===1 &&
    measured.artifact.status==='REIMPORT_VERIFIED_EXPERIMENT_SCOPE' &&
    phases.join(',')==='capture,capture,verify' &&
    (await readdir(scratchRoot)).length===0 && (await readdir(stateRoot)).length===0,
    'BUILD_EXPERIMENT_LINUX_REIMPORT');
  insist((await inspectPreparedArtifact(artifactRoot)).digest === expectedDigest &&
    (await inspectPreparedArtifact(codeRoot, project)).digest === expectedCodeDigest, 'BUILD_LAB_LINUX_MUTATION');
  console.log(JSON.stringify({result:'POE2_BUILD_EXPERIMENT_LINUX_PUBLIC_REIMPORT_PASS',
    engineSha,sourceSha256:measured.sourceSha256,candidateSha256:measured.artifact.sha256}));
  return { result: 'POE2_BUILD_LAB_LINUX_FIXED_REIMPORT_PASS', engineSha,
    profile: profile.id, candidates: result.candidates.map(({ id, sha256 }) => ({ id, sha256 })) };
}

const [work, engineSha, ...extra] = process.argv.slice(2);
try {
  insist(extra.length === 0, 'BUILD_LAB_LINUX_SCOPE');
  console.log(JSON.stringify(await qualify(work, engineSha)));
} catch (error) {
  // Keep only bounded typed failure details and no XML or import code.
  const code = token => typeof token === 'string' && /^[A-Z][A-Z0-9_]{2,60}$/.test(token) ? token : null;
  console.error(JSON.stringify({ result: 'FAIL', reason: code(error?.message) ?? 'BUILD_LAB_LINUX_FAILED',
    stage: code(error?.supervisorStage), cause: code(error?.supervisorCause ?? error?.diagnostic),
    worker: code(error?.workerDiagnostic) }));
  process.exitCode = error?.message === 'INSPECT_CLOSE_UNCONFIRMED' ? 125 : 1;
}
