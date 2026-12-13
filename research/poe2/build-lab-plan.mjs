// SPDX-License-Identifier: GPL-3.0-only
import {PRIMARY} from './primary-profile.mjs';
import { POE2_PROFILE } from './engine-profile.mjs';

export const PROFILE = Object.freeze({
  id: 'poe2-pob2-0231-tree-05',
  game: POE2_PROFILE.game,
  gamePatch: null,
  requestedPatch: '0.5.5f',
  patchCompatibility: 'UNVERIFIED',
  engineVersion: POE2_PROFILE.engineVersion,
  engineSha: '7d6f530cbdab20389ff8bc6ba97a37ac27f74e41',
  targetVersion: POE2_PROFILE.targetVersion,
  treeVersion: '0_5',
  gemsSha256: '1ccea00a77c66dded39ee6c5d477d705c0e2602348d752982d075ac56136ffe1',
  treeSha256: '20a3a60289ad8275860bfef2b9943f0144f7beaea3d38af603e7a473bda2e055',
  scope: 'ENROLLED_RESEARCH',
});
export const CURRENT_SOURCE_PROFILE = Object.freeze({
  ...PROFILE,
  id: 'poe2-pob2-0240-tree-05',
  engineVersion: '0.24.0',
  engineSha: '473b801a0c64ab8d735f92077334e49134c4c8c5',
  gemsSha256: '9c748de5622b2e52d90f15b13277d7d5440a69b673dd57042ead49c23072765a',
  treeSha256: '52cc4b3e7900b157c16c4c5ac9d8ffd4d78898a18f8ecce973c84beaab4e7f52',
  scope: 'SOURCE_AUDIT',
});
const primaryPlan=Object.freeze({...PRIMARY,engineSha:PRIMARY.pins.pob});
const primaryCounts={active:411,flasksCharms:31,itemGranted:110,itemMods:2672,jewels:8,lineage:87,passives:5422,persistentMeta:175,socketables:318,support:571,weaponSets:24};
const profiles = new Map([PROFILE, CURRENT_SOURCE_PROFILE, primaryPlan].map(profile => [profile.id, profile]));
const enrolledCounts = {
  active: 272, persistentMeta: 127, support: 492, lineage: 75, itemGranted: 107,
  itemMods: 2550, passives: 4912, jewels: 8, weaponSets: 24, socketables: 287, flasksCharms: 31,
};
const currentCounts = { ...enrolledCounts, passives: 4914, socketables: 305 };
const inventoryUnits = {
  active: 'active gem rows', persistentMeta: 'persistent or meta gem rows', support: 'ordinary support gem rows',
  lineage: 'Lineage support gem rows', itemGranted: 'skill effects marked fromItem',
  itemMods: 'ordinary item mod definitions', passives: 'tree node definitions',
  jewels: 'visible jewel bases', weaponSets: 'editor weapon-set capacity',
  socketables: 'rune and core mod definitions', flasksCharms: 'visible flask and charm bases',
};

const families = {
  active: ['src/Data/Gems.lua', 'src/Data/Skills'],
  persistentMeta: ['src/Data/Gems.lua', 'src/Data/Skills'],
  support: ['src/Data/Gems.lua', 'src/Data/Skills'],
  lineage: ['src/Data/Gems.lua', 'src/Data/Skills'],
  itemGranted: ['src/Data/Bases', 'src/Data/Uniques', 'src/Data/Skills'],
  itemMods: ['src/Data/Bases', 'src/Data/ModItem.lua', 'src/Data/Uniques'],
  passives: ['src/TreeData/0_5/tree.lua'],
  jewels: ['src/Data/Bases', 'src/Data/Uniques', 'src/TreeData/0_5/tree.lua'],
  weaponSets: ['src/Classes/PassiveSpec.lua', 'src/Classes/ItemsTab.lua', 'src/Modules/CalcSetup.lua'],
  socketables: ['src/Data/ModRunes.lua', 'src/Classes/Item.lua'],
  flasksCharms: ['src/Data/Bases', 'src/Data/ModItem.lua', 'src/Data/Uniques'],
  environment: ['src/Modules/ConfigOptions.lua'],
};

const active = 'src/Data/Skills/act_int.lua';
const intSupport = 'src/Data/Skills/sup_int.lua';
const catalog = [
  { id: 'ArcPlayer', name: 'Arc', family: 'active', path: active, tier: 5,
    effects: [{ effect: 'shock', relation: 'applies', prerequisite: 'A lightning hit able to inflict Shock on this target' },
      { effect: 'lightning-infusion', relation: 'consumes', prerequisite: 'An available Lightning Infusion' }] },
  { id: 'OrbOfStormsPlayer', name: 'Orb of Storms', family: 'active', path: active, tier: 3,
    effects: [{ effect: 'shock', relation: 'applies', prerequisite: 'Orb remains in range and its lightning hit can inflict Shock' },
      { effect: 'lightning-infusion', relation: 'grants', prerequisite: 'Orb expires and the player collects its remnant' }] },
  { id: 'LightningConduitPlayer', name: 'Lightning Conduit', family: 'active', path: active, tier: 13,
    effects: [{ effect: 'shock', relation: 'uses', prerequisite: 'Target is Shocked while Lightning Conduit is available' }] },
  { id: 'LightningWarpPlayer', name: 'Lightning Warp', family: 'active', path: active, tier: null,
    effects: [{ effect: 'shock', relation: 'applies', prerequisite: 'Successfully cull a target to create Shocked Ground near another enemy; the projectile route alone does not establish ground' }] },
  { id: 'SupportRapidCastingPlayer', name: 'Rapid Casting I', family: 'support', path: intSupport, tier: 1,
    effects: [{ effect: 'cast-speed', relation: 'amplifies', prerequisite: 'A compatible spell with a cast time' }] },
  { id: 'SupportShockConductionPlayer', name: 'Shock Conduction', family: 'support', path: intSupport, tier: null,
    effects: [{ effect: 'shock', relation: 'triggers', prerequisite: 'Shock one enemy with the supported hit and have another enemy nearby' }] },
  { id: 'SupportOverchargePlayer', name: 'Overcharge', family: 'support', path: 'src/Data/Skills/sup_dex.lua', tier: 4,
    effects: [{ effect: 'shock', relation: 'amplifies', prerequisite: 'Supported hit already able to inflict Shock; reflects the Shock back to the player' }] },
  { id: 'SupportElementalFocusPlayer', name: 'Elemental Focus', family: 'support', path: intSupport, tier: 3,
    effects: [{ effect: 'shock', relation: 'blocks', prerequisite: 'Supported hit cannot inflict elemental ailments' }] },
];

const aliases = new Map([
  ['shock', 'shock'], ['шок', 'shock'], ['шок по боссу', 'shock'],
  ['шок на боссе', 'shock'], ['boss shock', 'shock'],
  ['lightning infusion', 'lightning-infusion'], ['lightning-infusion', 'lightning-infusion'],
  ['cast speed', 'cast-speed'], ['cast-speed', 'cast-speed'], ['скорость сотворения чар', 'cast-speed'],
]);
const relationships = new Set(catalog.flatMap(entry => entry.effects.map(effect => effect.relation)));

function requireProfile(profileId) {
  const profile = profiles.get(profileId);
  if (!profile) throw Error('BUILD_LAB_PROFILE_UNSUPPORTED');
  return profile;
}

const inventoryFor = profile => profile === PROFILE ? enrolledCounts : profile===primaryPlan?primaryCounts:currentCounts;

export function lookupMechanics({ profileId, query, relation, limit = 12 } = {}) {
  const profile = requireProfile(profileId);
  if (typeof query !== 'string' || query.length < 1 || query.length > 100 ||
      !Number.isInteger(limit) || limit < 1 || limit > 12 ||
      (relation !== undefined && !relationships.has(relation))) throw Error('BUILD_LAB_LOOKUP_INVALID');
  const effect = aliases.get(query.trim().toLowerCase().replace(/\s+/gu, ' '));
  const entries = catalog.flatMap(entry => entry.effects
    .filter(row => row.effect === effect && (relation === undefined || row.relation === relation))
    .map(row => ({
      id: entry.id, name: entry.name, family: entry.family, tier: entry.tier, ...row,
      provenance: { sha: profile.engineSha, path: entry.path, key: entry.id },
      evidence: { source: 'REVIEWED', interaction: 'NOT_MEASURED', inGame: 'NOT_OBSERVED' },
    })));
  return {
    profile,
    effect: effect ?? null,
    status: effect ? 'PARTIAL_CATALOG' : 'QUERY_NOT_INDEXED',
    entries: entries.slice(0, limit),
    truncated: entries.length > limit,
    coverage: Object.entries(families).map(([family, sources]) => {
      const indexed = catalog.filter(entry => entry.family === family).length;
      const upstreamCount = inventoryFor(profile)[family] ?? null;
      return { family, sources: sources.map(p=>p.replace('0_5',profile.treeVersion)), indexed, upstreamCount, countedUnit: inventoryUnits[family] ?? null,
        status: indexed ? 'CURATED_SUBSET' : 'NOT_INDEXED' };
    }),
  };
}

export const BRIEF_ID = 'witch-campaign-boss-shock';
const equipment = ['lapis-int', 'sapphire-int', 'topaz-int'];
const buildIds = ['direct-arc', 'orb-infusion', 'conduit-payoff'];
const jewellery = {
  'lapis-int': { slot: 'Amulet', base: 'Lapis Amulet', implicit: '+15 to Intelligence' },
  'sapphire-int': { slot: 'Ring 1', base: 'Sapphire Ring', implicit: '+20% to Cold Resistance' },
  'topaz-int': { slot: 'Ring 2', base: 'Topaz Ring', implicit: '+20% to Lightning Resistance' },
};
const skillRequirements = {
  ArcPlayer: { tier: 5, uncutSkillGemLevel: 5, characterLevel: 14, intelligence: 28 },
  OrbOfStormsPlayer: { tier: 3, uncutSkillGemLevel: 5, characterLevel: 14, intelligence: 28 },
  LightningConduitPlayer: { tier: 13, uncutSkillGemLevel: 13, characterLevel: 52, intelligence: 92 },
};

export function planCampaignShock({ profileId, briefId, available } = {}) {
  const profile = requireProfile(profileId);
  if (briefId !== BRIEF_ID) throw Error('BUILD_LAB_BRIEF_UNSUPPORTED');
  if (!Array.isArray(available) || available.length > 12 ||
      available.some(id => !catalog.some(entry => entry.id === id) && !equipment.includes(id)) ||
      new Set(available).size !== available.length) throw Error('BUILD_LAB_AVAILABILITY_INVALID');
  const shock = lookupMechanics({ profileId, query: 'shock' });
  const dependencies = [
    ['ArcPlayer'],
    ['OrbOfStormsPlayer', 'ArcPlayer'],
    ['ArcPlayer', 'LightningConduitPlayer'],
  ];
  const scenarioGroups = [
    { pack: 1, coldBoss: 1, preparedBoss: 1 },
    { pack: 1, coldBoss: 1, preparedBoss: 1 },
    { pack: 1, coldBoss: 1, preparedBoss: 2 },
  ];
  const preparation = [
    'Cast Arc until a hit inflicts Shock.',
    'Place Orb of Storms within range, continue using Arc, and collect the remnant on expiry. Infusion gain and timing are unmeasured.',
    'Apply Shock with Arc, then cast Lightning Conduit during the Shock window.',
  ];
  const candidates = buildIds.map((id, index) => {
    const mechanics = dependencies[index].map(key => shock.entries.find(entry => entry.id === key));
    if (mechanics.some(entry => !entry) || mechanics[0].relation !== 'applies') throw Error('BUILD_LAB_DEPENDENCY_MISSING');
    const groups = dependencies[index].includes('OrbOfStormsPlayer') ?
      ['ArcPlayer', 'OrbOfStormsPlayer'] : dependencies[index];
    const required = [...groups, 'SupportRapidCastingPlayer', ...equipment];
    const missing = required.filter(key => !available.includes(key));
    return {
      id, mechanics, required, missing, preparation: preparation[index],
      fallback: 'Cast Arc without Shock assumed. Reposition while waiting for mana or the setup skill.',
      groups: groups.map((key, i) => {
        const gem = catalog.find(entry => entry.id === key);
        return { id: key, name: gem.name, level: skillRequirements[key].uncutSkillGemLevel,
          supports: i === 0 ? [{ id: 'SupportRapidCastingPlayer', name: 'Rapid Casting I' }] : [] };
      }),
      scenarioGroups: scenarioGroups[index],
    };
  });
  const components = Object.fromEntries([
    ...candidates.flatMap(({ groups }) => groups.flatMap(({ id, name, level, supports }) => [
      [id, { name, level, quality: 0, type: 'skill', requirements: { ...skillRequirements[id] } }],
      ...supports.map(support => [support.id, { name: support.name, level: 1, quality: 0, type: 'support',
        requirements: { tier: 1, intelligencePerSupport: 5, supportedSkillType: 'Spell' } }]),
    ])),
    ...equipment.map(id => [id, { ...jewellery[id], rarity: 'Magic', itemLevel: 44, explicit: '+24 to Intelligence' }]),
  ]);
  return { profile, briefId, className: 'Witch', level: 52, equipment: [...equipment], inventory: { ...inventoryFor(profile) },
    components,
    checkpoint: { purpose: 'MECHANICAL_TEST', passiveNodeIds: [4739], passivePointsSpent: 1, passiveName: 'Spell Damage',
      ascendancy: null, activeWeaponSet: 1, availability: 'CALLER_DECLARED' },
    campaign: { resistancePenalty: -30, questRewards: false },
    candidates, progression: {
      minimum: [...candidates[0].required],
      next: 'Add Orb of Storms at gem level 5. Use a level 5 Uncut Skill Gem to engrave or upgrade it, then compare the setup on a stationary boss.',
      later: 'Try Lightning Conduit at gem level 13 once you meet its Intelligence requirement and can reliably apply Shock. A level 13 Uncut Skill Gem makes this gem.',
      gear: 'Check Intelligence before committing a support or upgrading the active gem. The level-52 checkpoint assumes three declared jewellery pieces and no quest rewards.',
    } };
}

export function fixedCampaignPlan(profileId = PROFILE.id) {
  return planCampaignShock({
    profileId, briefId: BRIEF_ID,
    available: ['ArcPlayer', 'OrbOfStormsPlayer', 'LightningConduitPlayer',
      'SupportRapidCastingPlayer', ...equipment],
  });
}
