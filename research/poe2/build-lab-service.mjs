// SPDX-License-Identifier: GPL-3.0-only
// PoE2 gateway adapter. A trusted deployment supplies the process supervisor;
// RPC callers supply only a lookup or the fixed campaign brief.
import {PRIMARY} from './primary-profile.mjs';
import {decodeMigrationXmlDeclarations} from './migration-1_0-profile.mjs';
import { deflateSync } from 'node:zlib';
import { MIGRATION_1_0_PROFILE } from './migration-1_0-profile.mjs';
import { lookupMigrationReferences } from './migration-reference-lookup.mjs';
import { isDeepStrictEqual } from 'node:util';
import { decodeRpcBody } from '../../src/guards.mjs';
import { BRIEF_ID, CURRENT_SOURCE_PROFILE, PROFILE, fixedCampaignPlan, lookupMechanics, planCampaignShock } from './build-lab-plan.mjs';
import { verifyPilotCapture, captureName, candidateFiles } from './build-lab-ci.mjs';
import { prepareNativeFixture } from './native-import-check.mjs';

export const LOOKUP = 'pob_find_mechanics';
export const DESIGN = 'pob_design_poe2_build';
const MAX_WIRE_BYTES = 1024 * 1024;
const MAX_REQUEST_BYTES = 65_536;
const MAX_CODE_BYTES = 60_000;
const PREFIX = 'POB2_BUILD_LAB_WIRE_V1\t';
const components = ['ArcPlayer', 'SupportRapidCastingPlayer', 'OrbOfStormsPlayer', 'LightningConduitPlayer',
  'lapis-int', 'sapphire-int', 'topaz-int'];
const relations = ['applies', 'consumes', 'grants', 'uses', 'triggers', 'amplifies', 'blocks'];
const profiles = [CURRENT_SOURCE_PROFILE.id, PROFILE.id, MIGRATION_1_0_PROFILE.id];

export const buildLabTools = Object.freeze([
  {
    name: LOOKUP,
    description: 'Find PoE 2 mechanics in the pinned local index by effect and role. Returns prerequisites, provenance and coverage without needing a build.',
    annotations: { readOnlyHint: true, destructiveHint: false },
    inputSchema: {
      type: 'object', additionalProperties: false, required: ['profileId', 'query'],
      properties: { profileId: { enum: profiles }, query: { type: 'string', minLength: 1, maxLength: 100 },
        relation: { enum: relations }, limit: { type: 'integer', minimum: 1, maximum: 12 } },
    },
  },
  {
    name: DESIGN,
    description: 'Build available fixed PoE 2 campaign Witch variants and list blocked upgrades. An empty availability list previews exact requirements. Codes require fresh-process parity.',
    annotations: { readOnlyHint: true, destructiveHint: false },
    inputSchema: {
      type: 'object', additionalProperties: false, required: ['profileId', 'briefId', 'available'],
      properties: { profileId: { const: CURRENT_SOURCE_PROFILE.id }, briefId: { const: BRIEF_ID },
        available: { type: 'array', maxItems: components.length, uniqueItems: true, items: { enum: components },
          description: 'Each ID confirms the exact component from the preview, including gem level, quality and item recipe.' } },
    },
  },
]);

const fail = code => { throw Error(code); };
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const only = (value, keys) => object(value) && Object.keys(value).every(key => keys.includes(key));
const boundedText = (value, max) => typeof value === 'string' && value.length > 0 && Buffer.byteLength(value) <= max;
const primaryPlan = JSON.stringify(fixedCampaignPlan(PRIMARY.id));
const currentPlan = JSON.stringify(fixedCampaignPlan(CURRENT_SOURCE_PROFILE.id));
const allIndices = Object.freeze(candidateFiles.map((_, i) => i + 1));

function validSelection(indices) {
  return Array.isArray(indices) && indices.length > 0 && indices.length <= allIndices.length &&
    indices[0] === 1 && indices.every((index, i) => allIndices.includes(index) && (!i || index > indices[i - 1]));
}

export function decodeBuildLabTrial(bytes,primary=false) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 1 || bytes.length > MAX_REQUEST_BYTES) fail('BUILD_LAB_WORKER_REQUEST');
  let request;
  try { request = decodeRpcBody(bytes); } catch { fail('BUILD_LAB_WORKER_REQUEST'); }
  if (!object(request) || request.version !== 1 || request.plan !== (primary?primaryPlan:currentPlan) ||
      !['1', '2'].includes(request.trial) || !only(request, request.trial === '1' ?
        ['version', 'trial', 'plan', 'indices'] : ['version', 'trial', 'plan', 'indices', 'index', 'xml']) ||
      (request.indices !== undefined && !validSelection(request.indices)))
    fail('BUILD_LAB_WORKER_REQUEST');
  if (request.trial === '2') {
    if (!(request.indices ?? allIndices).includes(request.index) || typeof request.xml !== 'string')
      fail('BUILD_LAB_WORKER_REQUEST');
    const { expected } = primary?decodeMigrationXmlDeclarations(request.xml,true):prepareNativeFixture(Buffer.from(request.xml));
    if (expected.className !== 'Witch' || expected.level !== 52 || expected.treeVersion !== (primary?'1_0':'0_5'))
      fail('BUILD_LAB_WORKER_REQUEST');
  }
  return request;
}

export function validBuildLabArguments(name, args) {
  if (name === LOOKUP) return only(args, ['profileId', 'query', 'relation', 'limit']) &&
    profiles.includes(args.profileId) && typeof args.query === 'string' &&
    args.query.length >= 1 && args.query.length <= 100 &&
    (args.relation === undefined || relations.includes(args.relation)) &&
    (args.limit === undefined || Number.isInteger(args.limit) && args.limit >= 1 && args.limit <= 12);
  return name === DESIGN && only(args, ['profileId', 'briefId', 'available']) &&
    args.profileId === CURRENT_SOURCE_PROFILE.id && args.briefId === BRIEF_ID &&
    Array.isArray(args.available) && args.available.length <= components.length &&
    args.available.every(id => components.includes(id)) && new Set(args.available).size === args.available.length;
}

export function parseBuildLabWorkerReply(stdout, trial) {
  if (!boundedText(stdout, MAX_WIRE_BYTES)) fail('BUILD_LAB_WORKER_REPLY');
  const records = stdout.split(/\r?\n/).filter(row => row.startsWith(PREFIX));
  if (records.length !== 1) fail('BUILD_LAB_WORKER_REPLY');
  let reply;
  try { reply = decodeRpcBody(Buffer.from(records[0].slice(PREFIX.length))); }
  catch { fail('BUILD_LAB_WORKER_REPLY'); }
  if (!only(reply, ['version', 'trial', trial === '1' ? 'files' : 'proof']) ||
      reply.version !== 1 || reply.trial !== trial) fail('BUILD_LAB_WORKER_REPLY');
  return reply;
}

export function createBuildLabService({ runIsolatedTrial,primary=false } = {}) {
  if (typeof runIsolatedTrial !== 'function') throw Error('BUILD_LAB_EXECUTOR_REQUIRED');
  let busy = false, quarantined = false;
  async function run(trial, indices, candidate) {
    const request = JSON.stringify({ version: 1, trial, plan: primary?primaryPlan:currentPlan, indices, ...candidate });
    if (!boundedText(request, MAX_REQUEST_BYTES)) fail('BUILD_LAB_WORKER_REQUEST');
    const bytes = Buffer.from(request);
    const witch=decodeBuildLabTrial(bytes,primary);
    return parseBuildLabWorkerReply(await runIsolatedTrial(primary?Buffer.from(JSON.stringify({profileId:PRIMARY.id,witch})):bytes), trial);
  }
  return Object.freeze({
    async call(name, args) {
      if (!(primary?name===DESIGN&&args.profileId===PRIMARY.id&&validBuildLabArguments(name,{...args,profileId:CURRENT_SOURCE_PROFILE.id}):validBuildLabArguments(name,args))) fail('BUILD_LAB_ARGUMENTS_INVALID');
      if (name === LOOKUP) return args.profileId === MIGRATION_1_0_PROFILE.id
        ? lookupMigrationReferences(args) : lookupMechanics(args);
      const plan = planCampaignShock(args);
      const blocked = plan.candidates.filter(candidate => candidate.missing.length);
      const indices = allIndices.filter(index => !plan.candidates[index - 1].missing.length);
      if (indices.length === 0) return { status: 'NEEDS_COMPONENTS', plan };
      if (quarantined) fail('BUILD_LAB_QUARANTINED');
      if (busy) fail('BUILD_LAB_BUSY');
      busy = true;
      try {
        const selectedFiles = indices.map(index => candidateFiles[index - 1]);
        const expectedFiles = [...selectedFiles, captureName];
        const first = await run('1', indices);
        if (!only(first.files, expectedFiles) || expectedFiles.some(name => !boundedText(first.files[name], MAX_WIRE_BYTES)))
          fail('BUILD_LAB_CAPTURE_INVALID');
        const files = Object.fromEntries(expectedFiles.map(name => [name, Buffer.from(first.files[name])]));
        const report = verifyPilotCapture(files, plan.profile.id, indices);
        const captured = JSON.parse(files[captureName].toString('utf8'));
        for (const [i, name] of selectedFiles.entries()) {
          const repeat = await run('2', indices, { index: indices[i], xml: first.files[name] });
          const expected = { index: indices[i], exact: captured[i].exact, sha256: report.candidates[i].sha256,
            measurements: captured[i].measurements, ...(captured[i].control === undefined ? {} : { control: captured[i].control }) };
          if (!isDeepStrictEqual(repeat.proof, expected)) fail('BUILD_LAB_REIMPORT_MISMATCH');
        }
        const codes = selectedFiles.map(name => deflateSync(files[name]).toString('base64url'));
        if (codes.some(code => !boundedText(code, MAX_CODE_BYTES))) fail('BUILD_LAB_CODE_LIMIT');
        return {
          status: 'REIMPORT_VERIFIED_FIXED_SCOPE', briefId: plan.briefId, ...report,
          components: plan.components, checkpoint: plan.checkpoint, blocked,
          candidates: report.candidates.map((candidate, i) => ({
            ...plan.candidates[indices[i] - 1], ...candidate,
            artifact: { kind: 'poe2-pob-code', id: candidate.sha256, code: codes[i] },
          })),
        };
      } catch (error) {
        if (['INSPECT_CLOSE_UNCONFIRMED', 'POB2_ENGINE_QUARANTINED'].includes(error?.message)) quarantined = true;
        throw error;
      } finally {
        busy = false;
      }
    },
  });
}
