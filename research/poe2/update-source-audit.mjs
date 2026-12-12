// SPDX-License-Identifier: GPL-3.0-only
// Research-only source inventory. Reads Git objects; never loads upstream Lua,
// downloads dependencies, selects an operational profile, or qualifies a game patch.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const MAX_FILE_BYTES = 16 * 1024 * 1024;
const SOURCE_FILES = Object.freeze([
  'manifest.xml', 'src/GameVersions.lua', 'src/Data/Gems.lua',
  ...['act_str', 'act_dex', 'act_int', 'sup_str', 'sup_dex', 'sup_int', 'other']
    .map(name => `src/Data/Skills/${name}.lua`),
]);
const BRIEFS = Object.freeze({
  'witch-campaign-boss-shock': [
    ['Arc', 'ArcPlayer'], ['Orb of Storms', 'OrbOfStormsPlayer'],
    ['Lightning Conduit', 'LightningConduitPlayer'], ['Rapid Casting I', 'SupportRapidCastingPlayer'],
  ],
  // The 1.0 brief has no verified source IDs yet. Resolve exact names from the
  // candidate instead of inventing IDs or treating a prose mention as a gem.
  'duelist-charged-slash-ready-stance': [['Ready Stance', null], ['Charged Slash', null]],
});

const insist = (value, code) => { if (!value) throw Error(code); };
const digest = (algorithm, bytes) => createHash(algorithm).update(bytes).digest('hex');
const gitBlob = bytes => createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
const validTree = value => /^(?:0_[1-5]|1_0)$/.test(value ?? '');

function inputs({ revision, treeVersion, briefId }) {
  insist(typeof revision === 'string' && /^[0-9a-f]{40}$/.test(revision), 'SOURCE_AUDIT_EXACT_REVISION_REQUIRED');
  insist(validTree(treeVersion), 'SOURCE_AUDIT_TREE_UNSUPPORTED');
  insist(Object.hasOwn(BRIEFS, briefId), 'SOURCE_AUDIT_BRIEF_UNSUPPORTED');
}

// A lexical reader for literal source declarations, not a Lua interpreter.
// Comments and quoted/long strings are indivisible, so code-looking prose
// cannot create a table row or a skill ID. Escaped quoted values are not used
// as identifiers: their semantics are deliberately outside this small reader.
function luaTokens(source) {
  const result = [];
  const longEnd = start => {
    const match = /^\[(=*)\[/.exec(source.slice(start));
    if (!match) return null;
    const begin = start + match[0].length;
    const close = source.indexOf(`]${match[1]}]`, begin);
    insist(close !== -1, 'SOURCE_AUDIT_LUA_UNTERMINATED');
    return { end: close + match[1].length + 2, value: source.slice(begin, close).replace(/^\r?\n/, '') };
  };
  for (let pos = 0; pos < source.length;) {
    if (/\s/.test(source[pos])) { pos++; continue; }
    if (source.startsWith('--', pos)) {
      const long = longEnd(pos + 2);
      pos = long ? long.end : source.indexOf('\n', pos + 2);
      if (pos === -1) break;
      continue;
    }
    const quote = source[pos];
    if (quote === '"' || quote === "'") {
      const start = ++pos;
      let escaped = false;
      while (pos < source.length && source[pos] !== quote) {
        if (source[pos] === '\\') { escaped = true; pos += 2; } else pos++;
      }
      insist(pos < source.length, 'SOURCE_AUDIT_LUA_UNTERMINATED');
      result.push({ type: 'string', value: escaped ? null : source.slice(start, pos), start: start - 1, end: pos + 1 });
      pos++;
      continue;
    }
    const long = source[pos] === '[' ? longEnd(pos) : null;
    if (long) { result.push({ type: 'string', value: long.value, start: pos, end: long.end }); pos = long.end; continue; }
    const word = /^[A-Za-z_][A-Za-z0-9_]*/.exec(source.slice(pos));
    if (word) { result.push({ type: 'word', value: word[0], start: pos, end: pos + word[0].length }); pos += word[0].length; continue; }
    result.push({ type: 'punctuation', value: source[pos], start: pos, end: pos + 1 });
    pos++;
  }
  return result;
}

const is = (token, type, value) => token?.type === type && (value === undefined || token.value === value);
const punct = (token, value) => is(token, 'punctuation', value);
const word = (token, value) => is(token, 'word', value);

function tableEnd(tokens, start) {
  insist(punct(tokens[start], '{'), 'SOURCE_AUDIT_LUA_TABLE');
  let depth = 0;
  for (let i = start; i < tokens.length; i++) {
    if (punct(tokens[i], '{')) depth++;
    if (punct(tokens[i], '}') && --depth === 0) return i;
  }
  throw Error('SOURCE_AUDIT_LUA_TABLE');
}

function versionDeclarations(source) {
  const tokens = luaTokens(source);
  const targets = [], trees = [];
  // Accept standalone literal assignments only. In particular, a member/local
  // assignment or a literal followed by concatenation is not global metadata.
  const startsAssignment = i => !tokens[i - 1] || punct(tokens[i - 1], ';') ||
    (!punct(tokens[i - 1], '.') && !punct(tokens[i - 1], ':') && !word(tokens[i - 1], 'local') &&
      /[\r\n]/.test(source.slice(tokens[i - 1].end, tokens[i].start)));
  const endsLiteral = i => !tokens[i + 1] || punct(tokens[i + 1], ';') ||
    (is(tokens[i + 1], 'word') && punct(tokens[i + 2], '=') &&
      /[\r\n]/.test(source.slice(tokens[i].end, tokens[i + 1].start)));
  for (let i = 0; i < tokens.length; i++) {
    if (word(tokens[i], 'liveTargetVersion') && punct(tokens[i + 1], '=')) {
      insist(startsAssignment(i) && is(tokens[i + 2], 'string') && tokens[i + 2].value && endsLiteral(i + 2),
        'SOURCE_AUDIT_VERSION_DECLARATION');
      targets.push(tokens[i + 2].value);
    }
    if (word(tokens[i], 'treeVersionList') && punct(tokens[i + 1], '=')) {
      const end = tableEnd(tokens, i + 2), values = [];
      insist(startsAssignment(i) && endsLiteral(end), 'SOURCE_AUDIT_VERSION_DECLARATION');
      for (let j = i + 3; j < end; j++) {
        if (punct(tokens[j], ',')) continue;
        insist(is(tokens[j], 'string') && tokens[j].value, 'SOURCE_AUDIT_VERSION_DECLARATION');
        values.push(tokens[j].value);
      }
      trees.push(values);
    }
  }
  insist(targets.length === 1 && trees.length === 1 && trees[0].length > 0 &&
    new Set(trees[0]).size === trees[0].length, 'SOURCE_AUDIT_VERSION_DECLARATION');
  return { targetVersion: targets[0], treeVersions: trees[0] };
}

function gemDeclarations(source) {
  const tokens = luaTokens(source), rows = [];
  insist(word(tokens[0], 'return') && punct(tokens[1], '{'), 'SOURCE_AUDIT_GEM_DECLARATION');
  const rootEnd = tableEnd(tokens, 1);
  insist(rootEnd === tokens.length - 1, 'SOURCE_AUDIT_GEM_DECLARATION');
  for (let i = 2; i < rootEnd;) {
    if (punct(tokens[i], ',')) { i++; continue; }
    insist(punct(tokens[i], '[') && is(tokens[i + 1], 'string') && tokens[i + 1].value &&
      punct(tokens[i + 2], ']') && punct(tokens[i + 3], '=') && punct(tokens[i + 4], '{'),
    'SOURCE_AUDIT_GEM_DECLARATION');
    const gemId = tokens[i + 1].value, end = tableEnd(tokens, i + 4);
    const fields = {};
    for (let j = i + 5; j < end; j++) {
      if (punct(tokens[j], '{')) { j = tableEnd(tokens, j); continue; }
      if (is(tokens[j], 'word') && ['name', 'grantedEffectId'].includes(tokens[j].value) && punct(tokens[j + 1], '=')) {
        insist(!Object.hasOwn(fields, tokens[j].value) && is(tokens[j + 2], 'string') && tokens[j + 2].value,
          'SOURCE_AUDIT_GEM_DECLARATION');
        insist(j + 3 === end || punct(tokens[j + 3], ',') || punct(tokens[j + 3], ';'),
          'SOURCE_AUDIT_GEM_DECLARATION');
        fields[tokens[j].value] = tokens[j + 2].value;
      }
    }
    rows.push({ gemId, ...fields });
    i = end + 1;
  }
  return rows;
}

function skillDeclarations(source) {
  const tokens = luaTokens(source), ids = new Set();
  for (let i = 0; i < tokens.length - 5; i++) {
    if (!punct(tokens[i - 1], '.') && !punct(tokens[i - 1], ':') &&
        word(tokens[i], 'skills') && punct(tokens[i + 1], '[') && is(tokens[i + 2], 'string') &&
        tokens[i + 2].value && punct(tokens[i + 3], ']') && punct(tokens[i + 4], '=') && punct(tokens[i + 5], '{')) {
      ids.add(tokens[i + 2].value);
    }
  }
  return ids;
}

function manifestVersion(source) {
  const clean = source.replace(/<!--[\s\S]*?-->/g, '');
  insist(!clean.includes('<!--'), 'SOURCE_AUDIT_MANIFEST_DECLARATION');
  const matches = [...clean.matchAll(/<Version\s+number=(['"])([^'"<>]+)\1\s*\/\s*>/g)];
  insist(matches.length === 1, 'SOURCE_AUDIT_MANIFEST_DECLARATION');
  return matches[0][2];
}

export function auditSourceSnapshot({ revision, treeVersion, briefId, sources }) {
  inputs({ revision, treeVersion, briefId });
  insist(sources instanceof Map, 'SOURCE_AUDIT_SNAPSHOT_INVALID');
  const selectedTree = `src/TreeData/${treeVersion}/tree.lua`;
  const files = [...SOURCE_FILES, selectedTree].map(path => {
    const bytes = sources.get(path);
    if (bytes === null || bytes === undefined) return { path, status: 'MISSING', bytes: null, gitBlobSha: null, sha256: null };
    insist(Buffer.isBuffer(bytes) && bytes.length > 0 && bytes.length <= MAX_FILE_BYTES, 'SOURCE_AUDIT_FILE_INVALID');
    return { path, status: 'FOUND', bytes: bytes.length, gitBlobSha: gitBlob(bytes), sha256: digest('sha256', bytes) };
  });
  const gaps = files.filter(row => row.status === 'MISSING').map(row => `MISSING_SOURCE:${row.path}`);
  const text = path => new TextDecoder('utf-8', { fatal: true }).decode(sources.get(path));
  const parsed = (paths, fn) => {
    if (paths.some(path => !sources.get(path))) return null;
    try { return fn(); } catch (error) {
      gaps.push(`${/^SOURCE_AUDIT_/.test(error.message) ? error.message : 'SOURCE_AUDIT_PARSE_FAILED'}:${paths.join(',')}`);
      return null;
    }
  };
  const manifest = parsed(['manifest.xml'], () => manifestVersion(text('manifest.xml')));
  const versions = parsed(['src/GameVersions.lua'], () => versionDeclarations(text('src/GameVersions.lua')));
  const gems = parsed(['src/Data/Gems.lua'], () => gemDeclarations(text('src/Data/Gems.lua')));
  const definitions = new Map();
  for (const path of SOURCE_FILES.filter(path => path.startsWith('src/Data/Skills/'))) {
    const ids = parsed([path], () => skillDeclarations(text(path)));
    if (ids) for (const id of ids) definitions.set(id, [...(definitions.get(id) ?? []), path]);
  }
  const requiredSkills = BRIEFS[briefId].map(([name, expectedEffectId]) => {
    const matches = gems?.filter(row => row.name === name) ?? [];
    const rows = matches.map(row => ({ ...row, definitions: definitions.get(row.grantedEffectId) ?? [] }));
    let status = gems === null ? 'SOURCE_UNREADABLE' : rows.length === 0 ? 'NOT_FOUND' :
      rows.length !== 1 ? 'AMBIGUOUS' : expectedEffectId && rows[0].grantedEffectId !== expectedEffectId ? 'EFFECT_MISMATCH' :
      rows[0].definitions.length === 0 ? 'DEFINITION_NOT_FOUND' : 'REGISTERED_AND_DECLARED';
    if (status !== 'REGISTERED_AND_DECLARED') gaps.push(`REQUIRED_SKILL_${status}:${name}`);
    return { name, expectedEffectId, status, sourceRows: rows };
  });
  const declared = versions ? versions.treeVersions.includes(treeVersion) : null;
  const present = files.find(row => row.path === selectedTree).status === 'FOUND';
  if (declared === false) gaps.push(`TREE_NOT_DECLARED:${treeVersion}`);
  return {
    schemaVersion: 1, revision, scope: 'SOURCE_BYTES_ONLY', status: 'NOT_QUALIFIED',
    briefId, manifestVersion: manifest, declaredTargetVersion: versions?.targetVersion ?? null,
    declaredTreeVersions: versions?.treeVersions ?? null,
    requestedTree: { version: treeVersion, declared, sourcePresent: present },
    sourceChecks: {
      metadataReadable: manifest !== null && versions !== null,
      selectedTreeDeclaredAndPresent: declared === true && present,
      allSelectedFilesPresent: files.every(row => row.status === 'FOUND'),
      requiredSkillsRegisteredAndDeclared: requiredSkills.every(row => row.status === 'REGISTERED_AND_DECLARED'),
    },
    requiredSkills, files, sourceGaps: gaps,
    qualification: { gamePatch: 'UNVERIFIED', fullDataCoverage: 'NOT_ESTABLISHED',
      native: 'NOT_RUN', independentReimport: 'NOT_RUN', gui: 'NOT_RUN', live: 'NOT_RUN' },
    limitation: 'Literal declarations and source hashes are evidence for planning. They do not prove effective Lua behavior, complete game data, adapter compatibility or gameplay correctness.',
  };
}

export function readGitSourceSnapshot({ repo, revision, treeVersion }) {
  insist(typeof repo === 'string' && repo.length > 0, 'SOURCE_AUDIT_REPOSITORY_REQUIRED');
  inputs({ revision, treeVersion, briefId: 'witch-campaign-boss-shock' });
  const env = { ...process.env, GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' };
  const git = args => {
    try {
      return execFileSync('git', ['--no-replace-objects', '-C', repo, ...args],
        { env, encoding: 'buffer', maxBuffer: MAX_FILE_BYTES, timeout: 10000, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch { throw Error('SOURCE_AUDIT_OBJECT_UNAVAILABLE'); }
  };
  insist(git(['cat-file', '-t', revision]).toString('utf8').trim() === 'commit', 'SOURCE_AUDIT_COMMIT_REQUIRED');
  const root = /^tree ([0-9a-f]{40})\n/.exec(git(['cat-file', 'commit', revision]).toString('utf8'))?.[1];
  insist(root, 'SOURCE_AUDIT_COMMIT_INVALID');
  const paths = [...SOURCE_FILES, `src/TreeData/${treeVersion}/tree.lua`];
  const trees = new Map();
  const entries = object => {
    if (trees.has(object)) return trees.get(object);
    const bytes = git(['cat-file', 'tree', object]), rows = new Map();
    for (let pos = 0; pos < bytes.length;) {
      const space = bytes.indexOf(32, pos), zero = bytes.indexOf(0, space + 1);
      insist(space > pos && zero > space && zero + 21 <= bytes.length, 'SOURCE_AUDIT_TREE_INVALID');
      rows.set(bytes.subarray(space + 1, zero).toString('utf8'), {
        mode: bytes.subarray(pos, space).toString('ascii'),
        object: bytes.subarray(zero + 1, zero + 21).toString('hex'),
      });
      pos = zero + 21;
    }
    trees.set(object, rows);
    return rows;
  };
  const sources = new Map();
  for (const path of paths) {
    const components = path.split('/');
    let object = root;
    for (let index = 0; index < components.length; index++) {
      const entry = entries(object).get(components[index]);
      if (!entry) { object = null; break; }
      insist(index === components.length - 1 ? ['100644', '100755'].includes(entry.mode) : entry.mode === '40000',
        'SOURCE_AUDIT_OBJECT_TYPE');
      object = entry.object;
    }
    if (object === null) { sources.set(path, null); continue; }
    const bytes = git(['cat-file', 'blob', object]);
    insist(gitBlob(bytes) === object, 'SOURCE_AUDIT_OBJECT_MISMATCH');
    sources.set(path, bytes);
  }
  return sources;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const args = process.argv.slice(2), options = {};
    insist(args.length === 8, 'SOURCE_AUDIT_USAGE');
    for (let i = 0; i < args.length; i += 2) {
      const key = { '--repo': 'repo', '--revision': 'revision', '--tree': 'treeVersion', '--brief': 'briefId' }[args[i]];
      insist(key && !Object.hasOwn(options, key) && args[i + 1], 'SOURCE_AUDIT_USAGE');
      options[key] = args[i + 1];
    }
    inputs(options);
    const sources = readGitSourceSnapshot(options);
    process.stdout.write(`${JSON.stringify(auditSourceSnapshot({ ...options, sources }), null, 2)}\n`);
  } catch (error) {
    process.stderr.write(`${/^SOURCE_AUDIT_[A-Z_]+$/.test(error.message) ? error.message : 'SOURCE_AUDIT_READ_FAILED'}\n`);
    process.exitCode = 1;
  }
}
