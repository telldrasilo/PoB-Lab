// SPDX-License-Identifier: GPL-3.0-only
// Private fixed-recipe bookkeeping. This is not a worker RPC or a new CI schema.
import {constants,closeSync,fstatSync,openSync,readSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {PUBLIC_CAMPAIGN_FIXTURES,PUBLIC_CAMPAIGN_PINS,createPublicCampaignEnvelope,
 validatePublicCampaignCase} from '../../src/public-ci-receipt.mjs';
import {createPublicEndgameEnvelope,validatePublicEndgameCase} from '../../src/public-endgame-ci-receipt.mjs';
import {isOrdinaryCiFailureCode} from '../../src/local-ci.mjs';

const invalid=()=>{throw Error('POB2_PUBLIC_LINUX_EVIDENCE_UNVERIFIED');};
const stages=new Set(['WORKSPACE','OFFLINE','FETCH_POB','FETCH_JIT','FETCH_UTF','RUNTIME_LUA',
 'BUILD_JIT','BUILD_UTF','RUNTIME_SMOKE','PROJECT_ARCHIVE','BASELINE_ARCHIVE','WORKER_ARCHIVE']);
const uncertain=new Set(['INSPECT_TIMEOUT','INSPECT_CLOSE_UNCONFIRMED']);
const utf8=new TextDecoder('utf-8',{fatal:true});
function profile(kind){
 if(kind==='campaign')return {keys:PUBLIC_CAMPAIGN_FIXTURES.map(f=>f.fixture),
  success:'VERIFIED_PUBLIC_CAMPAIGN_REPEAT_PARTIAL',failure:'POB2_PUBLIC_CHECK_FAILED'};
 if(kind==='endgame')return {keys:['gemling100'],success:'VERIFIED_PUBLIC_ENDGAME_REPEAT_PARTIAL',
  failure:'POB2_PUBLIC_ENDGAME_CHECK_FAILED'};
 invalid();
}
function boundedText(path,max){
 const fd=openSync(path,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0));
 try{
  const before=fstatSync(fd,{bigint:true});
  if(!before.isFile()||before.nlink!==1n||before.size<1n||before.size>BigInt(max))invalid();
  const bytes=Buffer.alloc(max+1);let length=0;
  while(length<bytes.length){const n=readSync(fd,bytes,length,bytes.length-length,length);if(!n)break;length+=n;}
  const after=fstatSync(fd,{bigint:true});
  if(length!==Number(before.size)||['dev','ino','size','mtimeNs','ctimeNs'].some(k=>before[k]!==after[k]))invalid();
  return utf8.decode(bytes.subarray(0,length)).trim();
 }finally{closeSync(fd);}
}
function validatePins(revision,pins){
 if(!/^[a-f0-9]{40}$/.test(revision??'')||!Array.isArray(pins)||pins.length!==3||
  ['pob','jit','utf'].some((k,i)=>pins[i]!==PUBLIC_CAMPAIGN_PINS[k]))invalid();
}
function rowPath(kind,work,key,source){
 if(source==='baseline')return join(work,key+'-baseline-case.json');
 if(source==='case')return join(work,kind==='endgame'?'endgame-case.json':key+'-case.json');
 invalid();
}
export function readPublicLinuxCase(kind,work,key,source,exitCode){
 const p=profile(kind);
 if(!p.keys.includes(key)||!['0','1'].includes(String(exitCode)))invalid();
 const line=boundedText(rowPath(kind,work,key,source),8192),row=JSON.parse(line);
 if(JSON.stringify(row)!==line)invalid();
 if(kind==='campaign')validatePublicCampaignCase(row,key);else validatePublicEndgameCase(row);
 if((String(exitCode)==='0')!==(row.result===p.success))invalid();
 return row;
}
export function publicLinuxCaseClosed(row){
 return row.result!=='FAIL'||!uncertain.has(row.reason);
}
function completedCases(kind,work,count){
 const p=profile(kind);
 if(!Number.isSafeInteger(count)||count<0||count>p.keys.length)invalid();
 return p.keys.slice(0,count).map(key=>{
  const row=readPublicLinuxCase(kind,work,key,'case',boundedText(join(work,key+'-exit'),8));
  // No later preparation may turn uncertain or malformed native evidence
  // into a deterministic bootstrap refusal, or permit its workspace removal.
  if(!publicLinuxCaseClosed(row))invalid();
  return row;
 });
}
function envelope(kind,revision,rows){
 return kind==='campaign'?createPublicCampaignEnvelope(revision,rows):createPublicEndgameEnvelope(revision,rows[0]);
}
export function createPublicLinuxCompletion(kind,work,revision,pins){
 validatePins(revision,pins);const p=profile(kind),rows=completedCases(kind,work,p.keys.length);
 return {envelope:envelope(kind,revision,rows),exitCode:rows.every(row=>row.result===p.success)?0:1};
}
export function createPublicLinuxPreparationFailure(kind,work,revision,pins,stage,exitCode,completed){
 validatePins(revision,pins);const p=profile(kind);
 if(!stages.has(stage)||!isOrdinaryCiFailureCode(exitCode)||completed>=p.keys.length)invalid();
 const rows=completedCases(kind,work,completed);
 for(const fixture of p.keys.slice(completed))rows.push({fixture,result:'FAIL',reason:p.failure,
  component:null,phase:'ENGINE_PHASE_BOOTSTRAP',...(kind==='endgame'?{diagnostic:null}:{})});
 return {envelope:envelope(kind,revision,rows),exitCode:1,
  diagnostic:{result:'POB2_PUBLIC_LINUX_PREPARATION_FAILURE_V1',recipe:kind,stage,
   diagnostic:'PREPARATION_FAILED',exitCode}};
}
function main(args){
 const [action,kind,work,...rest]=args;
 if(action==='case'){
  const [key,source,rc,...extra]=rest;
  if(extra.length)invalid();
  const row=readPublicLinuxCase(kind,work,key,source,rc);
  if(!publicLinuxCaseClosed(row))invalid();
  return 0;
 }
 const [revision,pob,jit,utf,...more]=rest,pins=[pob,jit,utf];
 let result;
 if(action==='complete'&&more.length===0)result=createPublicLinuxCompletion(kind,work,revision,pins);
 else if(action==='prepare'&&more.length===3){
  const [stage,rc,completed]=more;
  if(!/^[1-9][0-9]{0,2}$/.test(rc)||!/^\d$/.test(completed))invalid();
  result=createPublicLinuxPreparationFailure(kind,work,revision,pins,stage,Number(rc),Number(completed));
 }else invalid();
 if(result.diagnostic)console.error(JSON.stringify(result.diagnostic));
 console.log(JSON.stringify(result.envelope));
 return result.exitCode;
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1])){
 try{process.exitCode=main(process.argv.slice(2));}
 catch{console.error('POB2_PUBLIC_LINUX_EVIDENCE_UNVERIFIED');process.exitCode=2;}
}
