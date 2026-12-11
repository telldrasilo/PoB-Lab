// SPDX-License-Identifier: GPL-3.0-only

const resources = ['life', 'mana', 'energyShield'];
const eventTypes = ['use', 'hit', 'miss', 'noTarget', 'startChannel', 'stopChannel', 'wait', 'swap'];
const actionEvents = ['use', 'startChannel'];
const resolutionEvents = ['hit', 'miss', 'noTarget'];
const EPS = 1e-9;
const atSameTime = (a, b) => Math.abs(a - b) <= EPS;
const amounts = (fn) => Object.fromEntries(resources.map(key => [key, fn(key)]));
const finite = value => Number.isFinite(value) && Math.abs(value) <= 1e6;
const time = value => Number.isSafeInteger(value) && value >= 0 && value <= 60_000;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const keysAllowed = (value, keys) => object(value) && Object.keys(value).every(key => keys.includes(key));
const validAmounts = (value, minimum = 0) => keysAllowed(value, resources) &&
  resources.every(key => finite(value[key]) && value[key] >= minimum);
const validSet = value => value === 1 || value === 2;

function validate(plan, rules) {
  if (!keysAllowed(plan, ['current', 'weaponSet', 'steps', 'horizonMs']) || !time(plan.horizonMs) ||
      !validSet(plan.weaponSet) || !validAmounts(plan.current) || !Array.isArray(plan.steps) ||
      plan.steps.length > 16 || !validAmounts(rules?.caps) || !validAmounts(rules.flows, -1e6) ||
      resources.some(key => plan.current[key] > rules.caps[key]) || !object(rules.actions) ||
      Object.keys(rules.actions).length > 8) throw Error('POE2_ACTION_SEQUENCE_INPUT');

  let previous = -1;
  for (const step of plan.steps) {
    if (!keysAllowed(step, ['atMs', 'event', 'action', 'weaponSet']) || !time(step.atMs) ||
        step.atMs <= previous || step.atMs > plan.horizonMs || !eventTypes.includes(step.event) ||
        (actionEvents.includes(step.event) ? (typeof step.action !== 'string' || !Object.hasOwn(rules.actions, step.action)) : step.action !== undefined) ||
        (step.event === 'swap' ? !validSet(step.weaponSet) : step.weaponSet !== undefined)) {
      throw Error('POE2_ACTION_SEQUENCE_STEP');
    }
    previous = step.atMs;
  }

  const actions = Object.values(rules.actions).flatMap(action => action?.byLeeching ?? [action]);
  for (const rule of actions) {
    if (!validSet(rule?.weaponSet) || !validAmounts(rule.cost) ||
        (rule.cooldownMs !== undefined && !time(rule.cooldownMs)) ||
        (rule.drain !== undefined && !validAmounts(rule.drain)) ||
        (rule.channelLimitMs !== undefined && (!time(rule.channelLimitMs) || !rule.channelLimitMs || !rule.drain)) ||
        (rule.hitGain !== undefined && !validAmounts(rule.hitGain)) ||
        (rule.leech && (!finite(rule.leech.rate) || rule.leech.rate <= 0 ||
          !finite(rule.leech.durationMs) || rule.leech.durationMs <= 0 ||
          !['stop', 'persist', 'unknown'].includes(rule.leech.atFullLife)))) {
      throw Error('POE2_ACTION_SEQUENCE_RULE');
    }
  }
}

// The second argument is a trusted, internal rule set. Callers supply events
// and starting pools, never operators or formulas. One unresolved action and
// one leech instance are supported. Times in the plan are integer milliseconds.
// At a scheduled expiry, integrate to expiry, remove the effect, then handle
// the planned event. Coincident competing input events are refused.
export function evaluateActionSequence(plan, rules) {
  validate(plan, rules);
  let now = 0;
  let pools = {...plan.current};
  let weaponSet = plan.weaponSet;
  let pending;
  let channel;
  let leech;
  let firstBlocker;
  const readyAt = new Map();
  const trace = [];
  const entry = (event, details = {}) => {
    if (trace.length === 256) throw Error('POE2_ACTION_SEQUENCE_EVENT_BUDGET');
    trace.push({atMs: now, event, ...details, pools: {...pools}, weaponSet,
      leeching: Boolean(leech), channel: channel?.action ?? null});
  };
  const stop = (status, reason, details = {}) => {
    firstBlocker = {atMs: now, status, reason, ...details};
    entry('stop', firstBlocker);
  };
  function fullLife() {
    if (leech.atFullLife === 'unknown') {
      stop('UNKNOWN', 'LIFE_LEECH_AT_FULL_LIFE', {source: leech.source});
      return;
    }
    if (leech.atFullLife === 'stop') {
      const {source} = leech;
      leech = undefined;
      entry('leechEndedAtFullLife', {source});
    }
  }
  function advance(target) {
    while (now < target && !firstBlocker) {
      const elapsed = (target - now) / 1000;
      const gross = amounts(key => rules.flows[key] + (key === 'life' ? leech?.rate ?? 0 : 0) -
        (channel?.rule.drain[key] ?? 0));
      const zeros = amounts(key => gross[key] < 0 ? pools[key] / -gross[key] : Infinity);
      const expiry = leech ? (leech.expiresAt - now) / 1000 : Infinity;
      const cap = leech && leech.atFullLife !== 'persist' && gross.life > 0
        ? (rules.caps.life - pools.life) / gross.life : Infinity;
      const zero = Math.min(...Object.values(zeros));
      const limit = channel?.limitAt === undefined ? Infinity : (channel.limitAt - now) / 1000;
      const dt = Math.min(elapsed, expiry, cap, zero, limit);
      pools = amounts(key => Math.min(rules.caps[key], Math.max(0, pools[key] + dt * gross[key])));
      now = atSameTime(dt, elapsed) ? target : now + dt * 1000;
      if (atSameTime(dt, expiry)) {
        const {source} = leech;
        leech = undefined;
        entry('leechExpired', {source});
      }
      if (atSameTime(dt, limit)) {
        stop('UNKNOWN', 'CHANNEL_MAINTENANCE_ORDER', {action: channel.action,
          staticObservation: channel.rule.staticObservation});
      } else if (atSameTime(dt, zero)) {
        const exhausted = resources.filter(key => atSameTime(zeros[key], dt));
        stop('BLOCKED', 'RESOURCE_EXHAUSTED', {resources: exhausted});
      } else if (leech && atSameTime(dt, cap)) {
        fullLife();
      }
    }
  }
  function resolve(event) {
    if (!pending) {
      stop('BLOCKED', 'NO_PENDING_ACTION', {event});
      return;
    }
    const {action, rule} = pending;
    pending = undefined;
    if (event === 'hit') {
      if (rule.unverifiedHit) {
        stop('UNKNOWN', rule.unverifiedHit, {action});
        return;
      }
      if (leech && rule.leech) {
        stop('UNKNOWN', 'CONCURRENT_LEECH_INSTANCES', {action});
        return;
      }
      if (rule.hitGain) pools = amounts(key => Math.min(rules.caps[key], pools[key] + rule.hitGain[key]));
      if (rule.leech) leech = {...rule.leech, source: action, expiresAt: now + rule.leech.durationMs};
    }
    entry(event, {action});
    if (leech && leech.atFullLife !== 'persist' && pools.life === rules.caps.life) fullLife();
  }
  function start(step) {
    const {action, event} = step;
    const definition = rules.actions[action];
    const rule = definition.byLeeching?.[Number(Boolean(leech))] ?? definition;
    const use = event === 'use';
    const requirements = {action};
    if (pending || channel) return stop('BLOCKED', 'ACTION_IN_PROGRESS', requirements);
    if (weaponSet !== rule.weaponSet) return stop('BLOCKED', 'WEAPON_SET', requirements);
    if ((readyAt.get(action) ?? 0) > now) return stop('BLOCKED', 'COOLDOWN', requirements);
    if (rule.unknownMode) return stop('UNKNOWN', rule.unknownMode, requirements);
    if (event === 'startChannel' && rule.singleUse) return stop('BLOCKED', 'BASE_OIL_SINGLE_USE', requirements);
    if (use && (rule.drain || rule.channelOnly)) return stop('BLOCKED', 'CHANNEL_START_REQUIRED', requirements);
    const deficits = resources.filter(key => pools[key] < rule.cost[key]);
    if (deficits.length) return stop('BLOCKED', 'UPFRONT_COST', {action, resources: deficits, cost: rule.cost, staticObservation: rule.staticObservation});
    if (rule.leeching !== undefined && Boolean(leech) !== rule.leeching) {
      return stop('UNKNOWN', 'EFFECTIVE_LEECHING_MISMATCH', {action, nativeLeeching: rule.leeching});
    }
    if (!use && !rule.drain) return stop('UNKNOWN', 'CHANNEL_PAYMENT_TIMING', {
      action, cost: rule.cost, staticObservation: rule.staticObservation,
    });
    pools = amounts(key => pools[key] - rule.cost[key]);
    readyAt.set(action, now + (rule.cooldownMs ?? 0));
    if (use && rule.requiresResolution) pending = {action, rule};
    if (!use) channel = {action, rule, limitAt: rule.channelLimitMs === undefined ? undefined : now + rule.channelLimitMs};
    entry(event, {action, cost: rule.cost, source: rule.source,
      ...(rule.staticObservation ? {staticObservation: rule.staticObservation} : {})});
  }

  entry('initial');
  for (const step of plan.steps) {
    advance(step.atMs);
    if (firstBlocker) break;
    if (actionEvents.includes(step.event)) start(step);
    else if (resolutionEvents.includes(step.event)) resolve(step.event);
    else if (step.event === 'stopChannel' && channel) {
      const {action} = channel;
      channel = undefined;
      entry(step.event, {action});
    } else if (step.event === 'stopChannel') stop('BLOCKED', 'NO_ACTIVE_CHANNEL');
    else if (step.event === 'swap' && step.weaponSet !== weaponSet) {
      stop('UNKNOWN', leech ? 'LEECH_ACROSS_WEAPON_SWAP' : 'WEAPON_SWAP_TIMING', {to: step.weaponSet});
    } else entry(step.event);
    if (firstBlocker) break;
  }
  if (!firstBlocker) {
    advance(plan.horizonMs);
    if (!firstBlocker && pending) stop('UNKNOWN', 'ACTION_OUTCOME_PENDING', {action: pending.action});
    if (!firstBlocker) entry('horizon');
  }
  return {status: firstBlocker?.status ?? 'COMPLETE_IN_MODEL', firstBlocker: firstBlocker ?? null,
    trace, cycleDps: null};
}
