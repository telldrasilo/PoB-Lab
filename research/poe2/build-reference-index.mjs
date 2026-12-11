// SPDX-License-Identifier: GPL-3.0-only
// Offline maintenance command. The gateway reads the checked-in projection and never runs Git.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const buildPin = 'a2f062beac745e2e944b2c2e0811a8de13de6bd8';
const craftPin = '8688af4f320e4e63f36cc0d5a9b2a86cd9de439a';
const buildsRoot = 'research/build-encyclopedia/';
const craftRoot = 'research/poe2-crafting/';
const blob = (pin, path) => execFileSync('git', ['cat-file', 'blob', pin + ':' + path], { maxBuffer: 8 << 20 });
const read = (pin, root, path) => JSON.parse(blob(pin, root + path));
function checkPath(pin, root, path) {
  execFileSync('git', ['cat-file', '-e', pin + ':' + root + path.split('#')[0]]);
  return path;
}
const buildsIndex = read(buildPin, buildsRoot, 'index.json');
const builds = buildsIndex.builds.map(row => {
  const catalog = read(buildPin, buildsRoot, row.catalog);
  return {
    id: row.id, character: row.character, league: row.league, mode: row.mode, baseClass: row.baseClass,
    ascendancy: row.ascendancyAtLastCapture ?? row.ascendancyAtCatalogSnapshot,
    skill: row.mainSkillAtLastCapture ?? row.mainSkillAtCatalogSnapshot,
    patch: catalog.patchFamily ?? null, url: row.sourceUrl,
    path: checkPath(buildPin, buildsRoot, row.card ?? row.pob),
  };
});
const craftIndex = read(craftPin, craftRoot, 'index.json');
const craft = [];
for (const section of craftIndex.sections) {
  const bytes = blob(craftPin, craftRoot + section.file);
  if (createHash('sha256').update(bytes).digest('hex') !== section.sha256) throw Error(section.id);
  const { cards } = JSON.parse(bytes);
  const chapter = blob(craftPin, craftRoot + section.chapter).toString('utf8');
  for (const card of cards) {
    const link = craftIndex.cards.find(entry => entry.id === card.id)?.location;
    if (link !== section.chapter + '#' + card.id.replaceAll('.', '') || !chapter.split(/\r?\n/u).includes('## ' + card.id)) throw Error(card.id);
    craft.push({
      id: card.id, name: card.title_en, title: card.title_ru, aliases: card.aliases,
      applicability: card.applicability, versionNote: card.version_note, path: link,
    });
  }
}
if (builds.length !== buildsIndex.counts.lineages || craft.length !== craftIndex.counts.cards) throw Error('index counts');
// One record per line makes refreshed projections reviewable without repeating the archives.
const rows = values => '[\n' + values.map(row => '  ' + JSON.stringify(row)).join(',\n') + '\n]';
const output = '{\n"buildRevision":' + JSON.stringify(buildPin) + ',\n"craftRevision":' + JSON.stringify(craftPin)
  + ',\n"knowledgeVersion":' + JSON.stringify(craftIndex.knowledge_version) + ',\n"builds":' + rows(builds)
  + ',\n"craft":' + rows(craft) + '\n}\n';
writeFileSync(new URL('./reference-index.json', import.meta.url), output);
