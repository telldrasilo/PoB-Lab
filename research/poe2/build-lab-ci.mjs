// SPDX-License-Identifier: GPL-3.0-only
// Internal fixed-fixture evidence only. No production executor or file endpoint.
import { createHash } from 'node:crypto';
import { readFileSync, lstatSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CURRENT_SOURCE_PROFILE, fixedCampaignPlan } from './build-lab-plan.mjs';
import {PRIMARY} from './primary-profile.mjs';
import {decodeMigrationXmlDeclarations} from './migration-1_0-profile.mjs';
import { prepareNativeFixture } from './native-import-check.mjs';

export const planName = 'build-lab-plan.json';
export const captureName = 'build-lab-capture.json';
export const candidateFiles = Object.freeze(['build-lab-1.xml', 'build-lab-2.xml', 'build-lab-3.xml']);
export const transferFiles = Object.freeze([...candidateFiles, captureName]);
export const planBytes = () => Buffer.from(JSON.stringify(fixedCampaignPlan()));

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const insist = (test, code) => { if (!test) throw Error(code); };
const value = observation => observation?.status === 'OBSERVED' ? observation.value : null;

export function verifyPilotCapture(files, profileId, indices = candidateFiles.map((_, i) => i + 1)) {
  const plan = fixedCampaignPlan(profileId);
  const captured = JSON.parse(files[captureName].toString('utf8'));
  insist(Array.isArray(captured) && captured.length === indices.length, 'BUILD_LAB_CAPTURE_COUNT');
  const candidates = indices.map((index, i) => {
    const candidate = plan.candidates[index - 1];
    const bytes = files[candidateFiles[index - 1]];
    const { expected } = profileId===PRIMARY.id?decodeMigrationXmlDeclarations(bytes.toString('utf8'),true):prepareNativeFixture(bytes);
    insist(expected.className === plan.className && expected.level === plan.level &&
      expected.treeVersion === plan.profile.treeVersion && expected.targetVersion === plan.profile.targetVersion &&
      expected.autoLevel === false, 'BUILD_LAB_EXPORT_IDENTITY');
    const row = captured[i];
    const hasControl = candidate.groups.length === 2;
    insist(row.id === candidate.id && row.measurements.length === 3 &&
      row.exact.length === (hasControl ? 7 : 6), 'BUILD_LAB_MEASUREMENTS');
    const measurements = row.measurements.map(({ context, stats, lightningInfused }, index) => {
      const scenario = ['pack', 'coldBoss', 'preparedBoss'][index];
      const observedSkill = candidate.groups[candidate.scenarioGroups[scenario] - 1].name;
      insist(value(context.version) === plan.profile.engineVersion &&
        value(context.skill) === observedSkill && value(context.effectiveShock) === (index === 2) &&
        (index !== 2 || value(stats.CurrentShock) === 30) &&
        lightningInfused === (candidate.id === 'orb-infusion' && index === 2), 'BUILD_LAB_OBSERVATION_CONTEXT');
      return {
        scenario, skill: observedSkill, skillPart: value(context.skillPart),
        averageHit: value(stats.AverageDamage), modeledDps: value(stats.TotalDPS),
        life: value(stats.Life), energyShield: value(stats.EnergyShield),
        maxHits: Object.fromEntries(['Physical', 'Fire', 'Cold', 'Lightning', 'Chaos']
          .map(type => [type.toLowerCase(), value(stats[type + 'MaximumHitTaken'])])),
        manaPerCast: value(stats.ManaCost), manaPerSecond: value(stats.ManaPerSecondCost),
        manaRegen: value(stats.NetManaRegen), lifeRegen: value(stats.NetLifeRegen), spirit: value(stats.SpiritUnreserved),
        shock: index === 2 ? value(stats.CurrentShock) : null, lightningInfused,
      };
    });
    let control = null;
    if (hasControl) {
      insist(value(row.control?.context.skill) === candidate.groups[1].name &&
        value(row.control.context.effectiveShock) === false, 'BUILD_LAB_CONTROL_CONTEXT');
      control = { skill: value(row.control.context.skill), averageHit: value(row.control.stats.AverageDamage),
        manaPerCast: value(row.control.stats.ManaCost) };
    }
    return { id: candidate.id, sha256: digest(bytes), measurements, control };
  });
  const direct = candidates[0];
  const orb = candidates.find(candidate => candidate.id === 'orb-infusion');
  const [basePack, baseCold, basePrepared] = direct.measurements;
  for (const candidate of candidates) {
    for (const [index, baseline] of [basePack, baseCold].entries()) {
      const observed = candidate.measurements[index];
      insist(observed.skillPart === baseline.skillPart && observed.averageHit === baseline.averageHit &&
        observed.life === baseline.life, 'BUILD_LAB_SHARED_ARC_CONTEXT');
    }
  }
  if (orb) insist(orb.measurements[2].skillPart === basePrepared.skillPart &&
    orb.measurements[2].averageHit > basePrepared.averageHit, 'BUILD_LAB_INFUSION_DELTA');
  return {
    profile: plan.profile, captureSha256: digest(files[captureName]), candidates,
    comparison: {
      scope: 'FIXED_NATIVE_SKILL_SNAPSHOTS',
      arcPreparedAverageHitDelta: orb ? orb.measurements[2].averageHit - basePrepared.averageHit : null,
      cycleDps: null, shockUptime: null, sustain: null, ranking: 'NOT_PERFORMED',
    },
    progression: plan.progression,
  };
}

function readEvidence(path) {
  const stat = lstatSync(path);
  insist(stat.isFile() && !stat.isSymbolicLink() && stat.nlink === 1 &&
    stat.size > 0 && stat.size <= 1024 * 1024, 'BUILD_LAB_CI_TRANSFER');
  const bytes = readFileSync(path);
  insist(bytes.length === stat.size, 'BUILD_LAB_CI_TRANSFER');
  return bytes;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const [action, dir, ...rest] = process.argv.slice(2);
  if (action === 'plan' && !dir) process.stdout.write(planBytes());
  else if (action === 'audit-plan' && !dir) process.stdout.write(JSON.stringify(fixedCampaignPlan(CURRENT_SOURCE_PROFILE.id)));
  else if (['check', 'audit-check'].includes(action) && dir && rest.length === 0) {
    const files = Object.fromEntries(transferFiles.map(name => [name, readEvidence(join(dir, name))]));
    const evidence = verifyPilotCapture(files, action === 'audit-check' ? CURRENT_SOURCE_PROFILE.id : undefined);
    process.stdout.write(JSON.stringify({ evidence: 'POE2_BUILD_LAB_FIXED_CAPTURE_V1', ...evidence }) + '\n');
  } else throw Error('BUILD_LAB_CI_ARGUMENTS');
}
