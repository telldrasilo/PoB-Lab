// SPDX-License-Identifier: GPL-3.0-only
// Owner-local helper for Connect-PobVmCi.ps1, never an MCP entry point.
// Strictly read-only. The PowerShell parent owns discovery, native locks and
// the sole atomic config publication, so an orphaned helper cannot enroll.
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {lstatSync,openSync,fstatSync,readSync,closeSync} from 'node:fs';
import {dirname,join,resolve,relative,sep,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {ordinaryVmCiParents,ordinaryVmCiPath,pinVmCiGit,readVmCiBinding,samePath,validateVmCiBinding,VM_CI_REF} from '../../src/vm-ci-files.mjs';
import {protectedReadFlags,sameFileIdentity,sameFileSnapshot} from '../../src/file-identity.mjs';
import {assertPrivateDirectory,assertPrivateFile} from '../../src/private-directory.mjs';
import {readVmCiSourceState} from '../../src/vm-ci-reader.mjs';
import {createVmCiGit,inspectVmCiSource} from '../../src/vm-ci-sync.mjs';
import {assertLifecycleQueueIdle} from '../../src/local-ci-admission.mjs';

const fail=code=>{throw Error(code);};
const check=(ok,code='VM_CI_ENROLLMENT_UNVERIFIED')=>{if(!ok)fail(code);};
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const exact=(v,keys)=>object(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const sha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const configKeys=['version','registrationId','sourceRoot','gitExecutable','gitSha256','autoSync'];
const configOnly=value=>Object.fromEntries(configKeys.map(key=>[key,value[key]]));
const inside=(path,root)=>{const r=relative(root,path);return r===''||(r!=='..'&&!r.startsWith('..'+sep)&&!isAbsolute(r));};

function smallFile(path,limit=65536){
  ordinaryVmCiParents(dirname(path));const before=ordinaryVmCiPath(path);
  check(before.size>0n&&before.size<=BigInt(limit));
  let fd;
  try{
    fd=openSync(path,protectedReadFlags());const opened=fstatSync(fd,{bigint:true});
    check(sameFileSnapshot(before,opened));
    const bytes=Buffer.alloc(Number(opened.size)+1);let count=0;
    while(count<bytes.length){const got=readSync(fd,bytes,count,bytes.length-count,count);if(!got)break;count+=got;}
    check(count===Number(opened.size)&&sameFileSnapshot(opened,fstatSync(fd,{bigint:true}))&&sameFileSnapshot(opened,ordinaryVmCiPath(path)));
    return bytes.subarray(0,count);
  }finally{if(fd!==undefined)closeSync(fd);}
}
function jsonFile(path){return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(smallFile(path)));}
function dbIdentity(path){
  ordinaryVmCiParents(dirname(path));const identity=ordinaryVmCiPath(path);
  check(identity.size>0n&&identity.size<=256n*1024n*1024n,'VM_CI_DB_UNAVAILABLE');
  for(const suffix of ['-journal','-wal','-shm']){
    try{ordinaryVmCiPath(path+suffix);}catch(e){if(e.code!=='ENOENT')throw e;}
  }
  return identity;
}

// Select only the fixed PoB source/ref; never enumerate or return foreign rows.
export function findVmCiEnrollment(db,{sourceRoot,gitExecutable,gitSha256,autoSync},sourceRevision){
  const rows=db.prepare('SELECT id FROM repos WHERE root=? COLLATE NOCASE AND ref=? AND enabled=1 LIMIT 2').all(sourceRoot,VM_CI_REF);
  check(rows.length===1&&uuid(rows[0].id),'VM_CI_REGISTRATION_MISMATCH');
  const binding=validateVmCiBinding({version:1,registrationId:rows[0].id,sourceRoot,gitExecutable,gitSha256,autoSync});
  const state=readVmCiSourceState(db,binding);
  check(state.enabled&&!state.active&&state.invalidCount===0,'VM_CI_POB_BUSY');
  check(sha(sourceRevision)&&state.head===sourceRevision,'VM_CI_SOURCE_NOT_OBSERVED');
  return configOnly(binding);
}

export async function checkVmCiEnrollment({dbPath,stateRoot,runtimeRoot,sourceRoot,gitExecutable,gitSha256,autoSync=false}){
  check(typeof autoSync==='boolean'&&![runtimeRoot,stateRoot].some(root=>inside(sourceRoot,root)||inside(root,sourceRoot)),'VM_CI_SOURCE_UNVERIFIED');
  ordinaryVmCiParents(stateRoot);await assertPrivateDirectory(stateRoot);
  const git=createVmCiGit({sourceRoot,gitExecutable,verifyGit:pinVmCiGit(gitExecutable,gitSha256)});
  const sourceRevision=inspectVmCiSource({sourceRoot},git);
  const identity=dbIdentity(dbPath);const db=new DatabaseSync(dbPath,{readOnly:true});
  let config;
  try{
    db.exec('BEGIN');
    config=findVmCiEnrollment(db,{sourceRoot,gitExecutable,gitSha256,autoSync},sourceRevision);
    check(sameFileIdentity(identity,dbIdentity(dbPath)),'VM_CI_DB_UNAVAILABLE');
  }finally{db.close();}
  const present=await readVmCiBinding(stateRoot);
  check(!present||isDeepStrictEqual(configOnly(present),config),'VM_CI_CONFIG_EXISTS');
  check(inspectVmCiSource({sourceRoot},git)===sourceRevision,'VM_CI_SOURCE_CHANGED');
  return {config,sourceRevision,configStatus:present?'IDENTICAL':'ABSENT'};
}

export async function assertVmCiEnrollmentStopped(stateRoot){
  ordinaryVmCiParents(stateRoot);await assertPrivateDirectory(stateRoot);
  const marker=join(stateRoot,'managed-lifecycle.enabled');await assertPrivateFile(marker);
  check(smallFile(marker,32).equals(Buffer.from('pob-managed-v1\n')),'VM_CI_MANAGED_GATEWAY_REQUIRED');
  try{lstatSync(join(stateRoot,'ci-admission.epoch'));fail('VM_CI_GATEWAY_NOT_STOPPED');}
  catch(e){if(e.code!=='ENOENT')throw e;}
  const receipt=join(stateRoot,'last-update.json');
  let u;
  try{await assertPrivateFile(receipt);u=jsonFile(receipt);}catch(e){
    // The ACL helper deliberately masks ENOENT on Windows. Detect absence
    // separately; an existing unreadable record must still fail closed.
    try{lstatSync(receipt);}catch(missing){if(missing.code==='ENOENT')u=null;else throw missing;}
    if(u!==null)throw e;
  }
  if(u!==null){
    check(exact(u,['version','attempt_id','previous_sha','target_sha','actual_sha','started_at','finished_at','stage','status','rollback','readiness','reason','tests','protected_unchanged'])&&
      u.version===1&&/^[a-f0-9]{32}$/.test(u.attempt_id)&&sha(u.previous_sha)&&sha(u.target_sha)&&
      (u.actual_sha===null||sha(u.actual_sha))&&['PREFLIGHT','STOP','CHECKOUT','TESTS','START','COMPLETE'].includes(u.stage)&&
      ['IN_PROGRESS','OFFLINE_PASS','FAILED','DEFERRED','RECOVERY_REQUIRED'].includes(u.status)&&
      ['NOT_RUN','NOT_NEEDED','RESTORED','FAILED'].includes(u.rollback)&&['NOT_RUN','STOPPED','LOCAL_READY','TRANSPORT_STARTED'].includes(u.readiness)&&
      ['NOT_RUN','PASS','FAIL'].includes(u.protected_unchanged)&&(u.status==='IN_PROGRESS')===(u.finished_at===null),'VM_CI_UPDATE_UNVERIFIED');
    check(!['IN_PROGRESS','RECOVERY_REQUIRED'].includes(u.status),'VM_CI_UPDATE_RECOVERY_REQUIRED');
  }
  const path=join(stateRoot,'ci.sqlite'),identity=dbIdentity(path);await assertPrivateFile(path);
  const db=new DatabaseSync(path,{readOnly:true});
  try{assertLifecycleQueueIdle(db);check(sameFileIdentity(identity,dbIdentity(path)));}finally{db.close();}
}

function verifyNativeDescriptor(d){
  check(exact(d,['releaseRevision','releaseSha256','bindingsSha256','controllerSha256','nodeSha256','gitSha256','launcherSha256','ownerSid','sourceRoot','autoSync','expectedFingerprint'])&&
    sha(d.releaseRevision)&&['releaseSha256','bindingsSha256','controllerSha256','nodeSha256','gitSha256','launcherSha256'].every(k=>digest(d[k]))&&
    /^S-1-5-21-[0-9-]+$/.test(d.ownerSid)&&typeof d.autoSync==='boolean'&&
    (d.expectedFingerprint===null||digest(d.expectedFingerprint)));
  const releaseRoot='C:\\Program Files\\VM-CI\\'+d.releaseRevision;
  const bytes=smallFile(join(releaseRoot,'release.json'));
  check(hash(bytes)===d.releaseSha256,'VM_CI_RELEASE_CHANGED');
  const release=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  const launcher=join(process.env.LOCALAPPDATA,'McpLaunchers','PoB-Lab-Managed','ManagedPoBLauncher.ps1');
  check(release.owner===d.ownerSid&&release.revision===d.releaseRevision&&sha(release.adapter)&&
    object(release.files)&&release.node?.toLowerCase()===d.nodeSha256&&release.git?.toLowerCase()===d.gitSha256&&
    samePath(release.pob?.path,launcher)&&release.pob?.hash?.toLowerCase()===d.launcherSha256);
  const bindingBytes=smallFile(join(releaseRoot,'bindings.json'));
  check(hash(bindingBytes)===d.bindingsSha256&&release.files['bindings.json']?.toLowerCase()===d.bindingsSha256,'VM_CI_RELEASE_CHANGED');
  const bindings=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bindingBytes));
  check(Array.isArray(bindings)&&bindings.length>0&&bindings.length<=32);
  const selected=bindings.filter(b=>b?.project==='pob'&&b.ref===VM_CI_REF);
  check(selected.length===1&&exact(selected[0],['project','path','ref'])&&samePath(selected[0].path,d.sourceRoot),'VM_CI_BINDING_UNVERIFIED');
  const entry='platform/local-ci/VM-CI.ps1';
  check(release.files[entry]?.toLowerCase()===d.controllerSha256&&hash(smallFile(join(releaseRoot,entry),1048576))===d.controllerSha256,'VM_CI_RELEASE_CHANGED');
  check(hash(smallFile(launcher,1048576))===d.launcherSha256,'VM_CI_LAUNCHER_CHANGED');
  check(samePath(process.execPath,'C:\\Program Files\\nodejs\\node.exe')&&hash(smallFile(process.execPath,128*1024*1024))===d.nodeSha256,'VM_CI_NODE_UNVERIFIED');
  const options={sourceRoot:d.sourceRoot,gitExecutable:'C:\\Program Files\\Git\\cmd\\git.exe',gitSha256:d.gitSha256,
    autoSync:d.autoSync,stateRoot:join(process.env.LOCALAPPDATA,'PoB-CI-Host'),runtimeRoot:'D:\\PoB-Lab-Git',dbPath:'C:\\ProgramData\\VM-CI\\queue.sqlite'};
  return options;
}
const fingerprint=(d,result)=>hash(JSON.stringify({...d,expectedFingerprint:null,config:result.config,sourceRevision:result.sourceRevision}));

async function main(){
  try{
    check(process.platform==='win32'&&process.argv.length===3&&['Check','Prepare'].includes(process.argv[2])&&typeof process.env.LOCALAPPDATA==='string','VM_CI_LOCAL_ONLY');
    const chunks=[];let length=0;
    for await(const chunk of process.stdin){length+=chunk.length;check(length<=8192);chunks.push(chunk);}
    const d=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
    const options=verifyNativeDescriptor(d),result=await checkVmCiEnrollment(options),stamp=fingerprint(d,result);
    if(process.argv[2]==='Prepare'){
      check(d.expectedFingerprint===stamp,'VM_CI_CHECK_CHANGED');
      await assertVmCiEnrollmentStopped(options.stateRoot);
      verifyNativeDescriptor(d);
      check(fingerprint(d,await checkVmCiEnrollment(options))===stamp,'VM_CI_CHECK_CHANGED');
    }
    console.log(JSON.stringify({status:process.argv[2]==='Prepare'?'READY_TO_ENROLL':'CHECKED_NOT_ACTIVE',configStatus:result.configStatus,
      registrationId:result.config.registrationId,sourceRevision:result.sourceRevision,autoSync:result.config.autoSync,fingerprint:stamp,
      sharedAccess:'READ_ONLY',runtime:'UNCHANGED',activation:'NOT_RUN',...(process.argv[2]==='Prepare'?{config:result.config}:{})}));
  }catch(e){
    const reason=e?.message==='VM_CI_BRANCH_CHECKED_OUT'?'SOURCE_BRANCH_CHECKED_OUT':
      /^(VM_CI_[A-Z_]+|CI_BUSY_OR_RECOVERY|CI_LIFECYCLE_STATE_REVIEW)$/.test(e?.message??'')?e.message:'VM_CI_ENROLLMENT_UNVERIFIED';
    console.log(JSON.stringify({status:'BLOCKED',reason}));process.exitCode=1;
  }
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await main();
