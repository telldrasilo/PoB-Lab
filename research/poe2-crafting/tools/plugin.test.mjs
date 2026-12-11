import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { buildPlugin, knowledgeRoot, SOURCE_GIT_REVISION } from './build-plugin.mjs';

const repositoryRoot = resolve(knowledgeRoot, '..', '..');
const pinnedPrefix = 'research/poe2-crafting/';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const pinned = path => execFileSync('git', ['show', `${SOURCE_GIT_REVISION}:${pinnedPrefix}${path}`], {
  cwd: repositoryRoot, maxBuffer: 8 * 1024 * 1024,
  env: { ...process.env, GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0' },
});
const manifest = JSON.parse(pinned('index.json'));
const sections = manifest.sections.map(s => ({ ...s, raw: pinned(s.file), data: JSON.parse(pinned(s.file)) }));
const sources = new Map(sections.flatMap(s => s.data.sources.map(source => [source.id, source])));
const scratch = [];
let outputRoot;
async function temporary() { const p = await mkdtemp(join(tmpdir(), 'pob-crafting-plugin-')); scratch.push(p); return p; }
before(async () => { outputRoot = await temporary(); await buildPlugin({ outputRoot }); });
after(async () => { await Promise.all(scratch.map(p => rm(p, { recursive: true, force: true }))); });

test('all pinned cards retain every canonical field, full sources and section provenance', async () => {
  const files = await readdir(join(outputRoot, 'cards'));
  assert.deepEqual(files.sort(), manifest.cards.map(c => c.id + '.json').sort());
  for (const section of sections) {
    assert.equal(hash(section.raw), section.sha256);
    for (const card of section.data.cards) {
      const value = JSON.parse(await readFile(join(outputRoot, 'cards', card.id + '.json'), 'utf8'));
      assert.deepEqual(Object.keys(value).sort(), [...Object.keys(card), 'sources', 'provenance'].sort());
      for (const [field, expected] of Object.entries(card)) assert.deepEqual(value[field], expected, `${card.id}: ${field}`);
      assert.deepEqual(value.sources, card.source_ids.map(id => sources.get(id)), card.id);
      assert.equal(value.provenance.source_git_revision, 'd2bd4852c98c1cdcaadaedb8edd0aa3391b7a636');
      assert.equal(value.provenance.knowledge_version, manifest.knowledge_version);
      assert.equal(value.provenance.checked_at, section.data.checked_at);
      assert.equal(value.provenance.source_file, pinnedPrefix + section.file);
      assert.equal(value.provenance.source_sha256, section.sha256);
    }
  }
});

test('seven indexes preserve all names, aliases, statuses and exact card links', async () => {
  const catalog = await readFile(join(outputRoot, 'catalog.md'), 'utf8');
  for (const section of sections) {
    assert.ok(catalog.includes(`](${section.id}.md)`));
    const body = await readFile(join(outputRoot, section.id + '.md'), 'utf8');
    for (const card of section.data.cards) {
      const line = body.split('\n').find(row => row.includes(`](${`cards/${card.id}.json`})`));
      assert.ok(line, card.id);
      for (const text of [card.title_ru, card.title_en, ...card.aliases, card.applicability])
        assert.ok(line.includes(text.replaceAll('|', '\\|').replace(/\r?\n/g, ' ')), `${card.id}: ${text}`);
    }
  }
});

test('readable guides preserve pinned prose and all rewritten references resolve', async () => {
  const normalizeLinks = text => text.replace(/\]\([^)]+\)/g, '](LINK)');
  const originalGuide = pinned('GUIDE.md').toString('utf8');
  const obsolete = originalGuide.split('\n\n').filter(p => p.startsWith('Каждая карточка имеет'));
  assert.equal(obsolete.length, 1);
  const guide = await readFile(join(outputRoot, 'guide.md'), 'utf8');
  assert.deepEqual(normalizeLinks(guide), normalizeLinks(originalGuide.replace(obsolete[0] + '\n\n', '')));
  assert.equal(normalizeLinks(await readFile(join(outputRoot, 'coverage.md'), 'utf8')), normalizeLinks(pinned('COVERAGE.md').toString('utf8')));
  assert.equal(await readFile(join(outputRoot, 'coverage.json'), 'utf8'), pinned('coverage.json').toString('utf8'));
  for (const technical of ['RETRIEVAL.md', 'EVIDENCE.md'])
    assert.ok(guide.includes(`https://github.com/telldrasilo/PoB-Lab/blob/${SOURCE_GIT_REVISION}/${pinnedPrefix}${technical}`));
  for (const name of (await readdir(outputRoot)).filter(n => n.endsWith('.md'))) {
    const text = await readFile(join(outputRoot, name), 'utf8');
    for (const match of text.matchAll(/\]\(([^)]+)\)/g)) {
      if (match[1].startsWith('https://')) continue;
      assert.ok(!match[1].includes('#') && !match[1].includes('..'), `${name}: ${match[1]}`);
      await readFile(join(outputRoot, match[1]));
    }
  }
});

test('snapshot digest and original hashes identify the exact pinned source set', async () => {
  const provenance = JSON.parse(await readFile(join(outputRoot, 'provenance.json'), 'utf8'));
  const expectedPaths = ['index.json', ...sections.map(s => s.file), 'GUIDE.md', 'COVERAGE.md', 'coverage.json'].map(p => pinnedPrefix + p).sort();
  assert.deepEqual(provenance.source_files.map(s => s.path), expectedPaths);
  for (const file of provenance.source_files) assert.equal(file.sha256, hash(pinned(file.path.slice(pinnedPrefix.length))));
  assert.equal(provenance.source_snapshot_sha256, hash(JSON.stringify(provenance.source_files)));
  assert.deepEqual(provenance.counts, manifest.counts);
  assert.equal(provenance.sections, 7);
  assert.equal(provenance.reference_files, manifest.counts.cards + 7 + 5);
  assert.equal((await buildPlugin({ check: true, outputRoot })).reference_files, provenance.reference_files);
});

test('check refuses stale, missing and orphan resources without repairing or deleting them', async () => {
  const local = await temporary(); await buildPlugin({ outputRoot: local });
  const path = join(local, 'cards', 'omen.light.json');
  const original = await readFile(path, 'utf8');
  await writeFile(path, original + ' ');
  await assert.rejects(buildPlugin({ check: true, outputRoot: local }), /Stale skill resource: cards\/omen\.light\.json/);
  assert.equal(await readFile(path, 'utf8'), original + ' ');
  await writeFile(path, original);
  await writeFile(join(local, 'orphan.json'), '{}');
  await assert.rejects(buildPlugin({ check: true, outputRoot: local }), /Orphan skill resource: orphan\.json/);
  assert.equal(await readFile(join(local, 'orphan.json'), 'utf8'), '{}');
  await rm(join(local, 'orphan.json'));
  await rm(path);
  await assert.rejects(buildPlugin({ check: true, outputRoot: local }), /Missing skill resource: cards\/omen\.light\.json/);
  await assert.rejects(readFile(path), { code: 'ENOENT' });
});

test('changed canonical facts, manifest and section inventory cannot inherit the old revision', async () => {
  const local = await temporary(), sourceRoot = join(local, 'source'), destination = join(local, 'not-created');
  await mkdir(join(sourceRoot, 'sections'), { recursive: true });
  const index = pinned('index.json'); await writeFile(join(sourceRoot, 'index.json'), index);
  for (const section of sections) await writeFile(join(sourceRoot, section.file), section.raw);
  const first = sections[0];
  const changed = structuredClone(first.data); changed.cards[0].summary += ' changed';
  await writeFile(join(sourceRoot, first.file), JSON.stringify(changed));
  await assert.rejects(buildPlugin({ sourceRoot, outputRoot: destination }), /Canonical source differs/);
  await writeFile(join(sourceRoot, first.file), first.raw);
  await writeFile(join(sourceRoot, 'index.json'), index.toString('utf8') + ' ');
  await assert.rejects(buildPlugin({ sourceRoot, outputRoot: destination }), /Canonical source differs.*index\.json/);
  await writeFile(join(sourceRoot, 'index.json'), index);
  await writeFile(join(sourceRoot, 'sections', 'unexpected.json'), '{}');
  await assert.rejects(buildPlugin({ sourceRoot, outputRoot: destination }), /Canonical section inventory differs/);
  await assert.rejects(readdir(destination), { code: 'ENOENT' });
});
