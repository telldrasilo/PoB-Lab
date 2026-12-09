// SPDX-License-Identifier: GPL-3.0-only
// Operator-only fixed public campaign qualification. Not an enrolled CI
// recipe, MCP tool, arbitrary-input endpoint, or owner-build reader.
import {readFile} from 'node:fs/promises';
import {isAbsolute,join} from 'node:path';
import {CAMPAIGN_KEYS,preparePublicCampaign} from './public-campaign-fixture.mjs';
import {inspectManaged} from './managed-inspect.mjs';
import {createPoe2ImportAdapter} from './import-adapter.mjs';
import {isDeepStrictEqual} from 'node:util';
// Exercise the candidate against the same actual fixed native observation;
// retain every existing full receipt and independent repeat assertion.
async function inspectThroughCandidate(input,environment){
 let native,error;
 const adapter=createPoe2ImportAdapter({inspect:async(code,format)=>{
  try{return native=await inspectManaged(code,format,environment);}
  catch(e){error=e;throw e;}
 }});
 let projected;
 try{projected=await adapter(input,'code');}catch(e){throw error??e;}
 if(projected.sourceSha256!==native.sourceSha256||!isDeepStrictEqual(projected.observation,native.observation))throw Error('POB2_IMPORT_FAILED');
 return native;
}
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
 // These are serialized inputs, not evidence that the conditions apply in
 // combat, and a placeholder is not an explicit enemy-level override.
 console.log(JSON.stringify({...result,declaredScenario}));
}catch(e){
 const component=['TREE','GEM','ITEM','SELECTION','DECLARATION','RECORD'].includes(e?.component)?e.component:null;
 const phase=['ENGINE_PHASE_BOOTSTRAP','ENGINE_PHASE_IMPORT','ENGINE_PHASE_EVIDENCE'].includes(e?.phase)?e.phase:null;
 console.error(JSON.stringify({fixture:fixture?.key??null,result:'FAIL',
  reason:safeErrors.has(e?.message)?e.message:'POB2_PUBLIC_CHECK_FAILED',component,phase}));
 process.exitCode=1;
}
