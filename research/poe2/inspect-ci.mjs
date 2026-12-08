// SPDX-License-Identifier: GPL-3.0-only
// Fixed synthetic CI entrypoint, no owner data or arbitrary user path.
import {readFile,writeFile} from 'node:fs/promises';
import {isDeepStrictEqual} from 'node:util';
import {join} from 'node:path';
import {deflateSync} from 'node:zlib';
import {inspectManaged} from './managed-inspect.mjs';
import {readInspectionRecord,verifySyntheticObservation} from './inspection-result.mjs';
import {readStructureRecord,verifySyntheticStructureValue} from './structure-result.mjs';
const [work,parentNamespace,outerUidArg,fixture="r2",...extra]=process.argv.slice(2);
const outerUid=Number(outerUidArg);
const safeCodes=new Set(['POB2_NATIVE_STRUCTURE_UNSUPPORTED','POB2_IMPORT_STRUCTURE_MISMATCH','R2_GEM_READBACK','R2_ITEM_READBACK','R2_MUTATION_RELOAD_MISMATCH','R2_EXPECTED_REJECTION','INVALID_POB2_IMPORT','INSPECT_ISOLATION_REQUIRED','INSPECT_SOURCE_UNSAFE','INSPECT_SOURCE_CHANGED',
 'INSPECT_ENGINE_FAILED','INSPECT_SPAWN_FAILED','INSPECT_TIMEOUT','INSPECT_OUTPUT_LIMIT','INSPECT_CLOSE_UNCONFIRMED',
 'INSPECT_INVALID_UTF8','INSPECT_STREAM_FAILED','SMOKE_RECORD_INVALID','SMOKE_MARKER_COUNT','SMOKE_OUTPUT_LIMIT',
 'SMOKE_REPEAT_MISMATCH','INVALID_SYNTHETIC_XML']);
try{
 if(!work||!parentNamespace||!/^\d+$/.test(outerUidArg??'')||!Number.isSafeInteger(outerUid)||outerUid<1||extra.length||
  !['r2','weak','strong'].includes(fixture))throw Error('INSPECT_ISOLATION_REQUIRED');
 const bytes=await readFile(join(work,fixture==='r2'?'r2-synthetic.xml':'compare-'+fixture+'.xml'));
 const expected=await readFile(join(work,fixture==='r2'?'out1':'compare-'+fixture+'-expected.txt'),'utf8');
 const code=deflateSync(bytes).toString('base64url');
 const result=await inspectManaged(code,'code',{work,parentNamespace,outerUid});
 let verified;
 try{verified=verifySyntheticObservation(bytes,readInspectionRecord(expected,'expected'),result.observation);}
 catch(e){if(e?.message==='SMOKE_REPEAT_MISMATCH')throw Error('R2_MUTATION_RELOAD_MISMATCH');throw e;}
 if(result.sourceSha256!==verified.sourceSha256||result.declaredActiveStructure!=='VERIFIED_NATIVE_ACTIVE_SUBSET')
  throw Error('SMOKE_REPEAT_MISMATCH');
 const expectedStructure=readStructureRecord(expected,'expected');
 if(fixture==='r2')verifySyntheticStructureValue(expectedStructure,result.structure);
 else{
  if(!isDeepStrictEqual(expectedStructure.skillGroups,result.structure.skillGroups))throw Error('R2_GEM_READBACK');
  if(!isDeepStrictEqual(expectedStructure.equipped,result.structure.equipped))throw Error('R2_ITEM_READBACK');
  if(!isDeepStrictEqual(expectedStructure,result.structure))throw Error('SMOKE_REPEAT_MISMATCH');
  const slot=result.structure.equipped.find(e=>e.slot==='Weapon 1');
  if(slot?.base!==(fixture==='weak'?'Felled Greatclub':'Oak Greathammer'))throw Error('R2_ITEM_READBACK');
  if(!result.structure.skillGroups.some(g=>g.gems.some(x=>x.name==='Leap Slam'&&x.level===1&&x.enabled===true)))
   throw Error('R2_GEM_READBACK');
 }
 // A repeated invocation cannot overwrite the already staged input.
 let refused=false;
 try{await inspectManaged(code,'code',{work,parentNamespace,outerUid});}
 catch(e){refused=e.message==='INSPECT_SOURCE_UNSAFE';}
 if(!refused)throw Error('R2_EXPECTED_REJECTION');
 if(fixture!=='r2')await writeFile(join(work,'compare-'+fixture+'-result.json'),JSON.stringify(result),{flag:'wx',mode:0o600});
 console.log('POB2_MANAGED_INSPECTION_PASS');
}catch(e){
 // Never emit raw child output, paths, exception stack or supplied XML.
 if(['ENGINE_PHASE_BOOTSTRAP','ENGINE_PHASE_IMPORT','ENGINE_PHASE_EVIDENCE'].includes(e?.phase))
  console.error('POB_CI_PHASE '+e.phase);
 // Existing dispatcher recognizes exact R2 assertion tokens with ': ' prefix.
 const code=e?.message==='POB2_NATIVE_STRUCTURE_UNSUPPORTED'?'BUILD_NOT_READY: POB2_NATIVE_STRUCTURE_UNSUPPORTED':
  e?.message==='POB2_IMPORT_STRUCTURE_MISMATCH'?'R2_MUTATION_RELOAD_MISMATCH':
  safeCodes.has(e?.message)?e.message:'BUILD_NOT_READY: INSPECT_FAILED';
 console.error('CI assertion: '+code);
 process.exitCode=1;
}
