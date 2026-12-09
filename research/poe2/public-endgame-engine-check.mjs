// SPDX-License-Identifier: GPL-3.0-only
// Fixed one-public-endgame check; never registered as a direct MCP tool.
// Run only within the approved dedicated offline CI environment.
import {readFile} from 'node:fs/promises';
import {isAbsolute,join} from 'node:path';
import {preparePublicEndgame,verifyPublicEndgameRepeat,GEMLING} from './public-endgame-result.mjs';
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
import {verifyAcceptedEndgameBaseline} from './public-main-skill-proof.mjs';
const [work,parentNamespace,outerUidArg,...extra]=process.argv.slice(2);
const outerUid=Number(outerUidArg);
const safe=new Set(['POB2_PUBLIC_ENDGAME_FIXTURE_MISMATCH','POB2_PUBLIC_ENDGAME_REPEAT_MISMATCH',
 'POB2_NATIVE_STRUCTURE_UNSUPPORTED','POB2_IMPORT_STRUCTURE_MISMATCH','INVALID_POB2_IMPORT',
 'SMOKE_RECORD_INVALID','SMOKE_MARKER_COUNT','SMOKE_REPEAT_MISMATCH','SMOKE_OUTPUT_LIMIT',
 'R2_ITEM_READBACK','INSPECT_ISOLATION_REQUIRED','INSPECT_SOURCE_UNSAFE','INSPECT_SOURCE_CHANGED',
 'INSPECT_ENGINE_FAILED','INSPECT_SPAWN_FAILED','INSPECT_TIMEOUT','INSPECT_OUTPUT_LIMIT',
 'INSPECT_CLOSE_UNCONFIRMED','INSPECT_INVALID_UTF8','INSPECT_STREAM_FAILED']);
try{
 if(!work||!isAbsolute(work)||!/^net:\[\d+\]$/.test(parentNamespace??'')||
  !/^\d+$/.test(outerUidArg??'')||!Number.isSafeInteger(outerUid)||outerUid<1||extra.length)
  throw Error('INSPECT_ISOLATION_REQUIRED');
 const path=new URL('./fixtures/public/gemling100.pob.txt',import.meta.url);
 const bytes=await readFile(path),prepared=preparePublicEndgame(bytes);
 const environment=trial=>({work:join(work,GEMLING.key+'-'+trial),parentNamespace,outerUid});
 const first=await inspectThroughCandidate(prepared.code,environment('first'));
 const second=await inspectThroughCandidate(prepared.code,environment('second'));
 for(const trial of ['first','second']){
  if(!(await readFile(join(environment(trial).work,'inspect','src','pob2-inspect.xml'))).equals(Buffer.from(prepared.xml,'utf8')))
   throw Error('INSPECT_SOURCE_CHANGED');
 }
 if(!(await readFile(path)).equals(bytes))throw Error('INSPECT_SOURCE_CHANGED');
 if(!first.fixedMainSkillProof||!second.fixedMainSkillProof)
  throw Object.assign(Error('POB2_PUBLIC_ENDGAME_REPEAT_MISMATCH'),{component:'GEM'});
 const result=verifyPublicEndgameRepeat(prepared,first,second);
 const baseline=JSON.parse(await readFile(new URL('./fixtures/public/gemling100.baseline.json',import.meta.url),'utf8'));
 console.log(JSON.stringify(verifyAcceptedEndgameBaseline(result,baseline)));
}catch(e){
 const component=['TREE','GEM','ITEM','SELECTION','DECLARATION','RECORD'].includes(e?.component)?e.component:null;
 const phase=['ENGINE_PHASE_BOOTSTRAP','ENGINE_PHASE_IMPORT','ENGINE_PHASE_EVIDENCE'].includes(e?.phase)?e.phase:null;
 const diagnostic=['R2_ITEM_READBACK','R2_ITEM_SLOT','R2_ITEM_CALC_SLOT','R2_ITEM_IDENTITY','R2_ITEM_MOD_PARSE'].includes(e?.diagnostic)?e.diagnostic:null;
 console.error(JSON.stringify({fixture:GEMLING.key,result:'FAIL',reason:safe.has(e?.message)?e.message:'POB2_PUBLIC_ENDGAME_CHECK_FAILED',component,phase,diagnostic}));
 process.exitCode=1;
}
