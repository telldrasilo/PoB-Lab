// Static skill references from an immutable, reviewed knowledge snapshot.
// No MCP, network, game or engine calls. Git reads never fetch missing objects.
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SOURCE_GIT_REVISION = 'd2bd4852c98c1cdcaadaedb8edd0aa3391b7a636';
export const knowledgeRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const referencesRoot = join(knowledgeRoot, 'plugin', 'skills', 'poe2-crafting', 'references');
const repositoryRoot = resolve(knowledgeRoot, '..', '..');
const sourcePrefix = 'research/poe2-crafting/';
const repository = 'telldrasilo/PoB-Lab';
const pinnedUrl = `https://github.com/${repository}/blob/${SOURCE_GIT_REVISION}/${sourcePrefix}`;
const execFileAsync = promisify(execFile);
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const json = value => JSON.stringify(value, null, 2) + '\n';
const fail = message => { throw new Error(message); };
const cell = value => value.replaceAll('|', '\\|').replace(/\r?\n/g, ' ');

async function readPinned(relative) {
  const { stdout } = await execFileAsync('git', ['--no-pager', 'show', `${SOURCE_GIT_REVISION}:${sourcePrefix}${relative}`], {
    cwd: repositoryRoot, encoding: 'buffer', maxBuffer: 8 * 1024 * 1024,
    timeout: 30_000,
    env: { ...process.env, GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0' },
  });
  return stdout;
}

async function pinnedSnapshot(sourceRoot) {
  const files = new Map([['index.json', await readPinned('index.json')]]);
  const manifest = JSON.parse(files.get('index.json').toString('utf8'));
  if (manifest.schema_version !== 1 || !Array.isArray(manifest.sections) || manifest.sections.length !== 7)
    fail('Unsupported pinned knowledge manifest');
  const expectedFiles = [];
  for (const section of manifest.sections) {
    if (!/^[a-z0-9-]+$/.test(section.id) || section.file !== `sections/${section.id}.json` ||
        !/^[a-f0-9]{64}$/.test(section.sha256) || expectedFiles.includes(section.file))
      fail('Invalid pinned section identity');
    expectedFiles.push(section.file);
    const raw = await readPinned(section.file);
    if (sha256(raw) !== section.sha256) fail(`Pinned section hash mismatch: ${section.file}`);
    files.set(section.file, raw);
  }

  // Only pinned facts are used below. The current canonical copy must also match,
  // so a locally edited fact cannot silently be packaged under the old revision.
  const currentFiles = (await readdir(join(sourceRoot, 'sections'))).filter(n => n.endsWith('.json')).map(n => `sections/${n}`).sort();
  if (JSON.stringify(currentFiles) !== JSON.stringify([...expectedFiles].sort()))
    fail('Canonical section inventory differs from the pinned snapshot');
  for (const name of ['index.json', ...expectedFiles]) {
    const current = await readFile(join(sourceRoot, name));
    if (!current.equals(files.get(name))) fail(`Canonical source differs from ${SOURCE_GIT_REVISION}: ${name}`);
  }
  for (const name of ['GUIDE.md', 'COVERAGE.md', 'coverage.json']) files.set(name, await readPinned(name));
  return { manifest, files };
}

function assemble(snapshot) {
  const { manifest, files } = snapshot;
  const sections = [], sources = new Map(), cards = new Map();
  for (const entry of manifest.sections) {
    const section = JSON.parse(files.get(entry.file).toString('utf8'));
    if (section.section_id !== entry.id || section.cards.length !== entry.cards) fail(`Pinned section metadata mismatch: ${entry.file}`);
    sections.push({ ...section, entry });
    for (const source of section.sources) {
      if (sources.has(source.id)) fail(`Duplicate pinned source: ${source.id}`);
      sources.set(source.id, source);
    }
    for (const card of section.cards) {
      if (!/^[a-z][a-z0-9.-]+$/.test(card.id) || cards.has(card.id)) fail(`Invalid pinned card: ${card.id}`);
      if (Object.hasOwn(card, 'sources') || Object.hasOwn(card, 'provenance')) fail(`Reserved card field: ${card.id}`);
      cards.set(card.id, { card, section });
    }
  }
  const manifestIds = manifest.cards.map(c => c.id).sort();
  if (JSON.stringify([...cards.keys()].sort()) !== JSON.stringify(manifestIds)) fail('Pinned card inventory mismatch');
  const counts = {
    cards: cards.size, sources: sources.size,
    unique_source_urls: new Set([...sources.values()].map(s => s.url.split('#')[0])).size,
    ...Object.fromEntries(['documented', 'transition', 'legacy', 'unresolved'].map(status =>
      [status, [...cards.values()].filter(({ card }) => card.applicability === status).length])),
  };
  if (JSON.stringify(counts) !== JSON.stringify(manifest.counts)) fail('Pinned knowledge counts mismatch');

  const outputs = new Map(), links = new Map([
    ['GUIDE.md', 'guide.md'], ['COVERAGE.md', 'coverage.md'], ['INDEX.md', 'catalog.md'], ['coverage.json', 'coverage.json'],
    ['EVIDENCE.md', pinnedUrl + 'EVIDENCE.md'], ['RETRIEVAL.md', pinnedUrl + 'RETRIEVAL.md'],
  ]);
  for (const section of sections) links.set(section.entry.chapter, `${section.section_id}.md`);
  for (const entry of manifest.cards) {
    if (links.has(entry.location)) fail(`Ambiguous pinned card location: ${entry.id}`);
    links.set(entry.location, `cards/${entry.id}.json`);
  }
  const rewriteLinks = text => text.replace(/\]\(([^)]+)\)/g, (match, target) => {
    if (/^https:\/\//.test(target)) return match;
    if (!links.has(target)) fail(`Unmapped guide link: ${target}`);
    return `](${links.get(target)})`;
  });
  let guide = files.get('GUIDE.md').toString('utf8');
  const oldParagraphs = [...guide.matchAll(/^Каждая карточка имеет[^\n]*(?:\n(?!\n)[^\n]+)*/gm)];
  const sectionEight = guide.indexOf('\n## 8. ');
  if (oldParagraphs.length !== 1 || sectionEight < 0 || oldParagraphs[0].index < sectionEight)
    fail('Expected the single pre-connection paragraph in guide section 8');
  guide = guide.replace(oldParagraphs[0][0] + '\n\n', '');
  outputs.set('guide.md', rewriteLinks(guide));
  outputs.set('coverage.md', rewriteLinks(files.get('COVERAGE.md').toString('utf8')));
  outputs.set('coverage.json', files.get('coverage.json').toString('utf8'));

  for (const section of sections) {
    const lines = [`# ${section.title}`, '', '[Каталог](catalog.md) · [Практический гайд](guide.md) · [Границы полноты](coverage.md)', '',
      `Срез ${section.checked_at}; ${section.cards.length} карточек. Полные условия и источники находятся в JSON каждой карточки.`, '',
      '| ID | Русское название | English | Поисковые названия | Статус |', '|---|---|---|---|---|'];
    for (const card of section.cards) {
      lines.push(`| [${card.id}](cards/${card.id}.json) | ${cell(card.title_ru)} | ${cell(card.title_en)} | ${card.aliases.map(cell).join(' · ')} | ${card.applicability} |`);
      outputs.set(`cards/${card.id}.json`, json({
        ...card,
        sources: card.source_ids.map(id => sources.get(id) ?? fail(`Missing pinned source: ${id}`)),
        provenance: {
          knowledge_version: manifest.knowledge_version, checked_at: section.checked_at, target_patch: manifest.target_patch,
          source_git_revision: SOURCE_GIT_REVISION, source_repository: repository,
          section_id: section.section_id, source_file: sourcePrefix + section.entry.file, source_sha256: section.entry.sha256,
        },
      }));
    }
    outputs.set(`${section.section_id}.md`, lines.join('\n') + '\n');
  }
  const catalog = ['# Энциклопедия крафта PoE 2: каталог skill', '',
    '[Практический гайд](guide.md) · [Карта полноты](coverage.md) · [Происхождение среза](provenance.json)', '',
    `${manifest.counts.cards} полных карточек; версия знания ${manifest.knowledge_version}; проверка ${manifest.checked_at}.`, '',
    'Выберите раздел по названию, затем карточку по ID, русскому/английскому названию или псевдониму. Прочитайте её целиком, включая applicability, version_note, unknowns и sources.', '',
    '| Раздел | Карточек |', '|---|---:|',
    ...sections.map(s => `| [${s.title}](${s.section_id}.md) | ${s.cards.length} |`), '',
    'documented означает наличие описания. transition, legacy и unresolved сохраняют свои ограничения; этот срез не подтверждает серверный расчёт, численную вероятность или LIVE.', ''];
  outputs.set('catalog.md', catalog.join('\n'));

  const sourceFiles = [...files].map(([path, raw]) => ({ path: sourcePrefix + path, sha256: sha256(raw) }))
    .sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  const provenance = {
    schema_version: 1, game: manifest.game, knowledge_version: manifest.knowledge_version,
    checked_at: manifest.checked_at, target_patch: manifest.target_patch,
    source_repository: repository, source_git_revision: SOURCE_GIT_REVISION,
    source_snapshot_sha256: sha256(JSON.stringify(sourceFiles)),
    source_snapshot_hash_method: 'SHA-256 of UTF-8 JSON.stringify(source_files), sorted by path; each record contains path and sha256.',
    source_files: sourceFiles, counts: manifest.counts, sections: sections.length, reference_files: outputs.size + 1,
    pin_policy: 'Current canonical index and sections must equal the pinned snapshot. Human-readable source text is read from the pinned Git objects.',
  };
  outputs.set('provenance.json', json(provenance));
  return { outputs, provenance };
}

async function resourceFiles(base, prefix = '') {
  let entries;
  try { entries = await readdir(join(base, prefix), { withFileTypes: true }); }
  catch (error) { if (error.code === 'ENOENT' && !prefix) return []; throw error; }
  const files = [];
  for (const entry of entries) {
    const name = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...await resourceFiles(base, name));
    else if (entry.isFile()) files.push(name);
    else fail(`Unsupported generated resource: ${name}`);
  }
  return files.sort();
}

export async function buildPlugin({ check = false, sourceRoot = knowledgeRoot, outputRoot = referencesRoot } = {}) {
  const { outputs, provenance } = assemble(await pinnedSnapshot(sourceRoot));
  const present = await resourceFiles(outputRoot);
  for (const name of present) if (!outputs.has(name)) fail(`Orphan skill resource: ${name}`);
  if (check) {
    for (const [name, expected] of outputs) {
      if (!present.includes(name)) fail(`Missing skill resource: ${name}`);
      if (await readFile(join(outputRoot, name), 'utf8') !== expected) fail(`Stale skill resource: ${name}`);
    }
  } else {
    for (const [name, contents] of outputs) {
      await mkdir(dirname(join(outputRoot, name)), { recursive: true });
      await writeFile(join(outputRoot, name), contents);
    }
  }
  return { source_git_revision: SOURCE_GIT_REVISION, source_snapshot_sha256: provenance.source_snapshot_sha256,
    ...provenance.counts, sections: provenance.sections, reference_files: outputs.size };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.length > 1 || args.some(arg => arg !== '--check')) {
    console.error('Usage: node tools/build-plugin.mjs [--check]'); process.exitCode = 2;
  } else {
    try { console.log(JSON.stringify({ ok: true, mode: args.length ? 'check' : 'build', ...await buildPlugin({ check: args.length === 1 }) })); }
    catch (error) { console.error(error.message); process.exitCode = 1; }
  }
}
