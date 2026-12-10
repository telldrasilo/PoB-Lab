// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {createVmCiReader} from '../src/vm-ci-reader.mjs';
import {createVmCiGit,createVmCiSync} from '../src/vm-ci-sync.mjs';
import {VM_CI_REF,VM_CI_URL} from '../src/vm-ci-files.mjs';
import {bindLifecycleAdmission,changeLifecycleAdmission} from '../src/local-ci-admission.mjs';

const git=(root,...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
function fixture(t){
  const root=mkdtempSync(join(tmpdir(),'pob-vm-sync-')),remote=join(root,'remote'),sourceRoot=join(root,'source'),state=join(root,'state');
  mkdirSync(remote);mkdirSync(state);
  git(remote,'init','--initial-branch=research/poe2-engine');
  git(remote,'config','core.autocrlf','false');
  git(remote,'config','user.name','VM CI Fixture');git(remote,'config','user.email','fixture@example.invalid');
  writeFileSync(join(remote,'source.txt'),'one\n');git(remote,'add','.');git(remote,'commit','-m','initial');
  const old=git(remote,'rev-parse','HEAD');
  git(root,'clone','-c','core.autocrlf=false',remote,sourceRoot);git(sourceRoot,'remote','set-url','origin',VM_CI_URL);
  git(sourceRoot,'switch','--detach',old);
  const dbPath=join(root,'queue.sqlite'),db=new DatabaseSync(dbPath),legacyDbPath=join(state,'ci.sqlite'),legacy=new DatabaseSync(legacyDbPath);
  db.exec("CREATE TABLE instance(id INTEGER,scope TEXT); INSERT INTO instance VALUES(1,'managed'); CREATE TABLE control(id INTEGER,paused INTEGER); INSERT INTO control VALUES(1,0); CREATE TABLE repos(id TEXT,root TEXT,ref TEXT,head TEXT,issue TEXT,enabled INTEGER); CREATE TABLE runs(id TEXT,repo TEXT,parent TEXT,kind TEXT,created INTEGER,plan TEXT); CREATE TABLE tasks(run TEXT,name TEXT,state TEXT,reason TEXT,remote TEXT,binding TEXT,started INTEGER,finished INTEGER,result TEXT)");
  legacy.exec('CREATE TABLE pob_ci_jobs(id TEXT PRIMARY KEY,recipe TEXT,revision TEXT,state TEXT,submitted INTEGER,claimed INTEGER,finished INTEGER,reason TEXT,evidence TEXT)');
  const binding={version:1,registrationId:randomUUID(),sourceRoot,ref:VM_CI_REF,autoSync:true};
  db.prepare('INSERT INTO repos VALUES(?,?,?,?,NULL,1)').run(binding.registrationId,sourceRoot,VM_CI_REF,old);
  const reader=createVmCiReader({dbPath,...binding});
  const real=createVmCiGit({sourceRoot,gitExecutable:'git',verifyGit(){}});
  let fetches=0,onFetch=()=>{},admissionOpen=()=>true;
  const transport={sync:real.sync,async fetch(){
    fetches++;await onFetch();
    // Real Git object transfer, with only the fixed public remote substituted
    // by a disposable local repo. No GitHub or Windows/VM acceptance claimed.
    git(sourceRoot,'-c','core.hooksPath=/dev/null','fetch','--no-tags','--no-recurse-submodules',
      '--no-auto-maintenance','--no-write-fetch-head',remote,VM_CI_REF+':refs/pob-vm-ci/fetched');
  }};
  const sync=createVmCiSync({dbPath,legacyDbPath,binding,reader,git:transport,admissionOpen:()=>admissionOpen()});
  t.after(async()=>{sync.stop();await sync.idle();db.close();legacy.close();rmSync(root,{recursive:true,force:true});});
  const next=()=>{
    writeFileSync(join(remote,'source.txt'),randomUUID()+'\n');git(remote,'add','.');git(remote,'commit','-m','next');
    return git(remote,'rev-parse','HEAD');
  };
  const task=(kind='RUNNING',repo=binding.registrationId)=>{
    const id=randomUUID();db.prepare("INSERT INTO runs VALUES(?,?,NULL,'CHANGE',1,'{}')").run(id,repo);
    db.prepare('INSERT INTO tasks VALUES(?,?,?,NULL,NULL,NULL,NULL,NULL,NULL)').run(id,'fixture',kind);return id;
  };
  return {root,state,sourceRoot,dbPath,legacyDbPath,db,legacy,binding,reader,old,next,task,sync,transport,
    fetches:()=>fetches,onFetch:fn=>{onFetch=fn;},admission:fn=>{admissionOpen=fn;}};
}

test('fixed source sync advances only its ref; checkout and shared/legacy databases are unchanged',async t=>{
  const f=fixture(t),next=f.next(),beforeDb=readFileSync(f.dbPath),beforeLegacy=readFileSync(f.legacyDbPath);
  const result=await f.sync.tick();
  assert.equal(result.state,'UPDATED');assert.equal(result.local_revision,next);
  assert.equal(git(f.sourceRoot,'rev-parse',VM_CI_REF),next);
  assert.equal(git(f.sourceRoot,'rev-parse','HEAD'),f.old);
  assert.equal(readFileSync(join(f.sourceRoot,'source.txt'),'utf8'),'one\n');
  assert.deepEqual(readFileSync(f.dbPath),beforeDb);assert.deepEqual(readFileSync(f.legacyDbPath),beforeLegacy);
  assert.equal((await f.sync.tick()).state,'WAITING_FOR_OBSERVATION');
  assert.equal(f.fetches(),1);
  // The actual controller owns observation and enqueueing. Only emulate its
  // observed-head write in this fixture; the bridge must not perform it.
  f.db.prepare('UPDATE repos SET head=? WHERE id=?').run(next,f.binding.registrationId);
  assert.equal((await f.sync.tick()).state,'UP_TO_DATE');
});
test('all unfinished and unknown PoB tasks block sync; foreign work does not',async t=>{
  const f=fixture(t);f.next();
  for(const state of ['QUEUED','SENDING','RUNNING','UNKNOWN','unexpected']){
    const id=f.task(state);
    assert.equal((await f.sync.tick()).state,'WAITING_FOR_CI');assert.equal(f.fetches(),0);
    f.db.prepare('DELETE FROM tasks WHERE run=?').run(id);
  }
  f.task('RUNNING',randomUUID());
  assert.equal((await f.sync.tick()).state,'UPDATED');
});
test('checked-out watched branch, dirty files and rewritten remotes refuse without fetching',async t=>{
  const f=fixture(t);f.next();
  git(f.sourceRoot,'switch','research/poe2-engine');
  assert.equal((await f.sync.tick()).state,'VM_CI_BRANCH_CHECKED_OUT');
  git(f.sourceRoot,'switch','--detach');
  writeFileSync(join(f.sourceRoot,'local-work.txt'),'do not change me');
  assert.equal((await f.sync.tick()).state,'VM_CI_SOURCE_DIRTY');
  assert.equal(readFileSync(join(f.sourceRoot,'local-work.txt'),'utf8'),'do not change me');
  rmSync(join(f.sourceRoot,'local-work.txt'));
  git(f.sourceRoot,'config','url.file:///tmp/.insteadOf','https://github.com/');
  assert.equal((await f.sync.tick()).state,'VM_CI_SOURCE_UNVERIFIED');
  assert.equal(f.fetches(),0);
});
test('a task admitted during fetch prevents a reference change',async t=>{
  const f=fixture(t);f.next();f.onFetch(()=>f.task());
  assert.equal((await f.sync.tick()).state,'WAITING_FOR_CI');
  assert.equal(git(f.sourceRoot,'rev-parse',VM_CI_REF),f.old);
});
test('a lifecycle close during fetch prevents a reference change',async t=>{
  const f=fixture(t);f.next();
  writeFileSync(join(f.state,'managed-lifecycle.enabled'),'pob-managed-v1\n');
  const epoch=changeLifecycleAdmission(f.legacy,f.state,'open');
  f.admission(bindLifecycleAdmission(f.state,epoch));
  f.onFetch(()=>changeLifecycleAdmission(f.legacy,f.state,'close'));
  assert.equal((await f.sync.tick()).state,'ADMISSION_CLOSED');
  assert.equal(git(f.sourceRoot,'rev-parse',VM_CI_REF),f.old);
});
test('legacy reservation is nonblocking under shared reservation and never changes either queue',async t=>{
  const f=fixture(t);f.next();
  f.legacy.exec('BEGIN IMMEDIATE');
  try{
    assert.equal((await f.sync.tick()).state,'VM_CI_LIFECYCLE_BUSY');
    assert.equal(git(f.sourceRoot,'rev-parse',VM_CI_REF),f.old);
    // The shared lock must have been released even on failed legacy acquisition.
    f.db.exec('BEGIN IMMEDIATE; ROLLBACK');
  }finally{f.legacy.exec('ROLLBACK');}
  assert.equal((await f.sync.tick()).state,'UPDATED');
});
test('a source move during fetch cannot overwrite local work',async t=>{
  const f=fixture(t),next=f.next();
  f.onFetch(()=>git(f.sourceRoot,'fetch','--no-tags',join(f.root,'remote'),VM_CI_REF+':'+VM_CI_REF));
  assert.equal((await f.sync.tick()).state,'VM_CI_SOURCE_MOVED');
  assert.equal(git(f.sourceRoot,'rev-parse',VM_CI_REF),next);
});
test('remote divergence refuses a rewind and preserves the watched ref',async t=>{
  const f=fixture(t);
  const remote=join(f.root,'remote');
  git(remote,'checkout','--orphan','unrelated');git(remote,'rm','-rf','.');
  writeFileSync(join(remote,'different.txt'),'different history');git(remote,'add','.');git(remote,'commit','-m','unrelated');
  git(remote,'branch','-f','research/poe2-engine','HEAD');
  assert.equal((await f.sync.tick()).state,'VM_CI_SOURCE_DIVERGED');
  assert.equal(git(f.sourceRoot,'rev-parse',VM_CI_REF),f.old);
});
test('overlapping timer work coalesces; uncertain fetch completion latches without blind retry',async t=>{
  const f=fixture(t);f.next();
  let release;f.onFetch(()=>new Promise(r=>{release=r;}));
  const a=f.sync.tick(),b=f.sync.tick();assert.equal(a,b);
  release();await a;assert.equal(f.fetches(),1);
  const second=createVmCiSync({dbPath:f.dbPath,legacyDbPath:f.legacyDbPath,binding:f.binding,reader:f.reader,
    git:{...f.transport,fetch:async()=>{throw Error('VM_CI_FETCH_UNVERIFIED');}}});
  t.after(()=>second.stop());
  f.db.prepare('UPDATE repos SET head=?').run(git(f.sourceRoot,'rev-parse',VM_CI_REF));
  assert.equal((await second.tick()).state,'VM_CI_FETCH_UNVERIFIED');
  assert.equal((await second.tick()).state,'VM_CI_FETCH_UNVERIFIED');
});
test('public status and result reads never fetch or advance references',t=>{
  const f=fixture(t);f.next();
  f.reader.status();f.reader.result(randomUUID());f.sync.status();
  assert.equal(f.fetches(),0);assert.equal(git(f.sourceRoot,'rev-parse',VM_CI_REF),f.old);
});
