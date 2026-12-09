// SPDX-License-Identifier: GPL-3.0-only
// Operator-only fixed public campaign qualification. Not an enrolled CI
// recipe, MCP tool, arbitrary-input endpoint, or owner-build reader.
import {readFile,writeFile} from 'node:fs/promises';
import {isAbsolute,join} from 'node:path';
import {CAMPAIGN_KEYS,preparePublicCampaign} from './public-campaign-fixture.mjs';
import {inspectManaged} from './managed-inspect.mjs';
import {verifyCandidateProjection} from './check-import-candidate.mjs';
import {MAX_WORKER_REPLY} from './readonly-worker.mjs';
const inspectThroughCandidate=(input,environment)=>verifyCandidateProjection(input,(code,format)=>inspectManaged(code,format,environment));
import {verifyPublicCampaignRepeat} from './public-campaign-result.mjs';
const [work,parentNamespace,outerUidArg,key,...extra]=process.argv.slice(2);
const outerUid=Number(outerUidArg),fixture=CAMPAIGN_KEYS.includes(key)?{key}:null;
const requireFixture=ok=>{if(!ok)throw Error('POB2_PUBLIC_FIXTURE_MISMATCH');};
const safeErrors=new Set(['POB2_PUBLIC_FIXTURE_MISMATCH','POB2_PUBLIC_REPEAT_MISMATCH',
 'POB2_NATIVE_STRUCTURE_UNSUPPORTED','POB2_IMPORT_STRUCTURE_MISMATCH','INVALID_POB2_IMPORT',
 'SMOKE_RECORD_INVALID','SMOKE_MARKER_COUNT','SMOKE_REPEAT_MISMATCH','SMOKE_OUTPUT_LIMIT',
 'R2_ITEM_READBACK','INSPECT_ISOLATION_REQUIRED','INSPECT_SOURCE_UNSAFE','INSPECT_SOURCE_CHANGED',
 'INSPECT_ENGINE_FAILED','INSPECT_SPAWN_FAILED','INSPECT_TIMEOUT','INSPECT_OUTPUT_LIMIT',
 'INSPECT_CLOSE_UNCONFIRMED','INSPECT_INVALID_UTF8','INSPECT_STREAM_FAILED']);
try{
 if(!work||!isAbsolute(work)||!/^net:\[\d+\]$/.test(parentNamespace??'')||
  !/^\d+$/.test(outerUidArg??'')||!Number.isSafeInteger(outerUid)||outerUid<1||extra.length||!fixture)
  throw Error('INSPECT_ISOLATION_REQUIRED');
 // Fixed tracked filenames, not caller paths. Check the original encyclopedia
 // Git blob and manifest SHA before giving a payload to the native engine.
 const path=new URL('./fixtures/public/'+fixture.key+'.pob.txt',import.meta.url);
 const bytes=await readFile(path);
 const {code,xml,fixture:prepared,declaredScenario}=preparePublicCampaign(bytes,key);
 const environment=trial=>({work:join(work,fixture.key+'-'+trial),parentNamespace,outerUid});
 const first=await inspectThroughCandidate(code,environment('first'));
 const second=await inspectThroughCandidate(code,environment('second'));
 const expectedBytes=Buffer.from(xml,'utf8');
 for(const trial of ['first','second']){
  requireFixture((await readFile(join(environment(trial).work,'inspect','src','pob2-inspect.xml'))).equals(expectedBytes));
 }
 requireFixture((await readFile(path)).equals(bytes));
 const result=verifyPublicCampaignRepeat(prepared,first,second);
 // Keep the full native comparison reference inside this private fixed CI
 // workspace. The production-style supervisor is then launched from the
 // ordinary host, outside this legacy offline namespace. No owner data.
 const reference=Buffer.from(JSON.stringify({sourceSha256:first.sourceSha256,
  observation:first.observation,structure:first.structure}));
 requireFixture(reference.length<=MAX_WORKER_REPLY);
 await writeFile(join(work,key+'-reference.json'),reference,{flag:'wx',mode:0o600});
 // These are serialized inputs, not evidence that the conditions apply in
 // combat, and a placeholder is not an explicit enemy-level override.
 console.log(JSON.stringify({...result,declaredScenario}));
}catch(e){
 const component=['TREE','GEM','ITEM','SELECTION','DECLARATION','RECORD'].includes(e?.component)?e.component:null;
 const phase=['ENGINE_PHASE_BOOTSTRAP','ENGINE_PHASE_IMPORT','ENGINE_PHASE_EVIDENCE'].includes(e?.phase)?e.phase:null;
 console.error(JSON.stringify({fixture:fixture?.key??null,result:'FAIL',
  reason:safeErrors.has(e?.message)?e.message:['POB2_SNAPSHOT_INVALID','POB2_CODE_RELEASE_INVALID'].includes(e?.message)?
   'INSPECT_SOURCE_UNSAFE':e?.message==='POB2_SANDBOX_CONFIG_INVALID'?'INSPECT_ISOLATION_REQUIRED':'POB2_PUBLIC_CHECK_FAILED',component,phase}));
 process.exitCode=1;
}
