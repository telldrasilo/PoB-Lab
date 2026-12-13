// SPDX-License-Identifier: GPL-3.0-only
import { readFileSync } from 'node:fs';
import { MIGRATION_1_0_PROFILE as stable } from './migration-1_0-profile.mjs';
import { lookupTechniques } from './build-techniques.mjs';
import { CURRENT_SOURCE_PROFILE } from './build-lab-plan.mjs';

const lab = 'https://github.com/telldrasilo/PoB-Lab/blob/';
const skillPath = 'src/Data/Skills/act_int.lua';
const upstream = 'https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/';
const normalize = text => text.normalize('NFKC').toLowerCase().replaceAll('ё', 'е')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const skillRules = [
  { id: 'SparkPlayer', name: 'Spark', aliases: ['искра', 'cold infusion', 'насыщение холодом'],
    effect: 'cold-infusion', relation: 'consumes', prerequisite: 'A Cold Infusion is available for the circular projectile pattern.' },
  { id: 'ArcPlayer', name: 'Arc', aliases: ['цепная молния', 'lightning infusion', 'насыщение молнией'],
    effect: 'lightning-infusion', relation: 'consumes', prerequisite: 'A Lightning Infusion is available for the additional damage and chains.' },
  { id: 'OrbOfStormsPlayer', name: 'Orb of Storms', aliases: ['сфера бурь', 'lightning infusion', 'насыщение молнией'],
    effect: 'lightning-infusion', relation: 'grants', prerequisite: 'The orb expires to leave a Lightning Infusion Remnant. Collection is a separate event.' },
  { id: 'LightningConduitPlayer', name: 'Lightning Conduit', aliases: ['проводник молнии', 'шок', 'shock'],
    effect: 'shock', relation: 'uses', prerequisite: 'Shock on a target is required for the conditional payoff.' },
];
let referenceIndex;
function score(query, labels) {
  const fields = labels.filter(Boolean).map(normalize);
  if (fields.includes(query)) return 3;
  if (fields.some(field => (' ' + field + ' ').includes(' ' + query + ' '))) return 2;
  const words = new Set(fields.flatMap(field => field.split(' ')));
  return query.split(' ').every(word => words.has(word)) ? 1 : 0;
}

// The public adapter applies the existing bounded query, relation and limit checks.
export function lookupMigrationReferences({ query, relation, limit = 12 },profile=stable) {
  const key = normalize(query);
  const index = referenceIndex ??= JSON.parse(readFileSync(new URL('./reference-index.json', import.meta.url), 'utf8'));
  const matches = [];
  let moreTechniques = false;
  function add(labels, row) {
    const value = key && score(key, labels);
    if (value) matches.push({ value, row });
  }
  for (const { aliases, ...rule } of skillRules) {
    if (relation && relation !== rule.relation) continue;
    add([rule.id, rule.name, rule.effect, ...aliases], {
      kind: 'skill-rule', ...rule, profileId: profile.id, requestedPatch: profile.requestedPatch,
      evidence: { source: 'PINNED_ENGINE_DEFINITION', measured: false, inGame: 'UNVERIFIED' },
      provenance: { revision: profile.pins.pob, path: skillPath, key: rule.id, url: upstream + profile.pins.pob + '/' + skillPath },
    });
  }
  if (key && !relation) {
    for (const build of index.builds) {
      const { id, character, baseClass, ascendancy, skill, league, mode, patch } = build;
      add([id, character, baseClass, ascendancy, skill, league, mode], {
        kind: 'archived-build', id, character, baseClass, ascendancy, skill, league, mode, patch, profileId: null,
        evidence: { source: 'ARCHIVED_PUBLIC_BUILD', currentProfileCalculation: 'NOT_RUN' },
        provenance: { revision: index.buildRevision, url: lab + index.buildRevision + '/research/build-encyclopedia/' + build.path, originalUrl: build.url },
      });
    }
    for (const card of index.craft) {
      const { id, name, title, applicability, versionNote } = card;
      add([id, name, title, ...card.aliases], {
        kind: 'craft-card', id, name, title, applicability, versionNote, profileId: null,
        evidence: { source: 'CRAFT_ENCYCLOPEDIA', knowledgeVersion: index.knowledgeVersion, target: '1.0.0 transition', currentProfileCalculation: 'NOT_RUN' },
        provenance: { revision: index.craftRevision, url: lab + index.craftRevision + '/research/poe2-crafting/' + card.path },
      });
    }
    const historical = lookupTechniques({ kind: 'techniques', profileId: CURRENT_SOURCE_PROFILE.id, query, limit: 12 });
    for (const row of historical.entries) matches.push({ value: 1, row: { ...row,
      profileId: CURRENT_SOURCE_PROFILE.id, evidence: { ...row.evidence, currentProfileCalculation: 'NOT_RUN' },
    } });
    // A technique query can have more than twelve matches even when other corpora have none.
    moreTechniques = historical.truncated;
  }
  matches.sort((a, b) => b.value - a.value);
  return { profile, effect: null, status: matches.length ? 'PARTIAL_CATALOG' : 'QUERY_NOT_INDEXED',
    entries: matches.slice(0, limit).map(hit => hit.row), truncated: moreTechniques || matches.length > limit,
    coverage: { pinnedSkillRules: skillRules.length, archivedBuildLineages: index.builds.length,
      craftingCards: index.craft.length, game: profile.game, requestedPatch: profile.requestedPatch } };
}
