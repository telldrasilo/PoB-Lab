// SPDX-License-Identifier: GPL-3.0-only
import {evaluateActionSequence} from './action-sequence.mjs';

const sourceSha256 = 'fd8f72f419488022626190c87d38062b8455d37ebe798555a7c525ee4ecb61ed';
const upstream = '473b801a0c64ab8d735f92077334e49134c4c8c5';
const profile = 'poe2-pob2-0240-tree-05';
const corpus = 'bc41b402e73e96628c1d13c7618cb6733fe16f0e';
const historical = 'analyses/evidence/atlas-rend-leech-native.json';
const metricNames = ['LifeUnreserved', 'ManaUnreserved', 'EnergyShield',
  'LifeRegenRecovery', 'ManaRegenRecovery', 'EnergyShieldRegenRecovery',
  'LifeCost', 'ManaCost', 'ESCost', 'LifePerSecondCost', 'ManaPerSecondCost', 'ESPerSecondCost',
  'LifeLeechRate', 'LifeLeechPerHit', 'LifeLeechDuration', 'ManaLeechRate', 'EnergyShieldLeechRate',
  'LifeOnHitRate', 'ManaOnHitRate', 'Speed'];
const readbackError = () => { throw Error('POE2_ATLAS_READBACK'); };
const close = (a, b) => Number.isFinite(a) && Number.isFinite(b) &&
  Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));

function observation(report, value, {skillId, sourceGroup, nativeGroup, leeching}) {
  if (report?.profile?.id !== profile || report.profile.engineSha !== upstream ||
      report.sourceSha256 !== sourceSha256 || value?.selection?.skillId !== skillId ||
      value.selection.sourceGroup !== sourceGroup || value.selection.nativeGroup !== nativeGroup ||
      value.selection.statSet !== 1 || value.selection.weaponSet !== 2 ||
      value.context?.computedLeeching !== leeching) readbackError();
  const metrics = Object.fromEntries(metricNames.map(key => {
    const measurement = value.metrics?.[key];
    if (measurement?.status !== 'OBSERVED' || !Number.isFinite(measurement.value)) readbackError();
    return [key, measurement.value];
  }));
  return {metrics, selection: {skillId, sourceGroup, nativeGroup, statSet: 1, weaponSet: 2},
    leeching, contextDigest: value.context.configDigest, requirements: value.requirements};
}

// Both reports are full readbacks from the existing Package 1 observation
// service. This adapter only admits the fixed public Atlas control and the
// two selected action contexts. It never imports or exports a variant itself.
export function atlasObservations(rend, oil) {
  const toggle = rend?.operationPlan?.[0];
  if (rend?.results?.length !== 1 || oil?.results?.length !== 2 || rend.operationPlan?.length !== 1 ||
      toggle?.type !== 'toggleSupport' || toggle.group !== 3 || toggle.enabled !== false ||
      toggle.skillId !== 'SupportLifeLeechPlayerThree' || oil.operationPlan?.length !== 0 ||
      oil.results[0]?.scenario?.leeching !== false || oil.results[1]?.scenario?.leeching !== true) readbackError();
  const {baseline, candidate} = rend.results[0];
  const rendContext = {skillId: 'WyvernRendPlayer', sourceGroup: 3, nativeGroup: 2, leeching: false};
  const readOil = (result, leeching) => observation(oil, result.candidate,
    {skillId: 'OilBarragePlayer', sourceGroup: 7, nativeGroup: 6, leeching});
  return {sourceSha256, upstream, profile, rendOn: observation(rend, baseline, rendContext),
    rendOff: observation(rend, candidate, rendContext), oilOff: readOil(oil.results[0], false),
    oilOn: readOil(oil.results[1], true)};
}

const pool = (life, mana, energyShield) => ({life, mana, energyShield});
const cost = m => pool(m.LifeCost, m.ManaCost, m.ESCost);
const persistentMetrics = ['LifeUnreserved', 'ManaUnreserved', 'EnergyShield',
  'LifeRegenRecovery', 'ManaRegenRecovery', 'EnergyShieldRegenRecovery'];

// Single-hit inputs were separately measured on the exact fixture, upstream,
// and selected Normal Strikes stat set in the historical native record. Use its
// per-instance rate and zero instant leech only in the explicitly assumed
// mean-hit branch, after checking the current readback's overlapping metrics.
function rendRule(row, leechSupport, meanHit) {
  const m = row.metrics;
  const source = 'WyvernRendPlayer / Normal Strikes';
  if (!(close(m.LifeOnHitRate, 8 * m.Speed) && close(m.ManaOnHitRate, m.Speed)) ||
      m.ManaLeechRate !== 0 || m.EnergyShieldLeechRate !== 0 ||
      (leechSupport
        ? !(close(m.LifeLeechPerHit, 68.167396244261) && close(m.LifeLeechDuration * 28.24, m.LifeLeechPerHit))
        : [m.LifeLeechPerHit, m.LifeLeechRate, m.LifeLeechDuration].some(value => value !== 0))) readbackError();
  return {weaponSet: 2, cost: cost(m), requiresResolution: true, source,
    hitGain: pool(8, 1, 0),
    ...(leechSupport && !meanHit ? {unverifiedHit: 'SINGLE_HIT_LEECH_AMOUNT'} : {}),
    ...(leechSupport && meanHit ? {leech: {
      rate: 28.24, durationMs: m.LifeLeechDuration * 1000, atFullLife: 'unknown',
    }} : {}),
  };
}

export function evaluateAtlasSequence(plan, observations, {leechSupport = true, meanHit = false} = {}) {
  for (const action of ['rend', 'oil']) {
    if (plan?.steps?.filter(step => step?.action === action).length > 1) {
      throw Error('POE2_ATLAS_SINGLE_USE');
    }
  }
  const {rendOn, rendOff, oilOn, oilOff} = observations;
  if (observations.sourceSha256 !== sourceSha256 || observations.profile !== profile ||
      observations.upstream !== upstream || ![true, false].includes(leechSupport) ||
      ![true, false].includes(meanHit) || rendOn.contextDigest !== rendOff.contextDigest ||
      [rendOff, oilOn, oilOff].some(row => persistentMetrics.some(key =>
        !close(row.metrics[key], rendOn.metrics[key])))) readbackError();
  const rend = leechSupport ? rendOn : rendOff;
  const m = rend.metrics;
  const oilRule = ({metrics, leeching}) => ({weaponSet: 2, cost: cost(metrics), leeching, channelOnly: true,
    staticObservation: {speed: metrics.Speed, manaPerSecondCost: metrics.ManaPerSecondCost,
      source: 'OilBarragePlayer / Base'}});
  const rules = {
    caps: pool(m.LifeUnreserved, m.ManaUnreserved, m.EnergyShield),
    flows: pool(m.LifeRegenRecovery, m.ManaRegenRecovery, m.EnergyShieldRegenRecovery),
    actions: {rend: rendRule(rend, leechSupport, meanHit),
      oil: {byLeeching: [oilRule(oilOff), oilRule(oilOn)]}},
  };
  const report = evaluateActionSequence(plan, rules);
  return {...report, plan, leechSupport, sourceSha256, upstream, profile, corpus,
    ruleEvidence: historical, requirements: rend.requirements,
    model: meanHit ? 'CONDITIONAL_MEAN_HIT' : 'DIAGNOSTIC',
    assumptions: [
      'Initial pools and hit timing are supplied explicitly.',
      'PoB recovery is modeled as a constant flow within this short window.',
      'Inherited PoB conditions include Rage, Power Charges and Ignited enemy. Neutral-start readback is unavailable.',
      ...(meanHit ? ['One representative non-instant mean leech instance, with no concurrent leech.'] : []),
    ],
  };
}
