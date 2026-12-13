// SPDX-License-Identifier: GPL-3.0-only
// Private candidate-only wire for the existing 0.25.0 native worker.
// It neither installs an executor nor changes the historical 64 KiB contracts.
// Both peers must decode before use; identity is equality, never a selector.
import {decodeBuildLabTrial,parseBuildLabWorkerReply} from './build-lab-service.mjs';
import {validPrimaryPlan} from './build-experiment-contract.mjs';
import {parseExperimentReply} from './build-experiment-result.mjs';
import {decodeMigrationXmlDeclarations} from './migration-1_0-profile.mjs';
import {validateMigrationTrialSource,validateMigrationTrialReply} from './migration-1_0-gem.mjs';
import {KNIGHT,PRIMARY,swordSets} from './knight-profile.mjs';
export const MIGRATION_TRIAL_REQUEST_LIMIT=2*1024*1024;
export const MIGRATION_TRIAL_XML_LIMIT=768*1024;
export const MIGRATION_TRIAL_REPLY_LIMIT=1024*1024;
const prefix='POB2_MIGRATION_1_0_EXPECT_V1 ';
export const MIGRATION_FRAME_HEADER_BYTES=prefix.length+40+1+64+1+64+1;
export const MIGRATION_FRAME_LIMIT=MIGRATION_FRAME_HEADER_BYTES+MIGRATION_TRIAL_REQUEST_LIMIT;
const fail=()=>{throw Error('POB2_MIGRATION_WIRE_INVALID');};
const object=o=>o!==null&&typeof o==='object'&&!Array.isArray(o);
const own=(o,k)=>Object.hasOwn(o,k);
const exact=(o,required,optional=[])=>object(o)&&required.every(k=>own(o,k))&&
 Object.keys(o).every(k=>required.includes(k)||optional.includes(k));
function body(bytes){
 if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>MIGRATION_TRIAL_REQUEST_LIMIT)fail();
 let value;
 try{
  value=JSON.parse(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes));
  // The existing adapter emits JSON.stringify. Reject ambiguous duplicates,
  // alternate encodings and trailing bytes rather than pass them to Lua.
  if(!Buffer.from(JSON.stringify(value),'utf8').equals(bytes))fail();
 }catch{fail();}
 if(exact(value,['profileId','witch'])&&value.profileId===PRIMARY.id){decodeBuildLabTrial(Buffer.from(JSON.stringify(value.witch)),true);return value;}
 if(exact(value,['profileId','design'])&&value.profileId===PRIMARY.id&&value.design==='ranger-lightning-arrow-campaign')return value;
 if(exact(value,['profileId','plan'])&&value.profileId===PRIMARY.id&&validPrimaryPlan(value.plan))return value;
 if(exact(value,['design'])&&value.design==='ranger-lightning-arrow-campaign')return value;
 if(!exact(value,['xml','skillId'],['level','support','campaign','export','profileId','sword'])||
  typeof value.xml!=='string'||!value.xml.length||
  Buffer.byteLength(value.xml,'utf8')>MIGRATION_TRIAL_XML_LIMIT||
  Buffer.from(value.xml,'utf8').toString('utf8')!==value.xml||
  typeof value.skillId!=='string'||(!/^[A-Za-z][A-Za-z0-9_]{0,95}$/.test(value.skillId)&&!(value.profileId===PRIMARY.id&&/^name:[A-Za-z0-9 :'.-]{1,96}$/.test(value.skillId))))fail();
 if(own(value,'profileId')&&(![PRIMARY.id,KNIGHT.id].includes(value.profileId)||!own(value,'export')||own(value,'campaign')))fail();
 if(own(value,'sword')&&(value.sword!==true||value.profileId!==PRIMARY.id))fail();
 if(value.profileId===PRIMARY.id&&Object.hasOwn(swordSets,value.skillId)!==Boolean(value.sword))fail();
 if(own(value,'level')&&(!Number.isInteger(value.level)||value.level<1||value.level>20))fail();
 if(own(value,'support')&&(!exact(value.support,['skillId'],['enabled'])||
    value.support.skillId!=='SupportRapidCastingPlayer'||
    (own(value.support,'enabled')&&typeof value.support.enabled!=='boolean')))fail();
 if(own(value,'export')&&typeof value.export!=='boolean')fail();
 if(['level','support','export'].filter(k=>own(value,k)).length>1)fail();
 if(own(value,'campaign')&&(value.campaign!=='act1-unclaimed'||
  value.skillId!=='LightningArrowPlayer'||own(value,'support')||own(value,'export')))fail();
 return value;
}
export function decodeMigrationTrial(bytes){
 const value=body(bytes);
 // Existing strict native declaration and XML scanner, also on the guest.
 try{if(value.plan)decodeMigrationXmlDeclarations(value.plan.input,true);else if(!value.witch)validateMigrationTrialSource(value);}catch{fail();}
 return value;
}
function header(identity){
 if(!object(identity)||typeof identity.projectRevision!=='string'||
    !/^[a-f0-9]{40}$/.test(identity.projectRevision)||
    ['codeDigest','runtimeDigest'].some(k=>typeof identity[k]!=='string'||!/^[a-f0-9]{64}$/.test(identity[k])))fail();
 return Buffer.from(prefix+identity.projectRevision+' '+identity.codeDigest+' '+identity.runtimeDigest+'\n','ascii');
}
export function encodeMigrationFrame(identity,bytes){
 const expected=header(identity);
 // Snapshot before validation; the exact same bytes are framed.
 if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>MIGRATION_TRIAL_REQUEST_LIMIT)fail();
 const snapshot=Buffer.from(bytes);
 decodeMigrationTrial(snapshot);
 return Buffer.concat([expected,snapshot]);
}
export function decodeMigrationFrame(frame,identity){
 if(!Buffer.isBuffer(frame)||frame.length<=MIGRATION_FRAME_HEADER_BYTES||frame.length>MIGRATION_FRAME_LIMIT)fail();
 const snapshot=Buffer.from(frame);
 if(!snapshot.subarray(0,MIGRATION_FRAME_HEADER_BYTES).equals(header(identity)))throw Error('POB2_GUEST_IDENTITY_MISMATCH');
 const bytes=snapshot.subarray(MIGRATION_FRAME_HEADER_BYTES);
 decodeMigrationTrial(bytes);
 return Buffer.from(bytes);
}
// Full native record correlation uses the same source/metric parser as the
// product adapter. A mismatched or malformed response must not be considered
// a completed trustworthy trial. Do not expose raw native exceptions.
export function checkMigrationReply(stdout,request){
 if(typeof stdout!=='string'||!stdout.length||Buffer.byteLength(stdout,'utf8')>MIGRATION_TRIAL_REPLY_LIMIT)fail();
 if(request.witch){parseBuildLabWorkerReply(stdout,request.witch.trial);return;}
 if(request.plan){
  const reply=parseExperimentReply(stdout,Buffer.from(JSON.stringify(request)));
  if(reply.status==='OK'&&(reply.result.scenarios.length!==request.plan.scenarios.length||reply.result.scenarios.some(s=>s.identity.treeVersion!=='1_0'||s.selection.skillId!==request.plan.action.skillId||s.selection.weaponSet!==request.plan.action.weaponSet||s.selection.sourceGroup!==request.plan.action.sourceGroup)||Boolean(reply.result.xml)!==Boolean(request.plan.exportScenario)))fail();
  return;
 }
 validateMigrationTrialReply(stdout,request);
}
