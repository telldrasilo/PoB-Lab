// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { auditSourceSnapshot, readGitSourceSnapshot } from './update-source-audit.mjs';

const revision = 'a'.repeat(40);
const witch = 'witch-campaign-boss-shock';
const duelist = 'duelist-charged-slash-ready-stance';
const requirements = [
  ['Arc', 'ArcPlayer'], ['Orb of Storms', 'OrbOfStormsPlayer'],
  ['Lightning Conduit', 'LightningConduitPlayer'], ['Rapid Casting I', 'SupportRapidCastingPlayer'],
];
const gemRows = rows => `return {\n${rows.map(([name, id], index) =>
  `["Metadata/Items/Gems/Test${index}"] = { name = "${name}", grantedEffectId = "${id}" },`).join('\n')}\n}`;
function snapshot({ trees = ['0_5', '1_0'], gems = requirements, definitions = requirements.map(([, id]) => id) } = {}) {
  const files = new Map([
    ['manifest.xml', '<Manifest><Version number="0.24.0"/></Manifest>'],
    ['src/GameVersions.lua', `liveTargetVersion = "0_1"\ntreeVersionList = { ${trees.map(tree => `"${tree}"`).join(', ')} }`],
    ['src/Data/Gems.lua', gemRows(gems)],
  ]);
  for (const file of ['act_str', 'act_dex', 'act_int', 'sup_str', 'sup_dex', 'sup_int', 'other']) {
    files.set(`src/Data/Skills/${file}.lua`, file === 'act_int'
      ? definitions.map(id => `skills["${id}"] = { name = "fixture" }`).join('\n') || '-- no declarations'
      : '-- no declarations');
  }
  for (const tree of trees) files.set(`src/TreeData/${tree}/tree.lua`, 'return { nodes = {} }');
  return new Map([...files].map(([path, bytes]) => [path, Buffer.from(bytes)]));
}
const audit = (sources, briefId = witch, treeVersion = '1_0') =>
  auditSourceSnapshot({ revision, treeVersion, briefId, sources });

test('a present 1_0 tree does not supply the new brief skills or qualify the model', () => {
  const report = audit(snapshot(), duelist);
  assert.equal(report.sourceChecks.selectedTreeDeclaredAndPresent, true);
  assert.equal(report.sourceChecks.requiredSkillsRegisteredAndDeclared, false);
  assert.deepEqual(report.requiredSkills.map(row => [row.name, row.expectedEffectId, row.status]), [
    ['Ready Stance', null, 'NOT_FOUND'], ['Charged Slash', null, 'NOT_FOUND'],
  ]);
  assert.equal(report.status, 'NOT_QUALIFIED');
  assert.equal(report.qualification.fullDataCoverage, 'NOT_ESTABLISHED');
});

test('the same 0.24.0 manifest can accompany different data; complete source checks still do not qualify', () => {
  const older = audit(snapshot({ trees: ['0_5'] }));
  const newer = audit(snapshot());
  assert.equal(older.manifestVersion, '0.24.0');
  assert.equal(newer.manifestVersion, '0.24.0');
  assert.equal(older.declaredTargetVersion, newer.declaredTargetVersion);
  assert.equal(older.sourceChecks.selectedTreeDeclaredAndPresent, false);
  assert.equal(newer.sourceChecks.selectedTreeDeclaredAndPresent, true);
  assert.equal(newer.sourceChecks.requiredSkillsRegisteredAndDeclared, true);
  assert.ok(Object.values(newer.sourceChecks).every(Boolean));
  assert.notEqual(older.files.find(row => row.path === 'src/GameVersions.lua').sha256,
    newer.files.find(row => row.path === 'src/GameVersions.lua').sha256);
  assert.equal(newer.status, 'NOT_QUALIFIED');
  assert.equal(newer.qualification.gamePatch, 'UNVERIFIED');
  assert.deepEqual([newer.qualification.native, newer.qualification.independentReimport,
    newer.qualification.gui, newer.qualification.live], ['NOT_RUN', 'NOT_RUN', 'NOT_RUN', 'NOT_RUN']);
});

test('definition IDs in comments, strings, members and longer IDs cannot satisfy an exact requirement', () => {
  const sources = snapshot({ definitions: requirements.slice(1).map(([, id]) => id) });
  sources.set('src/Data/Skills/act_str.lua', Buffer.from(`
    -- skills["ArcPlayer"] = {}
    --[=[ skills["ArcPlayer"] = {} ]=]
    local description = 'skills["ArcPlayer"] = {}'
    local longDescription = [==[ skills["ArcPlayer"] = {} ]==]
    notskills["ArcPlayer"] = {}
    some.skills["ArcPlayer"] = {}
    skills["ArcPlayerExtra"] = {}
  `));
  const report = audit(sources);
  assert.equal(report.requiredSkills[0].status, 'DEFINITION_NOT_FOUND');
  assert.deepEqual(report.requiredSkills[0].sourceRows[0].definitions, []);
  assert.equal(report.sourceChecks.requiredSkillsRegisteredAndDeclared, false);
});

test('exact gem names are read from direct fields, not nested prose or partial names', () => {
  const sources = snapshot({ gems: [], definitions: ['InventedChargedSlash'] });
  sources.set('src/Data/Gems.lua', Buffer.from(`return {
    -- ["comment"] = { name = "Charged Slash", grantedEffectId = "InventedChargedSlash" },
    --[[ ["longComment"] = { name = "Ready Stance", grantedEffectId = "InventedReadyStance" }, ]]
    ["prose"] = { name = "Charged Slash Extra", grantedEffectId = "InventedChargedSlash",
      tooltip = 'name = "Charged Slash"', nested = { name = "Ready Stance" } },
  }`));
  const report = audit(sources, duelist);
  assert.ok(report.requiredSkills.every(row => row.status === 'NOT_FOUND'));
});

test('new brief IDs are resolved only from exact source rows and must have a declaration', () => {
  const sources = snapshot({ gems: [['Charged Slash', 'SourceCharged'], ['Ready Stance', 'SourceReady']],
    definitions: ['SourceCharged'] });
  const report = audit(sources, duelist);
  assert.equal(report.requiredSkills[0].expectedEffectId, null);
  assert.equal(report.requiredSkills[0].sourceRows[0].grantedEffectId, 'SourceReady');
  assert.equal(report.requiredSkills[0].status, 'DEFINITION_NOT_FOUND');
  assert.equal(report.requiredSkills[1].status, 'REGISTERED_AND_DECLARED');
  assert.equal(report.status, 'NOT_QUALIFIED');
});

test('a changed known effect mapping and ambiguous display names produce explicit gaps', () => {
  const changed = audit(snapshot({ gems: [['Arc', 'UnexpectedArc'], ...requirements.slice(1)],
    definitions: ['UnexpectedArc', ...requirements.slice(1).map(([, id]) => id)] }));
  assert.equal(changed.requiredSkills[0].status, 'EFFECT_MISMATCH');
  const ambiguous = audit(snapshot({ gems: [...requirements, ['Arc', 'AnotherArc']] }));
  assert.equal(ambiguous.requiredSkills[0].status, 'AMBIGUOUS');
});

test('missing or nonliteral source is reported without assigning a compatible game version', () => {
  const sources = snapshot();
  sources.delete('src/GameVersions.lua');
  sources.set('src/Data/Gems.lua', Buffer.from('return { ["id"] = { name = "Arc" .. " Extra" } }'));
  const report = audit(sources);
  assert.equal(report.declaredTargetVersion, null);
  assert.equal(report.sourceChecks.metadataReadable, false);
  assert.equal(report.sourceChecks.allSelectedFilesPresent, false);
  assert.ok(report.sourceGaps.includes('MISSING_SOURCE:src/GameVersions.lua'));
  assert.ok(report.sourceGaps.includes('SOURCE_AUDIT_GEM_DECLARATION:src/Data/Gems.lua'));
  assert.equal(report.requiredSkills[0].status, 'SOURCE_UNREADABLE');
  assert.equal(report.status, 'NOT_QUALIFIED');
});

test('nonliteral or member version assignments cannot become literal global metadata', () => {
  const invalidDeclarations = [
    'liveTargetVersion = "0_1" .. "-unexpected"\ntreeVersionList = {"1_0"}',
    'liveTargetVersion = "0_1"\n .. "-unexpected"\ntreeVersionList = {"1_0"}',
    'other.liveTargetVersion = "0_1"\ntreeVersionList = {"1_0"}',
    'local liveTargetVersion = "0_1"\ntreeVersionList = {"1_0"}',
    'liveTargetVersion = "0_1"\nother.treeVersionList = {"1_0"}',
    'liveTargetVersion = "0_1"\ntreeVersionList = {"1_0"} or fallback',
  ];
  for (const declaration of invalidDeclarations) {
    const sources = snapshot();
    sources.set('src/GameVersions.lua', Buffer.from(declaration));
    const report = audit(sources);
    assert.equal(report.declaredTargetVersion, null, declaration);
    assert.equal(report.declaredTreeVersions, null, declaration);
    assert.equal(report.sourceChecks.metadataReadable, false, declaration);
    assert.ok(report.sourceGaps.includes('SOURCE_AUDIT_VERSION_DECLARATION:src/GameVersions.lua'), declaration);
  }
});

function gitFixture(t) {
  const repo = mkdtempSync(join(tmpdir(), 'pob-source-audit-'));
  t.after(() => rmSync(repo, { recursive: true, force: true }));
  const git = args => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-C', repo, ...args],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git(['init', '-q']);
  for (const [path, bytes] of snapshot()) {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), bytes);
  }
  git(['add', '.']);
  git(['-c', 'user.name=Source audit fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'Synthetic sources']);
  return { repo, git, revision: git(['rev-parse', 'HEAD']) };
}

test('the offline reader audits exact committed objects and never reads the working tree as source', t => {
  const fixture = gitFixture(t);
  writeFileSync(join(fixture.repo, 'src/Data/Gems.lua'), 'os.execute("this is not executed")');
  const options = { repo: fixture.repo, revision: fixture.revision, treeVersion: '1_0' };
  const sources = readGitSourceSnapshot(options);
  const report = auditSourceSnapshot({ ...options, briefId: witch, sources });
  assert.equal(report.sourceChecks.requiredSkillsRegisteredAndDeclared, true);
  assert.ok(sources.get('src/Data/Gems.lua').equals(snapshot().get('src/Data/Gems.lua')));
  assert.equal(report.files.find(row => row.path === 'src/Data/Gems.lua').gitBlobSha,
    fixture.git(['rev-parse', `${fixture.revision}:src/Data/Gems.lua`]));
  assert.throws(() => readGitSourceSnapshot({ ...options, revision: 'HEAD' }), /EXACT_REVISION_REQUIRED/);
  const blob = fixture.git(['rev-parse', `${fixture.revision}:src/Data/Gems.lua`]);
  assert.throws(() => readGitSourceSnapshot({ ...options, revision: blob }), /COMMIT_REQUIRED/);
});

test('missing promisor objects fail locally without invoking a fetch', t => {
  const fixture = gitFixture(t);
  const blob = fixture.git(['rev-parse', `${fixture.revision}:src/Data/Gems.lua`]);
  rmSync(join(fixture.repo, '.git/objects', blob.slice(0, 2), blob.slice(2)));
  fixture.git(['config', 'remote.origin.url', join(fixture.repo, 'absent-local-promisor')]);
  fixture.git(['config', 'remote.origin.promisor', 'true']);
  fixture.git(['config', 'extensions.partialClone', 'origin']);
  const trace = join(fixture.repo, 'trace.jsonl');
  const previous = process.env.GIT_TRACE2_EVENT;
  try {
    process.env.GIT_TRACE2_EVENT = trace;
    assert.throws(() => readGitSourceSnapshot({ repo: fixture.repo,
      revision: fixture.revision, treeVersion: '1_0' }), /SOURCE_AUDIT_OBJECT_UNAVAILABLE/);
  } finally {
    if (previous === undefined) delete process.env.GIT_TRACE2_EVENT;
    else process.env.GIT_TRACE2_EVENT = previous;
  }
  assert.ok(existsSync(trace));
  const events = readFileSync(trace, 'utf8').trim().split('\n').map(line => JSON.parse(line));
  assert.equal(events.some(event => event.event === 'child_start'), false,
    'offline cat-file must not start git fetch or a remote helper');
});
