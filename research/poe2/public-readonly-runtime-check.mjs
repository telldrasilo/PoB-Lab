// SPDX-License-Identifier: GPL-3.0-only
// Fixed public qualification only. Run the composed supervisor from the
// ordinary host, after the separately isolated first/second native trials.
// This is not an installed command, MCP tool or arbitrary-input endpoint.
import {open,lstat,readFile,readdir} from 'node:fs/promises';
import {isAbsolute,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual as same} from 'node:util';
import {protectedReadFlags,sameFileSnapshot} from '../../src/file-identity.mjs';
import {decodeRpcBody} from '../../src/guards.mjs';
import {preparePublicCampaign,CAMPAIGN_KEYS} from './public-campaign-fixture.mjs';
import {preparePublicEndgame} from './public-endgame-result.mjs';
import {createReadonlyWorkerClient,MAX_WORKER_REPLY} from './readonly-worker.mjs';
import {inspectPreparedArtifact} from './readonly-snapshot-supervisor.mjs';
import {createLinuxReadonlyRuntime} from './linux-readonly-runtime.mjs';

const keys=[...CAMPAIGN_KEYS,'gemling100'];
const invalid=()=>Error('INSPECT_SOURCE_UNSAFE');
const exact=(v,fields)=>v&&typeof v==='object'&&!Array.isArray(v)&&
 Object.keys(v).length===fields.length&&fields.every(k=>Object.hasOwn(v,k));
export function verifyReadonlyReference(projected,reference){
 if(!exact(reference,['sourceSha256','observation','structure'])||
  !/^[a-f0-9]{64}$/.test(reference.sourceSha256??'')||
  !reference.observation||typeof reference.observation!=='object'||Array.isArray(reference.observation)||
  !reference.structure||typeof reference.structure!=='object'||Array.isArray(reference.structure))throw invalid();
 if(projected?.sourceSha256!==reference.sourceSha256||projected.structuralVerification!=='PARTIAL'||
  !same(projected.observation,reference.observation)||!same(projected.structure,reference.structure))
  throw Error('INSPECT_SOURCE_CHANGED');
}
async function record(path,max){
 const named=await lstat(path,{bigint:true});
 const ordinary=s=>s.isFile()&&!s.isSymbolicLink()&&s.nlink===1n&&s.size>0n&&s.size<=BigInt(max);
 if(!ordinary(named))throw invalid();
 const file=await open(path,protectedReadFlags());
 try{
  const before=await file.stat({bigint:true});
  if(!ordinary(before)||!sameFileSnapshot(named,before))throw invalid();
  const bytes=Buffer.alloc(max+1);let length=0;
  while(length<bytes.length){const r=await file.read(bytes,length,bytes.length-length,length);if(!r.bytesRead)break;length+=r.bytesRead;}
  const after=await file.stat({bigint:true}),end=await lstat(path,{bigint:true});
  if(length!==Number(before.size)||!ordinary(end)||!sameFileSnapshot(before,after)||!sameFileSnapshot(after,end))throw invalid();
  return decodeRpcBody(bytes.subarray(0,length));
 }finally{await file.close();}
}

async function check(work,key){
 if(process.platform!=='linux'||process.getuid()===0||!isAbsolute(work??'')||!keys.includes(key))
  throw Error('INSPECT_ISOLATION_REQUIRED');
 const reference=await record(join(work,key+'-reference.json'),MAX_WORKER_REPLY);
 // Validate the complete reference before constructing any native runtime.
 verifyReadonlyReference({...reference,structuralVerification:'PARTIAL'},reference);
 const row=await record(join(work,key+'-baseline-case.json'),8192);
 const expectedResult=key==='gemling100'?'VERIFIED_PUBLIC_ENDGAME_REPEAT_PARTIAL':'VERIFIED_PUBLIC_CAMPAIGN_REPEAT_PARTIAL';
 if(row?.fixture!==key||row.result!==expectedResult||row.sourceSha256!==reference.sourceSha256)throw invalid();
 const bytes=await readFile(new URL('./fixtures/public/'+key+'.pob.txt',import.meta.url));
 const {code}=key==='gemling100'?preparePublicEndgame(bytes):preparePublicCampaign(bytes,key);
 const artifactRoot=join(work,key+'-worker'),codeRoot=join(work,'project');
 const scratchRoot=join(work,key+'-scratch'),stateRoot=join(work,key+'-state');
 const accepted=await inspectPreparedArtifact(artifactRoot),acceptedCode=await inspectPreparedArtifact(codeRoot,{profile:'project'});
 const exchange=await createLinuxReadonlyRuntime({artifactRoot,scratchRoot,stateRoot,codeRoot,
  expectedDigest:accepted.digest,expectedCodeDigest:acceptedCode.digest});
 let supervisorFailure;
 const client=createReadonlyWorkerClient({exchange:async request=>{
  try{return await exchange(request);}catch(e){supervisorFailure=e;throw e;}
 }});
 let projected;
 try{projected=await client(code,'code');}catch(e){throw supervisorFailure??e;}
 verifyReadonlyReference(projected,reference);
 if((await inspectPreparedArtifact(artifactRoot)).digest!==accepted.digest||
    (await inspectPreparedArtifact(codeRoot,{profile:'project'})).digest!==acceptedCode.digest||
    (await readdir(scratchRoot)).length||(await readdir(stateRoot)).length)throw Error('INSPECT_SOURCE_CHANGED');
 return row;
}
const safe=new Set(['POB2_PUBLIC_FIXTURE_MISMATCH','POB2_PUBLIC_ENDGAME_FIXTURE_MISMATCH',
 'POB2_NATIVE_STRUCTURE_UNSUPPORTED','POB2_IMPORT_STRUCTURE_MISMATCH','INVALID_POB2_IMPORT',
 'SMOKE_RECORD_INVALID','SMOKE_MARKER_COUNT','SMOKE_REPEAT_MISMATCH','SMOKE_OUTPUT_LIMIT',
 'R2_ITEM_READBACK','INSPECT_ISOLATION_REQUIRED','INSPECT_SOURCE_UNSAFE','INSPECT_SOURCE_CHANGED',
 'INSPECT_ENGINE_FAILED','INSPECT_SPAWN_FAILED','INSPECT_TIMEOUT','INSPECT_OUTPUT_LIMIT',
 'INSPECT_CLOSE_UNCONFIRMED','INSPECT_INVALID_UTF8','INSPECT_STREAM_FAILED']);
export function readonlyPublicFailure(key,e){
 const endgame=key==='gemling100';
 const reason=safe.has(e?.message)?e.message:
  ['POB2_SNAPSHOT_INVALID','POB2_CODE_RELEASE_INVALID'].includes(e?.message)?'INSPECT_SOURCE_UNSAFE':
  ['POB2_SYSTEM_TOOL_UNVERIFIED','POB2_SANDBOX_CONFIG_INVALID'].includes(e?.message)?'INSPECT_ISOLATION_REQUIRED':
  endgame?'POB2_PUBLIC_ENDGAME_CHECK_FAILED':'POB2_PUBLIC_CHECK_FAILED';
 const component=['TREE','GEM','ITEM','SELECTION','DECLARATION','RECORD'].includes(e?.component)?e.component:null;
 const phase=['ENGINE_PHASE_BOOTSTRAP','ENGINE_PHASE_IMPORT','ENGINE_PHASE_EVIDENCE'].includes(e?.phase)?e.phase:null;
 const diagnostic=['R2_ITEM_READBACK','R2_ITEM_SLOT','R2_ITEM_CALC_SLOT','R2_ITEM_IDENTITY','R2_ITEM_MOD_PARSE'].includes(e?.diagnostic)?e.diagnostic:null;
 return {fixture:keys.includes(key)?key:null,result:'FAIL',reason,component,phase,...(endgame?{diagnostic}:{})};
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1])){
 const [work,key,...extra]=process.argv.slice(2);
 try{
  if(extra.length)throw Error('INSPECT_ISOLATION_REQUIRED');
  console.log(JSON.stringify(await check(work,key)));
 }catch(e){
  console.error(JSON.stringify(readonlyPublicFailure(key,e)));
  process.exitCode=1;
 }
}
