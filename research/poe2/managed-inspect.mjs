// SPDX-License-Identifier: GPL-3.0-only
// Research Linux adapter, called only inside the existing trusted isolated CI
// namespace. A trusted supervisor prepares a fresh private source snapshot.
// Neither request nor XML can select executable, argv, environment, file path,
// runtime pins or another game. No production MCP registration.
import {createHash} from 'node:crypto';
import {constants} from 'node:fs';
import {lstat,open,readlink} from 'node:fs/promises';
import {isAbsolute,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {decodeNativeDeclarations,readNativeIdentityRecord,verifyNativeDeclarations} from './native-declarations.mjs';
import {readInspectionRecord,verifyInspectionIdentity} from './inspection-result.mjs';
import {readStructureRecord,readInventoryRecord,verifyInventory} from './structure-result.mjs';
import {runInspectionChild} from './inspect-process.mjs';
import {prepareOperation,verifyOperation,prepareSequence,verifySequence} from './sequence-experiment.mjs';
import {readExperimentOutcome} from './experiment-result.mjs';
import {readCapturedFile,prepareCapturedCandidate,privateEvidenceDigest,MAX_CANDIDATE_BYTES,MAX_EVIDENCE_BYTES} from './candidate-fidelity.mjs';
import {GEMLING} from '../../src/public-endgame-ci-receipt.mjs';
import {readFixedMainSkillProof} from './public-main-skill-proof.mjs';
import {protectedReadFlags,sameFileSnapshot} from '../../src/file-identity.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const err=code=>Error(code);
const namespacePattern=/^net:\[\d+\]$/;
async function assertPrivateWork(work,parentNamespace,outerUid){
 // The existing trusted non-root runner provides its pre-namespace UID.
 // unshare -Urn may map that user to UID 0 INSIDE the new user namespace.
 // Do not mistake namespace-root for host-root, or trust this from an RPC.
 if(process.platform!=='linux'||typeof process.getuid!=='function'||
  !Number.isSafeInteger(outerUid)||outerUid<1||outerUid>4294967294||
  typeof work!=='string'||!isAbsolute(work)||!namespacePattern.test(parentNamespace))
  throw err('INSPECT_ISOLATION_REQUIRED');
 let current,dir,src;
 try{
  current=await readlink('/proc/self/ns/net');
  dir=await lstat(work);
  src=await lstat(join(work,'inspect','src'));
 }catch{throw err('INSPECT_ISOLATION_REQUIRED');}
 if(!namespacePattern.test(current)||current===parentNamespace||!dir.isDirectory()||
  (dir.mode&0o077)!==0||dir.uid!==process.getuid()||!src.isDirectory())
  throw err('INSPECT_ISOLATION_REQUIRED');
}
const regular=s=>s.isFile()&&s.nlink===1n&&(s.mode&0o077n)===0n;
async function stageInput(path,bytes){
 let f;
 try{
  f=await open(path,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
  await f.writeFile(bytes);
  const s=await f.stat({bigint:true});
  if(!regular(s)||s.size!==BigInt(bytes.length))throw err('INSPECT_SOURCE_UNSAFE');
  return s;
 }catch{throw err('INSPECT_SOURCE_UNSAFE');}
 finally{if(f)await f.close();}
}
async function verifyInput(path,before,bytes){
 let f;
 try{
  f=await open(path,protectedReadFlags());
  const start=await f.stat({bigint:true});
  if(!regular(start)||!sameFileSnapshot(before,start)||start.size!==BigInt(bytes.length))
   throw err('INSPECT_SOURCE_CHANGED');
  // Exact bounded read: do not read to EOF from a file that may grow.
  const read=Buffer.alloc(bytes.length+1);
  let n=0;
  while(n<read.length){
   const part=await f.read(read,n,read.length-n,n);
   if(part.bytesRead===0)break;
   n+=part.bytesRead;
  }
  const end=await f.stat({bigint:true});
  const named=await lstat(path,{bigint:true});
  if(n!==bytes.length||!read.subarray(0,n).equals(bytes)||!regular(named)||
   !sameFileSnapshot(start,end)||!sameFileSnapshot(start,named))
   throw err('INSPECT_SOURCE_CHANGED');
 }catch{throw err('INSPECT_SOURCE_CHANGED');}
 finally{if(f)await f.close();}
}
// One-shot per trusted prepared snapshot. Deliberately leaves the fixed input
// to the supervisor for final byte/source invariance and scratch disposal.
// An existing input (even the same bytes) refuses; never overwrite/reuse.
export async function inspectManaged(input,format,environment){
 return managed(input,format,environment,undefined);
}
export async function experimentManaged(input,format,environment,operation){
 if(operation===undefined)throw err('POB2_EXPERIMENT_INVALID');
 return managed(input,format,environment,operation);
}
export async function sequenceManaged(input,format,environment,operations){
 if(!Array.isArray(operations))throw err('POB2_EXPERIMENT_INVALID');
 return managed(input,format,environment,undefined,operations);
}
// Internal synthetic CI only. No candidate bytes/evidence leave the local
// supervisor. Ordinary inspect/experiment/sequence APIs never enable capture.
export async function captureSequenceManaged(input,format,environment,operations){
 if(!Array.isArray(operations))throw err('POB2_EXPERIMENT_INVALID');
 return managed(input,format,environment,undefined,operations,'export');
}
export async function inspectCandidateManaged(input,format,environment){
 return managed(input,format,environment,undefined,undefined,'inspect');
}
async function managed(input,format,{work,parentNamespace,outerUid},operation,sequenceOperations,captureMode){
 const prepared=decodeNativeDeclarations(input,format);
 // Expanded input profiles are inspection-only until inactive-state and
 // mutation invariants pass independent real tests.
 const catalog=prepared.declarations.setCatalog;
 const inspectionOnly=prepared.declarations.primaryAscendancy!=='NONE'||prepared.declarations.attributeChoices.length!==0||
  catalog.specCount!==1||catalog.skillSetIds.length!==1||catalog.itemSetIds.length!==1||
  (prepared.declarations.treeJewels?.length??0)!==0;
 if(inspectionOnly&&(operation!==undefined||sequenceOperations!==undefined||captureMode!==undefined))
  throw err('POB2_EXPERIMENT_INVALID');
 const sequence=sequenceOperations===undefined?null:prepareSequence(prepared.declarations,sequenceOperations);
 const plan=operation===undefined?null:prepareOperation(prepared.declarations,operation);
 const gemOperation=plan?.operation.type==='set_gem_level';
 const equipmentOperation=['equip_inventory_item','add_equip_weapon','add_equip_rare_weapon'].includes(plan?.operation.type);
 const bytes=Buffer.from(prepared.xml,'utf8');
 const sourceSha256=createHash('sha256').update(bytes).digest('hex');
 const fixedGemling=sourceSha256===GEMLING.xmlSha256;
 await assertPrivateWork(work,parentNamespace,outerUid);
 const stage=join(work,'inspect'),cwd=join(stage,'src');
 const source=join(cwd,'pob2-inspect.xml');
 const sourceBefore=await stageInput(source,bytes);
 const candidatePath=join(cwd,'pob2-candidate.xml'),evidencePath=join(cwd,'pob2-candidate-evidence.json');
 const candidateInitial=captureMode==='export'?await stageInput(candidatePath,Buffer.alloc(0)):null;
 const evidenceInitial=captureMode?await stageInput(evidencePath,Buffer.alloc(0)):null;
 const env={
  PATH:'/usr/bin:/bin',HOME:join(work,'home'),TMPDIR:join(work,'tmp'),LC_ALL:'C',CI:'true',
  LUA_PATH:[join(cwd,'?.lua'),join(cwd,'?','init.lua'),join(stage,'runtime','lua','?.lua'),
   join(stage,'runtime','lua','?','init.lua')].join(';'),
  LUA_CPATH:join(work,'modules','?.so'),LUA_INIT:'@'+join(root,'scripts','lua','headless-compat.lua')
 };
 if(fixedGemling)env.POB2_FIXED_MAIN_SKILL_PROOF='1';
 if(plan)env[gemOperation?'POB2_GEM_LEVEL_EXPERIMENT':equipmentOperation?'POB2_EQUIPMENT_EXPERIMENT':'POB2_PASSIVE_EXPERIMENT']=JSON.stringify(plan.wire);
 if(sequence)env.POB2_SEQUENCE_EXPERIMENT=JSON.stringify(sequence.wire);
 if(captureMode)env.POB2_CANDIDATE_CAPTURE=captureMode;
 let stdout;
 try{stdout=await runInspectionChild(join(work,'jit','src','luajit'),
  [join(root,'research','poe2','inspect-once.lua')],{cwd,env});}
 catch(e){
  // A confirmed child failure cannot produce a result. Do not touch an
  // uncertain live process's input; the outer fixed namespace owns cleanup.
  if(e.message!=='INSPECT_CLOSE_UNCONFIRMED')await verifyInput(source,sourceBefore,bytes);
  throw e;
 }
 await verifyInput(source,sourceBefore,bytes);
 const read=(kind,declarations,source=stdout)=>{
  const observation=verifyInspectionIdentity(prepared.expected,readInspectionRecord(source,kind));
  const structure=readStructureRecord(source,kind);
  const native=readNativeIdentityRecord(source,kind);
  const declaredActiveStructure=verifyNativeDeclarations(declarations,observation,structure,native,sourceSha256);
  const inventory=verifyInventory(readInventoryRecord(source,kind),declarations.inventory,structure,native.treeJewels??[]);
  return {game:'poe2',sourceSha256,observation,structure,inventory,setCatalog:native.setCatalog,
   attributeChoices:native.attributeChoices,declaredActiveStructure,
   ...(fixedGemling?{fixedMainSkillProof:readFixedMainSkillProof(source)}:{}),
   ...(native.treeJewels?{treeJewels:native.treeJewels,treeJewelVerification:
     native.treeJewels.some(row=>row[4]==='TIME_LOST_EMERALD_VERY_LARGE')?'SINGLE_TIME_LOST_EMERALD_NUMERIC':
     native.treeJewels.some(row=>row[4]==='HEART_OF_THE_WELL')?'ORDINARY_NUMERIC_AND_HEART_OF_THE_WELL':'ORDINARY_NUMERIC_ONLY'}:{}),
   structuralVerification:'PARTIAL',game1_0:'UNVERIFIED'};
 };
 if(sequence){
  const result=verifySequence(sequence,prepared.declarations,stdout,(source,declarations)=>read('actual',declarations,source));
  if(!captureMode)return result;
  const candidate=await readCapturedFile(candidatePath,candidateInitial,MAX_CANDIDATE_BYTES);
  const evidence=await readCapturedFile(evidencePath,evidenceInitial,MAX_EVIDENCE_BYTES);
  if(result.status==='REJECTED'){
   if(candidate.length||evidence.length)throw err('POB2_CANDIDATE_INVALID');
   return {result,candidate:null};
  }
  const identity=prepareCapturedCandidate(candidate,prepared.expected,sequence.plans.at(-1).expected);
  return {result,candidate:{bytes:candidate,...identity,evidenceSha256:privateEvidenceDigest(evidence)}};
 }
 if(!plan){
  const result=read('actual',prepared.declarations);
  if(!captureMode)return result;
  const evidence=await readCapturedFile(evidencePath,evidenceInitial,MAX_EVIDENCE_BYTES);
  return {result,evidenceSha256:privateEvidenceDigest(evidence)};
 }
 const before=read('expected',prepared.declarations);
 const outcome=readExperimentOutcome(stdout,plan.operation.type);
 const after=read('actual',outcome.status==='APPLIED'?plan.expected:prepared.declarations);
 return verifyOperation(plan,before,after,outcome,stdout);
}
