// SPDX-License-Identifier: GPL-3.0-only
// Operator-only fixed public campaign qualification. Not an enrolled CI
// recipe, MCP tool, arbitrary-input endpoint, or owner-build reader.
import {readFile,rename} from 'node:fs/promises';
import {isAbsolute,join} from 'node:path';
import {CAMPAIGN_KEYS,preparePublicCampaign} from './public-campaign-fixture.mjs';
import {inspectManaged} from './managed-inspect.mjs';
import {verifyCandidateProjection} from './check-import-candidate.mjs';
import {createReadonlyWorkerClient} from './readonly-worker.mjs';
import {runInspectionChild} from './inspect-process.mjs';
import {inspectPreparedArtifact,createReadonlySnapshotSupervisor} from './readonly-snapshot-supervisor.mjs';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual as same} from 'node:util';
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
 // One additional fixed public case verifies actual one-shot Node/Lua
 // process transport. Preserve the existing two full baseline receipts.
 if(key==='oracle25'){
  const isolated=environment('worker');
  const entry=fileURLToPath(new URL('./linux-readonly-worker.mjs',import.meta.url));
  const accepted=await inspectPreparedArtifact(isolated.work);
  const exchange=await createReadonlySnapshotSupervisor({artifactRoot:isolated.work,scratchRoot:work,expectedDigest:accepted.digest,
   stageSnapshot:async(_artifact,dest)=>rename(environment('worker-staged').work,dest),
   // Fixed public qualification only: surrounding offline namespace retains
   // its original responsibility. Production descendant proof is separate.
   execute:async(snapshot,input)=>Buffer.from(await runInspectionChild(process.execPath,
    [entry,parentNamespace,String(outerUid)],{cwd:snapshot,input,env:{
     PATH:'/usr/bin:/bin',HOME:join(snapshot,'home'),TMPDIR:join(snapshot,'tmp'),LC_ALL:'C',CI:'true'
    }}),'utf8')});
  // Preserve the actual bounded failure category in the fixed test rather
  // than replacing preparation/verification errors with client quarantine.
  let supervisorFailure;
  const client=createReadonlyWorkerClient({exchange:async request=>{
   try{return await exchange(request);}catch(e){supervisorFailure=e;throw e;}
  }});
  let projected;
  try{projected=await client(code,'code');}catch(e){throw supervisorFailure??e;}
  requireFixture(projected.sourceSha256===first.sourceSha256&&same(projected.observation,first.observation)&&
   same(projected.structure,first.structure)&&projected.structuralVerification==='PARTIAL');
  requireFixture((await inspectPreparedArtifact(isolated.work)).digest===accepted.digest);
 }
 // These are serialized inputs, not evidence that the conditions apply in
 // combat, and a placeholder is not an explicit enemy-level override.
 console.log(JSON.stringify({...result,declaredScenario}));
}catch(e){
 const component=['TREE','GEM','ITEM','SELECTION','DECLARATION','RECORD'].includes(e?.component)?e.component:null;
 const phase=['ENGINE_PHASE_BOOTSTRAP','ENGINE_PHASE_IMPORT','ENGINE_PHASE_EVIDENCE'].includes(e?.phase)?e.phase:null;
 console.error(JSON.stringify({fixture:fixture?.key??null,result:'FAIL',
  reason:safeErrors.has(e?.message)?e.message:e?.message==='POB2_SNAPSHOT_INVALID'?'INSPECT_SOURCE_UNSAFE':'POB2_PUBLIC_CHECK_FAILED',component,phase}));
 process.exitCode=1;
}
