// SPDX-License-Identifier: GPL-3.0-only
// Fixed synthetic CI entrypoint, no owner data or arbitrary user path.
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {deflateSync} from 'node:zlib';
import {inspectManaged} from './managed-inspect.mjs';
import {readInspectionRecord,verifySyntheticObservation} from './inspection-result.mjs';
import {readStructureRecord,verifySyntheticStructureValue} from './structure-result.mjs';
const [work,parentNamespace,outerUidArg,...extra]=process.argv.slice(2);
const outerUid=Number(outerUidArg);
const safeCodes=new Set(['INVALID_POB2_IMPORT','INSPECT_ISOLATION_REQUIRED','INSPECT_SOURCE_UNSAFE','INSPECT_SOURCE_CHANGED',
 'INSPECT_ENGINE_FAILED','INSPECT_SPAWN_FAILED','INSPECT_TIMEOUT','INSPECT_OUTPUT_LIMIT','INSPECT_CLOSE_UNCONFIRMED',
 'INSPECT_INVALID_UTF8','INSPECT_STREAM_FAILED','SMOKE_RECORD_INVALID','SMOKE_MARKER_COUNT','SMOKE_OUTPUT_LIMIT',
 'SMOKE_REPEAT_MISMATCH','INVALID_SYNTHETIC_XML']);
try{
 if(!work||!parentNamespace||!/^\d+$/.test(outerUidArg??'')||!Number.isSafeInteger(outerUid)||outerUid<1||extra.length)throw Error('INSPECT_ISOLATION_REQUIRED');
 const bytes=await readFile(join(work,'r2-synthetic.xml'));
 const expected=await readFile(join(work,'out1'),'utf8');
 const code=deflateSync(bytes).toString('base64url');
 const result=await inspectManaged(code,'code',{work,parentNamespace,outerUid});
 const verified=verifySyntheticObservation(bytes,readInspectionRecord(expected,'expected'),result.observation);
 if(result.sourceSha256!==verified.sourceSha256)throw Error('SMOKE_REPEAT_MISMATCH');
 verifySyntheticStructureValue(readStructureRecord(expected,'expected'),result.structure);
 // A repeated invocation cannot overwrite the already staged input.
 let refused=false;
 try{await inspectManaged(code,'code',{work,parentNamespace,outerUid});}
 catch(e){refused=e.message==='INSPECT_SOURCE_UNSAFE';}
 if(!refused)throw Error('SMOKE_REPEAT_MISMATCH');
 console.log('POB2_MANAGED_INSPECTION_PASS');
}catch(e){
 // Never emit raw child output, paths, exception stack or supplied XML.
 if(['ENGINE_PHASE_BOOTSTRAP','ENGINE_PHASE_IMPORT','ENGINE_PHASE_EVIDENCE'].includes(e?.phase))
  console.error('POB_CI_PHASE '+e.phase);
 console.error(safeCodes.has(e?.message)?e.message:'BUILD_NOT_READY: INSPECT_FAILED');
 process.exitCode=1;
}
