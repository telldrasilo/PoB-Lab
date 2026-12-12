// SPDX-License-Identifier: GPL-3.0-only
// Disposable local Git/SQLite only. No installed Windows/VM acceptance.
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,copyFileSync,readFileSync,writeFileSync,realpathSync,statSync,readdirSync,rmSync,symlinkSync,linkSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {checkVmCiEnrollment,findVmCiEnrollment,assertVmCiEnrollmentStopped} from '../scripts/ci/connect-pob-vm-ci.mjs';
import {VM_CI_REF,VM_CI_URL,ordinaryVmCiPath,pinVmCiGit} from '../src/vm-ci-files.mjs';

test('known executable hard link still requires its digest and private file links stay refused',t=>{
  const root=realpathSync(mkdtempSync(join(tmpdir(),'pob-hardlink-')));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const exe=join(root,'git.exe'),other=join(root,'alias.exe');
  writeFileSync(exe,'fixture executable bytes');
  linkSync(exe,other);
  assert.throws(()=>ordinaryVmCiPath(exe),/VM_CI_BINDING_UNVERIFIED/);
  const digest=createHash('sha256').update(readFileSync(exe)).digest('hex');
  const verify=pinVmCiGit(exe,digest);
  verify();
  writeFileSync(other,'changed executable bytes');
  assert.throws(verify,/VM_CI_BINDING_UNVERIFIED/);
});

const git=(root,...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
function fixture(t){
  const root=realpathSync(mkdtempSync(join(tmpdir(),'pob-vm-enrollment-'))),sourceRoot=join(root,'source'),stateRoot=join(root,'state');
  mkdirSync(sourceRoot);
  if(process.platform==='win32'){
    execFileSync(join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),
      ['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',fileURLToPath(new URL('../scripts/lib/private-directory.ps1',import.meta.url)),
        '-Mode','EnsureDirectory','-Path',stateRoot],{stdio:'pipe'});
  }else mkdirSync(stateRoot,{mode:0o700});
  git(sourceRoot,'init','--initial-branch=research/poe2-engine');
  git(sourceRoot,'config','core.autocrlf','false');
  git(sourceRoot,'config','user.name','Enrollment fixture');git(sourceRoot,'config','user.email','fixture@example.invalid');
  git(sourceRoot,'remote','add','origin',VM_CI_URL);
  writeFileSync(join(sourceRoot,'fixture.txt'),'preserve checkout\n');git(sourceRoot,'add','.');git(sourceRoot,'commit','-m','fixture');
  const revision=git(sourceRoot,'rev-parse','HEAD');git(sourceRoot,'switch','--detach',revision);
  const installedGit=realpathSync(execFileSync(process.platform==='win32'?'where.exe':'which',['git'],{encoding:'utf8'}).trim().split(/\r?\n/)[0]);
  // Distribution Git can deliberately have several executable hard links;
  // use a fresh inode for the production pin contract in the POSIX fixture.
  const gitExecutable=process.platform==='win32'?installedGit:join(root,'git');
  if(process.platform!=='win32')copyFileSync(installedGit,gitExecutable);
  const gitSha256=createHash('sha256').update(readFileSync(gitExecutable)).digest('hex');
  const dbPath=join(root,'queue.sqlite'),db=new DatabaseSync(dbPath);
  db.exec("CREATE TABLE instance(id INTEGER,scope TEXT); INSERT INTO instance VALUES(1,'managed'); CREATE TABLE control(id INTEGER,paused INTEGER); INSERT INTO control VALUES(1,0); CREATE TABLE repos(id TEXT,root TEXT,ref TEXT,head TEXT,issue TEXT,enabled INTEGER); CREATE TABLE runs(id TEXT,repo TEXT,parent TEXT,kind TEXT,created INTEGER,plan TEXT); CREATE TABLE tasks(run TEXT,name TEXT,state TEXT,reason TEXT,remote TEXT,binding TEXT,started INTEGER,finished INTEGER,result TEXT)");
  const config={version:1,registrationId:randomUUID(),sourceRoot,gitExecutable,gitSha256,autoSync:false};
  db.prepare('INSERT INTO repos VALUES(?,?,?,?,NULL,1)').run(config.registrationId,sourceRoot,VM_CI_REF,revision);
  const options={...config,dbPath,stateRoot,runtimeRoot:join(root,'runtime')};
  t.after(()=>{db.close();rmSync(root,{recursive:true,force:true});});
  const task=(state,repo=config.registrationId)=>{
    const id=randomUUID();db.prepare("INSERT INTO runs VALUES(?,?,NULL,'CHANGE',1,'{}')").run(id,repo);
    db.prepare('INSERT INTO tasks VALUES(?,?,?,NULL,NULL,NULL,NULL,NULL,NULL)').run(id,'fixed',state);return id;
  };
  return {root,sourceRoot,stateRoot,dbPath,db,config,options,revision,task};
}
function legacy(f){
  writeFileSync(join(f.stateRoot,'managed-lifecycle.enabled'),'pob-managed-v1\n');
  const db=new DatabaseSync(join(f.stateRoot,'ci.sqlite'));
  db.exec('CREATE TABLE pob_ci_jobs(id TEXT PRIMARY KEY,recipe TEXT,revision TEXT,state TEXT,submitted INTEGER,claimed INTEGER,finished INTEGER,reason TEXT,evidence TEXT)');
  db.close();
}

test('connection Check is read-only and selects only the existing enabled PoB registration',async t=>{
  const f=fixture(t),foreign=randomUUID();
  f.db.prepare('INSERT INTO repos VALUES(?,?,?,?,NULL,1)').run(foreign,join(f.root,'other'),VM_CI_REF,f.revision);
  f.task('RUNNING',foreign);
  const before=readFileSync(f.dbPath),head=git(f.sourceRoot,'rev-parse','HEAD');
  const result=await checkVmCiEnrollment(f.options);
  assert.deepEqual(result.config,f.config);assert.equal(result.configStatus,'ABSENT');assert.equal(result.sourceRevision,f.revision);
  assert.deepEqual(readFileSync(f.dbPath),before);assert.equal(git(f.sourceRoot,'rev-parse','HEAD'),head);
  assert.equal(git(f.sourceRoot,'status','--porcelain'),'');assert.deepEqual(readdirSync(f.stateRoot),[]);
  assert.equal(JSON.stringify(result).includes(foreign),false);
});
test('checked-out branch in either worktree refuses without changing Codex checkout or ref',async t=>{
  const f=fixture(t);
  git(f.sourceRoot,'switch','research/poe2-engine');
  await assert.rejects(checkVmCiEnrollment(f.options),/VM_CI_BRANCH_CHECKED_OUT/);
  assert.equal(git(f.sourceRoot,'symbolic-ref','HEAD'),VM_CI_REF);
  git(f.sourceRoot,'switch','--detach');
  const other=join(f.root,'codex-worktree');git(f.sourceRoot,'worktree','add',other,'research/poe2-engine');
  await assert.rejects(checkVmCiEnrollment(f.options),/VM_CI_BRANCH_CHECKED_OUT/);
  assert.equal(git(other,'symbolic-ref','HEAD'),VM_CI_REF);assert.equal(git(f.sourceRoot,'rev-parse',VM_CI_REF),f.revision);
  assert.deepEqual(readdirSync(f.stateRoot),[]);
});
test('ambiguous registration, pending tasks and unobserved source cannot be enrolled',t=>{
  const f=fixture(t),candidate={...f.config};
  for(const state of ['QUEUED','SENDING','RUNNING','UNKNOWN','UNEXPECTED']){
    const id=f.task(state);assert.throws(()=>findVmCiEnrollment(f.db,candidate,f.revision),/VM_CI_POB_BUSY/);
    f.db.prepare('DELETE FROM tasks WHERE run=?').run(id);
  }
  assert.throws(()=>findVmCiEnrollment(f.db,candidate,'b'.repeat(40)),/VM_CI_SOURCE_NOT_OBSERVED/);
  f.db.prepare('INSERT INTO repos VALUES(?,?,?,?,NULL,1)').run(randomUUID(),f.sourceRoot,VM_CI_REF,f.revision);
  assert.throws(()=>findVmCiEnrollment(f.db,candidate,f.revision),/VM_CI_REGISTRATION_MISMATCH/);
});
test('existing identical config is read-only and conflicting config is preserved',async t=>{
  const f=fixture(t),path=join(f.stateRoot,'vm-ci.json');writeFileSync(path,JSON.stringify(f.config));
  const before=statSync(path,{bigint:true}),bytes=readFileSync(path);
  assert.equal((await checkVmCiEnrollment(f.options)).configStatus,'IDENTICAL');
  assert.equal(statSync(path,{bigint:true}).mtimeNs,before.mtimeNs);assert.deepEqual(readFileSync(path),bytes);
  const changed=JSON.stringify({...f.config,registrationId:randomUUID()});writeFileSync(path,changed);
  await assert.rejects(checkVmCiEnrollment(f.options),/VM_CI_CONFIG_EXISTS/);
  assert.equal(readFileSync(path,'utf8'),changed);
});
test('source/runtime/state containment uses the same exclusions as gateway startup',async t=>{
  const f=fixture(t);
  for(const change of [{runtimeRoot:f.sourceRoot},{runtimeRoot:f.root},{runtimeRoot:join(f.sourceRoot,'nested')},
    {stateRoot:f.sourceRoot},{stateRoot:f.root},{stateRoot:join(f.sourceRoot,'state')}]){
    await assert.rejects(checkVmCiEnrollment({...f.options,...change}),/VM_CI_SOURCE_UNVERIFIED/);
  }
  assert.deepEqual(readdirSync(f.stateRoot),[]);
});
test('substituted existing config link is refused without altering its target',{skip:process.platform==='win32'},async t=>{
  const f=fixture(t),target=join(f.root,'preserve.json');writeFileSync(target,JSON.stringify(f.config));
  symlinkSync(target,join(f.stateRoot,'vm-ci.json'));
  await assert.rejects(checkVmCiEnrollment(f.options),/VM_CI_BINDING_UNVERIFIED/);
  assert.deepEqual(JSON.parse(readFileSync(target)),f.config);
});
test('closed lifecycle, existing marker and idle legacy queue are required without closing admission',async t=>{
  const f=fixture(t);legacy(f);await assertVmCiEnrollmentStopped(f.stateRoot);
  const epoch=join(f.stateRoot,'ci-admission.epoch'),bytes=randomUUID()+'\n';writeFileSync(epoch,bytes);
  await assert.rejects(assertVmCiEnrollmentStopped(f.stateRoot),/VM_CI_GATEWAY_NOT_STOPPED/);
  assert.equal(readFileSync(epoch,'utf8'),bytes);rmSync(epoch);
  const db=new DatabaseSync(join(f.stateRoot,'ci.sqlite'));
  db.prepare('INSERT INTO pob_ci_jobs VALUES(?,?,?,?,1,NULL,NULL,NULL,NULL)').run(randomUUID(),'linux-offline',f.revision,'UNVERIFIED');db.close();
  await assert.rejects(assertVmCiEnrollmentStopped(f.stateRoot),/CI_BUSY_OR_RECOVERY/);
  assert.equal(readdirSync(f.stateRoot).includes('vm-ci.json'),false);
});
test('pending or recovery update blocks enrollment and remains unchanged',async t=>{
  const f=fixture(t);legacy(f);
  const path=join(f.stateRoot,'last-update.json');
  const receipt={version:1,attempt_id:'a'.repeat(32),previous_sha:f.revision,target_sha:f.revision,actual_sha:f.revision,
    started_at:'2026-12-10T00:00:00Z',finished_at:null,stage:'PREFLIGHT',status:'IN_PROGRESS',rollback:'NOT_RUN',readiness:'STOPPED',reason:null,tests:null,protected_unchanged:'NOT_RUN'};
  for(const status of ['IN_PROGRESS','RECOVERY_REQUIRED']){
    const bytes=JSON.stringify({...receipt,status,finished_at:status==='IN_PROGRESS'?null:'2026-12-10T00:01:00Z'});writeFileSync(path,bytes);
    await assert.rejects(assertVmCiEnrollmentStopped(f.stateRoot),/VM_CI_UPDATE_RECOVERY_REQUIRED/);
    assert.equal(readFileSync(path,'utf8'),bytes);
  }
});
