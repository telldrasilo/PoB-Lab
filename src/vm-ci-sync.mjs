// SPDX-License-Identifier: GPL-3.0-only
// PoB's fixed source ref only. Never checks out files, edits the shared queue,
// selects a remote from RPC, starts a VM or retries an old test attempt.
import {execFile,spawnSync} from 'node:child_process';
import {lstatSync} from 'node:fs';
import {promisify} from 'node:util';
import {join,dirname} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {isolatedUpstreamEnvironment} from './child-env.mjs';
import {validRevision} from './local-ci.mjs';
import {readVmCiSourceState} from './vm-ci-reader.mjs';
import {assertLifecycleQueueIdle} from './local-ci-admission.mjs';
import {sameFileIdentity} from './file-identity.mjs';
import {ordinaryVmCiPath,ordinaryVmCiParents,samePath,VM_CI_REF,VM_CI_URL} from './vm-ci-files.mjs';

const exec=promisify(execFile),FETCH_REF='refs/pob-vm-ci/fetched';
const codes=new Set(['VM_CI_SOURCE_UNVERIFIED','VM_CI_SOURCE_DIRTY','VM_CI_BRANCH_CHECKED_OUT',
 'VM_CI_SOURCE_DIVERGED','VM_CI_SOURCE_MOVED','VM_CI_FETCH_FAILED','VM_CI_FETCH_UNVERIFIED',
 'VM_CI_GIT_UNVERIFIED','VM_CI_DB_UNAVAILABLE','VM_CI_REGISTRATION_UNVERIFIED',
 'VM_CI_LIFECYCLE_BUSY']);
const gitOptions=['--no-replace-objects','-c','core.hooksPath=/dev/null','-c','core.fsmonitor=false',
 '-c','maintenance.auto=false','-c','gc.auto=0','-c','fetch.recurseSubmodules=false',
 '-c','submodule.recurse=false','-c','protocol.allow=never','-c','protocol.https.allow=always'];
const gitEnv=()=>({...isolatedUpstreamEnvironment(),GIT_CONFIG_NOSYSTEM:'1',
 GIT_CONFIG_GLOBAL:process.platform==='win32'?'NUL':'/dev/null',GIT_TERMINAL_PROMPT:'0',
 GCM_INTERACTIVE:'never',GIT_OPTIONAL_LOCKS:'0',GIT_NO_LAZY_FETCH:'1',LC_ALL:'C'});

// Trusted composition injection is for real disposable-Git tests; production
// always uses the pinned executable and fixed canonical HTTPS URL.
export function createVmCiGit({sourceRoot,gitExecutable,verifyGit}){
  const options=()=>{verifyGit();return {cwd:sourceRoot,env:gitEnv(),windowsHide:true,
    shell:false,encoding:'utf8',timeout:5000,maxBuffer:256*1024};};
  return {
    sync(args,allowed=[0],timeout=5000){
      const r=spawnSync(gitExecutable,[...gitOptions,...args],{...options(),timeout});
      if(r.error||r.signal)throw Error('VM_CI_GIT_UNVERIFIED');
      if(!allowed.includes(r.status))throw Error('VM_CI_SOURCE_UNVERIFIED');
      return {stdout:r.stdout,status:r.status};
    },
    async fetch(){
      try{
        const p=exec(gitExecutable,[...gitOptions,'fetch','--no-tags','--no-recurse-submodules',
          '--no-auto-maintenance','--no-write-fetch-head',VM_CI_URL,
          VM_CI_REF+':'+FETCH_REF],{...options(),timeout:45000});
        p.child.stdin.on('error',()=>{});p.child.stdin.end();
        await p;
      }catch(e){
        // A timeout cannot prove remote helper exit; latch for this worker.
        throw Error(e?.killed||e?.signal||e?.code==='ERR_CHILD_PROCESS_STDIO_MAXBUFFER'?
          'VM_CI_FETCH_UNVERIFIED':'VM_CI_FETCH_FAILED');
      }
    }
  };
}
export function inspectVmCiSource(binding,git){
  ordinaryVmCiParents(binding.sourceRoot);
  ordinaryVmCiPath(join(binding.sourceRoot,'.git'),true);
  for(const name of ['info/grafts','objects/info/alternates','commondir','rebase-merge','rebase-apply',
    'MERGE_HEAD','CHERRY_PICK_HEAD','REVERT_HEAD','BISECT_LOG','index.lock']){
    try{lstatSync(join(binding.sourceRoot,'.git',name));throw Error('VM_CI_SOURCE_UNVERIFIED');}
    catch(e){if(e.code!=='ENOENT')throw e;}
  }
  const names=git.sync(['config','--local','--no-includes','--name-only','--list']).stdout.split(/\r?\n/);
  // Command-local overrides disable hooks and fsmonitor. Config includes,
  // rewritten transports and helpers have no role in this public fixed fetch.
  if(names.some(k=>/^(include|includeif|url|credential|http|filter|extensions)\./i.test(k)||/^core\.worktree$/i.test(k)))throw Error('VM_CI_SOURCE_UNVERIFIED');
  if(!samePath(git.sync(['rev-parse','--show-toplevel']).stdout.trim(),binding.sourceRoot)||
     !samePath(git.sync(['rev-parse','--absolute-git-dir']).stdout.trim(),join(binding.sourceRoot,'.git')))throw Error('VM_CI_SOURCE_UNVERIFIED');
  if(git.sync(['symbolic-ref','-q',VM_CI_REF],[0,1]).status!==1)throw Error('VM_CI_SOURCE_UNVERIFIED');
  if(git.sync(['remote','get-url','origin']).stdout.trim()!==VM_CI_URL)throw Error('VM_CI_SOURCE_UNVERIFIED');
  if(git.sync(['ls-files','--stage','-z']).stdout.split('\0').some(row=>row.startsWith('160000 ')))throw Error('VM_CI_SOURCE_UNVERIFIED');
  if(git.sync(['status','--porcelain=v1','-z','--untracked-files=all','--ignore-submodules=all']).stdout!=='')throw Error('VM_CI_SOURCE_DIRTY');
  const worktrees=git.sync(['worktree','list','--porcelain','-z']).stdout.split('\0');
  if(worktrees.includes('branch '+VM_CI_REF))throw Error('VM_CI_BRANCH_CHECKED_OUT');
  const sha=git.sync(['rev-parse','--verify',VM_CI_REF+'^{commit}']).stdout.trim();
  if(!validRevision(sha))throw Error('VM_CI_SOURCE_UNVERIFIED');
  return sha;
}
const ready=s=>s?.status==='OK'&&s.enabled===true&&!s.active&&s.invalidCount===0&&validRevision(s.head);

// The common controller observes outside a transaction, then acquires
// BEGIN IMMEDIATE and rechecks both registration head and Git tip before
// enqueueing. The same lock plus ref CAS closes that observe/update race.
// This connection never changes SQLite rows/schema or invokes the controller.
function advance({dbPath,legacyDbPath,binding,git,old,next,admissionOpen}){
  ordinaryVmCiParents(dirname(dbPath));const identity=ordinaryVmCiPath(dbPath);
  ordinaryVmCiParents(dirname(legacyDbPath));const legacyIdentity=ordinaryVmCiPath(legacyDbPath);
  let db,legacy,locked=false,legacyLocked=false;
  try{
    db=new DatabaseSync(dbPath);db.exec('PRAGMA busy_timeout=500; BEGIN IMMEDIATE');locked=true;
    // Stop closes the epoch under this same legacy reservation. Never wait
    // while holding the shared lock: a resident worker may hold legacy first.
    try{
      legacy=new DatabaseSync(legacyDbPath);legacy.exec('PRAGMA busy_timeout=0; BEGIN IMMEDIATE');legacyLocked=true;
      if(!sameFileIdentity(legacyIdentity,ordinaryVmCiPath(legacyDbPath)))throw Error();
      assertLifecycleQueueIdle(legacy);
    }catch{throw Error('VM_CI_LIFECYCLE_BUSY');}
    if(!sameFileIdentity(identity,ordinaryVmCiPath(dbPath)))throw Error('VM_CI_DB_UNAVAILABLE');
    const state=readVmCiSourceState(db,binding);
    if(!admissionOpen())return 'ADMISSION_CLOSED';
    if(!ready(state))return state.active?'WAITING_FOR_CI':'REGISTRATION_UNAVAILABLE';
    if(state.head!==old)return 'WAITING_FOR_OBSERVATION';
    // Expensive source/worktree inspection is outside both reservations. CAS
    // remains authoritative if another local writer moves the ref meanwhile.
    try{git.sync(['update-ref','--no-deref',VM_CI_REF,next,old],[0],1500);}
    catch(e){throw Error(e?.message==='VM_CI_GIT_UNVERIFIED'?e.message:'VM_CI_SOURCE_MOVED');}
    return 'UPDATED';
  }catch(e){throw Error(codes.has(e?.message)?e.message:'VM_CI_DB_UNAVAILABLE');}
  finally{
    // Always release both, including if one handle was interrupted.
    for(const [handle,reserved] of [[legacy,legacyLocked],[db,locked]]){
      try{if(reserved)handle.exec('ROLLBACK');}catch{}
      try{handle?.close();}catch{}
    }
  }
}
export function createVmCiSync({dbPath,legacyDbPath,binding,reader,git,admissionOpen=()=>true,intervalMs=60000}){
  if(!Number.isSafeInteger(intervalMs)||intervalMs<1000||intervalMs>3600000)throw Error('VM_CI_SYNC_CONFIG');
  let timer=null,pending=null,stopped=false,quarantine=null;
  let observation={state:binding.autoSync?'NOT_STARTED':'DISABLED',checked_at:null,local_revision:null,remote_revision:null};
  const set=(state,extra={})=>(observation={...observation,...extra,state,checked_at:Date.now()});
  const open=()=>{try{return admissionOpen()===true;}catch{return false;}};
  const perform=async()=>{
    if(stopped)return set('STOPPED');
    if(!binding.autoSync)return set('DISABLED');
    if(quarantine)return set(quarantine);
    if(!open())return set('ADMISSION_CLOSED');
    try{
      const state=reader.sourceState();
      if(!ready(state))return set(state.active?'WAITING_FOR_CI':'REGISTRATION_UNAVAILABLE');
      const old=inspectVmCiSource(binding,git);
      if(state.head!==old)return set('WAITING_FOR_OBSERVATION',{local_revision:old,remote_revision:null});
      set('FETCHING',{local_revision:old,remote_revision:null});
      await git.fetch();
      if(stopped||!open())return set(stopped?'STOPPED':'ADMISSION_CLOSED');
      const next=git.sync(['rev-parse','--verify',FETCH_REF+'^{commit}']).stdout.trim();
      if(!validRevision(next))throw Error('VM_CI_SOURCE_UNVERIFIED');
      if(inspectVmCiSource(binding,git)!==old)throw Error('VM_CI_SOURCE_MOVED');
      if(next===old)return set('UP_TO_DATE',{remote_revision:next});
      if(git.sync(['merge-base','--is-ancestor',old,next],[0,1]).status!==0)throw Error('VM_CI_SOURCE_DIVERGED');
      const outcome=advance({dbPath,legacyDbPath,binding,git,old,next,admissionOpen:open});
      if(outcome==='UPDATED'&&git.sync(['rev-parse','--verify',VM_CI_REF]).stdout.trim()!==next)throw Error('VM_CI_SOURCE_MOVED');
      return set(outcome,{remote_revision:next,local_revision:outcome==='UPDATED'?next:old});
    }catch(e){
      if(e?.message==='VM_CI_FETCH_UNVERIFIED'||e?.message==='VM_CI_GIT_UNVERIFIED')quarantine=e.message;
      return set(codes.has(e?.message)?e.message:'VM_CI_SOURCE_UNVERIFIED');
    }
  };
  const tick=()=>{
    if(pending)return pending;
    pending=perform().finally(()=>{pending=null;});
    return pending;
  };
  return {
    tick,status:()=>({...observation}),
    start(){if(timer||stopped||!binding.autoSync)return;void tick();timer=setInterval(()=>{void tick();},intervalMs);timer.unref();},
    stop(){stopped=true;if(timer)clearInterval(timer);timer=null;},
    idle:()=>pending??Promise.resolve()
  };
}
