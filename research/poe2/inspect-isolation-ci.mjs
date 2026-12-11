// SPDX-License-Identifier: GPL-3.0-only
// Fixed synthetic R3 supervisor. No caller-supplied build or operation.
import {lstat,open,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {isAbsolute,join} from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {deflateSync} from 'node:zlib';
import {captureSequenceManaged,inspectCandidateManaged} from './managed-inspect.mjs';
import {verifyCandidateReimport,MAX_CANDIDATE_BYTES,MAX_EVIDENCE_BYTES} from './candidate-fidelity.mjs';
import {protectedReadFlags,sameFileSnapshot} from '../../src/file-identity.mjs';

const [work,parentNamespace,outerUidArg,phase,...extra]=process.argv.slice(2);
const outerUid=Number(outerUidArg);
const requireMatch=ok=>{if(!ok)throw Error('R2_MUTATION_RELOAD_MISMATCH');};
const requireRefusal=ok=>{if(!ok)throw Error('R2_EXPECTED_REJECTION');};
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
try{
 if(!work||!isAbsolute(work)||!/^net:\[\d+\]$/.test(parentNamespace??'')||
  !/^\d+$/.test(outerUidArg??'')||!Number.isSafeInteger(outerUid)||outerUid<1||
  !['capture','reload'].includes(phase)||extra.length)
  throw Error('INSPECT_ISOLATION_REQUIRED');
 const environment=name=>({work:join(work,'parallel-'+name),parentNamespace,outerUid});
 const staged=(name,file)=>readFile(join(environment(name).work,'inspect','src',file));
 const original=await readFile(join(work,'r2-synthetic.xml'));
 const code=deflateSync(original).toString('base64url');
 const expected=JSON.parse(await readFile(join(work,'candidate-sequence-apply-expected.json'),'utf8'));
 const candidatePath=join(work,'parallel-candidate.xml');
 const referencePath=join(work,'parallel-reference.json');
 const privateRead=async(path,max)=>{
  const file=await open(path,protectedReadFlags());
  try{
   const before=await file.stat({bigint:true});
   requireMatch(before.isFile()&&before.nlink===1n&&before.uid===BigInt(process.getuid())&&
    (before.mode&0o077n)===0n&&before.size>0n&&before.size<=BigInt(max));
   const bytes=Buffer.alloc(Number(before.size)+1);let length=0;
   while(length<bytes.length){
    const part=await file.read(bytes,length,bytes.length-length,length);
    if(!part.bytesRead)break;
    length+=part.bytesRead;
   }
   requireMatch(length===Number(before.size)&&sameFileSnapshot(before,await file.stat({bigint:true}))&&
    sameFileSnapshot(before,await lstat(path,{bigint:true})));
   return bytes.subarray(0,length);
  }finally{await file.close();}
 };
 const privateWrite=async(path,bytes,max)=>{
  requireMatch(bytes.length>0&&bytes.length<=max);
  await writeFile(path,bytes,{flag:'wx',mode:0o600});
  requireMatch((await privateRead(path,max)).equals(bytes));
 };
 if(phase==='capture'){
 const allocate={type:'allocate_passive',nodeId:18845};
 const gem={type:'set_gem_level',groupIndex:1,gemIndex:1,effectId:'SparkPlayer',expectedLevel:2,level:3};
 const operations=[allocate,gem];
 // Two attempts to use the same one-shot snapshot must yield precisely one
 // accepted writer. In parallel a different private snapshot runs a sequence
 // that refuses after the first actual mutation.
 const outcomes=await Promise.allSettled([
  captureSequenceManaged(code,'code',environment('accepted'),operations),
  captureSequenceManaged(code,'code',environment('accepted'),operations),
  captureSequenceManaged(code,'code',environment('refused'),[allocate,{...gem,level:20}])
 ]);
 const contenders=outcomes.slice(0,2);
 const winners=contenders.filter(x=>x.status==='fulfilled');
 const losers=contenders.filter(x=>x.status==='rejected');
 requireRefusal(winners.length===1&&losers.length===1&&losers[0].reason?.message==='INSPECT_SOURCE_UNSAFE');
 requireRefusal(outcomes[2].status==='fulfilled');
 const accepted=winners[0].value,refused=outcomes[2].value;
 const {result,candidate}=accepted;
 requireMatch(result.status==='APPLIED'&&isDeepStrictEqual(result,expected.result)&&
  candidate&&candidate.sha256===sha256(candidate.bytes)&&
  candidate.evidenceSha256===expected.evidenceSha256);
 requireRefusal(refused.candidate===null&&refused.result.status==='REJECTED'&&
  refused.result.failedStep===2&&refused.result.reason==='R2_GEM_REQUIREMENT'&&
  refused.result.appliedStepsBeforeRefusal===1&&refused.result.steps.length===0&&
  refused.result.after===null&&refused.result.comparison===null&&
  refused.result.candidatePersistence==='NOT_PERFORMED'&&
  isDeepStrictEqual(refused.result.baseline,result.baseline));
 requireMatch((await staged('accepted','pob2-inspect.xml')).equals(original)&&
  (await staged('refused','pob2-inspect.xml')).equals(original)&&
  (await staged('accepted','pob2-candidate.xml')).equals(candidate.bytes)&&
  sha256(await staged('accepted','pob2-candidate-evidence.json'))===candidate.evidenceSha256);
 requireRefusal((await staged('refused','pob2-candidate.xml')).length===0&&
  (await staged('refused','pob2-candidate-evidence.json')).length===0);
 await privateWrite(candidatePath,candidate.bytes,MAX_CANDIDATE_BYTES);
 await privateWrite(referencePath,Buffer.from(JSON.stringify({schema:'POB2_R3_CAPTURE_V1',
  result,candidateSha256:candidate.sha256,evidenceSha256:candidate.evidenceSha256,
  originalSha256:sha256(original)})),MAX_EVIDENCE_BYTES);
 console.log('POB2_MANAGED_PARALLEL_CAPTURE_READY');
 }else{
 const bytes=await privateRead(candidatePath,MAX_CANDIDATE_BYTES);
 const reference=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await privateRead(referencePath,MAX_EVIDENCE_BYTES)));
 requireMatch(reference.schema==='POB2_R3_CAPTURE_V1'&&reference.originalSha256===sha256(original)&&
  reference.candidateSha256===sha256(bytes)&&reference.evidenceSha256===expected.evidenceSha256&&
  isDeepStrictEqual(reference.result,expected.result));
 // A new engine and a separately archived workspace must load the actual
 // concurrent winner, not the previously accepted sequential candidate.
 const reloaded=await inspectCandidateManaged(deflateSync(bytes).toString('base64url'),
  'code',environment('reload'));
 const proof=verifyCandidateReimport(reference,reloaded.result,reloaded.evidenceSha256);
 requireMatch(proof.independentReimport==='VERIFIED_SYNTHETIC_LINUX_SUBSET'&&
  proof.candidatePersistence==='NOT_PERFORMED'&&
  (await staged('reload','pob2-inspect.xml')).equals(bytes)&&
  (await readFile(join(work,'r2-synthetic.xml'))).equals(original));
 console.log('POB2_MANAGED_PARALLEL_ISOLATION_PASS');
 }
}catch(e){
 // Fixed diagnostics only; never emit the candidate or child output.
 const safe=new Set(['R2_MUTATION_RELOAD_MISMATCH','R2_EXPECTED_REJECTION','INSPECT_ISOLATION_REQUIRED']);
 console.error('CI assertion: '+(safe.has(e?.message)?e.message:'R2_MUTATION_RELOAD_MISMATCH'));
 process.exitCode=1;
}
