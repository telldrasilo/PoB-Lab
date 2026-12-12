// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync,writeFileSync,unlinkSync,readFileSync,symlinkSync,linkSync,realpathSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {bindLifecycleAdmission,changeLifecycleAdmission,assertLifecycleQueueIdle,bindProductAdmission,changeProductAdmission} from '../src/local-ci-admission.mjs';
import {createRequestDrain} from '../src/request-drain.mjs';
import {createCiService} from '../src/local-ci-queue.mjs';

const sha='a'.repeat(40),other='b'.repeat(40);
const request=(revision=sha)=>({revision,recipe:'linux-offline'});
const pass=revision=>'POB_CI_RESULT\t'+revision+'\tunit-complete\t0';
function fixture(t){
 const root=mkdtempSync(join(realpathSync.native(tmpdir()),'pob-managed-')),path=join(root,'ci.sqlite');
 const a=new DatabaseSync(path),b=new DatabaseSync(path);
 // Exact existing queue schema is initialized by the actual service.
 createCiService({db:a,adapters:{}});
 const marker=join(root,'managed-lifecycle.enabled'),epoch=join(root,'ci-admission.epoch');
 t.after(()=>{b.close();a.close();rmSync(root,{recursive:true,force:true});});
 return {root,a,b,marker,epoch,enroll:()=>writeFileSync(marker,'pob-managed-v1\n',{flag:'wx',mode:0o600})};
}
test('legacy compatibility, explicit enrollment and stale epoch refusal',t=>{
 const f=fixture(t),legacy=bindLifecycleAdmission(f.root);
 assert.equal(legacy(),true);
 assert.throws(()=>changeLifecycleAdmission(f.b,f.root,'open'),/CI_LIFECYCLE_STATE_REVIEW/);
 f.enroll();
 assert.equal(legacy(),false);
 assert.equal(bindLifecycleAdmission(f.root)(),false);
 const first=changeLifecycleAdmission(f.b,f.root,'open'),old=bindLifecycleAdmission(f.root,first);
 assert.equal(old(),true);
 assert.throws(()=>changeLifecycleAdmission(f.b,f.root,'open'),/CI_ADMISSION_ALREADY_OPEN/);
 assert.equal(changeLifecycleAdmission(f.b,f.root,'close'),'POB_CI_ADMISSION_CLOSED');
 assert.equal(old(),false);
 const second=changeLifecycleAdmission(f.b,f.root,'open');
 assert.notEqual(second,first);
 assert.equal(old(),false);
 assert.equal(legacy(),false);
 const current=bindLifecycleAdmission(f.root,second);
 assert.equal(current(),true);
 unlinkSync(f.marker);
 assert.equal(current(),false);assert.equal(old(),false);
 assert.equal(bindLifecycleAdmission(f.root)(),false); // orphan epoch
});
test('actual separate SQLite connections: active CI cannot be interrupted; close blocks new jobs',async t=>{
 const f=fixture(t);f.enroll();
 const generation=changeLifecycleAdmission(f.b,f.root,'open');
 const open=bindLifecycleAdmission(f.root,generation);
 let release,calls=0;
 const first=createCiService({db:f.a,admissionOpen:open,adapters:{
  'linux-offline':revision=>{calls++;return new Promise(resolve=>{release=()=>resolve(pass(revision));});}
 }});
 const job=first.submit(request()).job;
 assert.equal(first.status().active.state,'CLAIMED');
 assert.throws(()=>changeLifecycleAdmission(f.b,f.root,'close'),/CI_BUSY_OR_RECOVERY/);
 assert.equal(open(),true);
 await new Promise(r=>setImmediate(r));release();await first.idle();
 assert.equal(first.result(job.job_id).job.state,'PASS');assert.equal(calls,1);
 assert.equal(changeLifecycleAdmission(f.b,f.root,'close'),'POB_CI_ADMISSION_CLOSED');
 assert.equal(first.submit(request(other)).reason,'ADMISSION_CLOSED');
 assert.equal(first.result(job.job_id).job.state,'PASS');
 const next=changeLifecycleAdmission(f.b,f.root,'open');
 assert.equal(first.submit(request(other)).reason,'ADMISSION_CLOSED');
 const second=createCiService({db:f.b,admissionOpen:bindLifecycleAdmission(f.root,next),
  adapters:{'linux-offline':async revision=>pass(revision)}});
 const newJob=second.submit(request(other)).job;await second.idle();
 assert.equal(second.result(newJob.job_id).job.state,'PASS');
 assert.equal(first.result(job.job_id).job.state,'PASS');
});
test('queued and uncertain rows block closure without deleting history',t=>{
 const f=fixture(t);f.enroll();
 const generation=changeLifecycleAdmission(f.b,f.root,'open');
 const open=bindLifecycleAdmission(f.root,generation);
 const id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
 f.a.prepare("INSERT INTO pob_ci_jobs(id,recipe,revision,state,submitted) VALUES(?,?,?,'QUEUED',1)").run(id,'linux-offline',sha);
 assert.throws(()=>changeLifecycleAdmission(f.b,f.root,'close'),/CI_BUSY_OR_RECOVERY/);
 f.a.prepare("UPDATE pob_ci_jobs SET state='UNVERIFIED' WHERE id=?").run(id);
 assert.throws(()=>changeLifecycleAdmission(f.b,f.root,'close'),/CI_BUSY_OR_RECOVERY/);
 assert.equal(open(),true);
 assert.equal(f.a.prepare('SELECT state FROM pob_ci_jobs WHERE id=?').get(id).state,'UNVERIFIED');
});
test('closed startup cannot claim an existing queued row or fabricate a result',async t=>{
 const f=fixture(t);f.enroll();
 const id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
 f.a.prepare("INSERT INTO pob_ci_jobs(id,recipe,revision,state,submitted) VALUES(?,?,?,'QUEUED',1)").run(id,'linux-offline',sha);
 let calls=0;
 const service=createCiService({db:f.b,admissionOpen:bindLifecycleAdmission(f.root),
  adapters:{'linux-offline':async revision=>{calls++;return pass(revision);}}});
 await service.idle();
 assert.equal(service.result(id).job.state,'QUEUED');assert.equal(calls,0);
 assert.equal(service.submit(request(other)).reason,'ADMISSION_CLOSED');
});
test('malformed marker, epoch, hardlink and missing managed state fail closed',t=>{
 const f=fixture(t);
 const legacy=bindLifecycleAdmission(f.root);f.enroll();
 const generation=changeLifecycleAdmission(f.b,f.root,'open');
 const open=bindLifecycleAdmission(f.root,generation);assert.equal(open(),true);
 writeFileSync(f.epoch,generation+'\nEXTRA');
 assert.equal(open(),false);assert.equal(legacy(),false);
 assert.throws(()=>changeLifecycleAdmission(f.b,f.root,'close'),/CI_LIFECYCLE_STATE_REVIEW/);
 writeFileSync(f.epoch,generation+'\n');
 const alias=join(f.root,'epoch-alias');
 linkSync(f.epoch,alias);assert.equal(open(),false);unlinkSync(alias);
 const raw=readFileSync(f.marker);raw[0]|=128;writeFileSync(f.marker,raw);
 assert.equal(open(),false);assert.equal(bindLifecycleAdmission(f.root)(),false);
});
test('symlinked epoch or directory is not a managed admission proof',{skip:process.platform==='win32'},t=>{
 const f=fixture(t);f.enroll();
 const generation=changeLifecycleAdmission(f.b,f.root,'open'),open=bindLifecycleAdmission(f.root,generation);
 const moved=join(f.root,'epoch-other');writeFileSync(moved,readFileSync(f.epoch));unlinkSync(f.epoch);
 symlinkSync(moved,f.epoch);assert.equal(open(),false);
});
test('RPC drain refuses new requests but retains existing work until release',()=>{
 let allowed=true;
 const d=createRequestDrain({admissionOpen:()=>allowed,maxActive:1});
 const entry=d.enter();assert.equal(d.enter().error,'RPC_BUSY');
 allowed=false;assert.deepEqual(d.status(),{admission:'CLOSED',activeRpc:1});
 assert.equal(d.enter().error,'MCP_DRAINING');
 entry.release();entry.release();
 assert.deepEqual(d.status(),{admission:'CLOSED',activeRpc:0});
 allowed=true;const next=d.enter();assert.equal(d.status().activeRpc,1);next.release();
 const invalid=createRequestDrain({admissionOpen:()=>{throw Error('private');}});
 assert.equal(invalid.enter().error,'MCP_DRAINING');
});

test('bootstrap idle check works before enrollment and is read-only',t=>{
 const f=fixture(t);
 const before=readFileSync(join(f.root,'ci.sqlite'));
 assertLifecycleQueueIdle(f.b);
 assert.deepEqual(readFileSync(join(f.root,'ci.sqlite')),before);
 const id='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
 f.a.prepare("INSERT INTO pob_ci_jobs(id,recipe,revision,state,submitted) VALUES(?,?,?,'CLAIMED',1)").run(id,'linux-offline',sha);
 const busy=readFileSync(join(f.root,'ci.sqlite'));
 assert.throws(()=>assertLifecycleQueueIdle(f.b),/CI_BUSY_OR_RECOVERY/);
 assert.deepEqual(readFileSync(join(f.root,'ci.sqlite')),busy);
});

test('managed product admission and drain do not depend on a locked CI database or its history',t=>{
 const f=fixture(t);f.enroll();
 const legacyEpoch=changeLifecycleAdmission(f.b,f.root,'open');
 const id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
 f.a.prepare("INSERT INTO pob_ci_jobs(id,recipe,revision,state,submitted) VALUES(?,?,?,'UNVERIFIED',1)").run(id,'linux-offline',sha);
 const path=join(f.root,'ci.sqlite'),before=readFileSync(path);
 f.a.exec('BEGIN IMMEDIATE');
 try{
  assert.equal(changeProductAdmission(f.root,'check'),'POB_MCP_LIFECYCLE_READY');
  assert.equal(bindProductAdmission(f.root,legacyEpoch)(),false);
  const epoch=changeProductAdmission(f.root,'open');
  const gate=bindProductAdmission(f.root,epoch);
  const drain=createRequestDrain({admissionOpen:gate});
  assert.equal(gate(),true);
  assert.throws(()=>changeProductAdmission(f.root,'open'),/MCP_ADMISSION_ALREADY_OPEN/);
  const work=drain.enter();
  assert.equal(changeProductAdmission(f.root,'close'),'POB_MCP_ADMISSION_CLOSED');
  assert.equal(drain.enter().error,'MCP_DRAINING');
  assert.deepEqual(drain.status(),{admission:'CLOSED',activeRpc:1});
  work.release();
  assert.deepEqual(drain.status(),{admission:'CLOSED',activeRpc:0});
  const next=changeProductAdmission(f.root,'open');
  assert.notEqual(next,epoch);assert.equal(gate(),false);
  assert.equal(bindProductAdmission(f.root,next)(),true);
  assert.equal(readFileSync(f.epoch,'utf8'),legacyEpoch+'\n');
  assert.equal(f.a.prepare('SELECT state FROM pob_ci_jobs WHERE id=?').get(id).state,'UNVERIFIED');
 }finally{f.a.exec('ROLLBACK');}
 assert.deepEqual(readFileSync(path),before);
});
test('managed product requires a valid generation and closes on malformed state',t=>{
 const f=fixture(t);
 assert.equal(changeProductAdmission(f.root,'check'),'POB_MCP_LIFECYCLE_READY');
 assert.equal(bindProductAdmission(f.root,'a'.repeat(36))(),false);
 assert.throws(()=>changeProductAdmission(f.root,'open'));
 f.enroll();
 const epoch=changeProductAdmission(f.root,'open'),gate=bindProductAdmission(f.root,epoch);
 const p=join(f.root,'mcp-admission.epoch');
 assert.equal(gate(),true);
 writeFileSync(p,epoch+'\nEXTRA');
 assert.equal(gate(),false);assert.throws(()=>changeProductAdmission(f.root,'close'));
 writeFileSync(p,epoch+'\n');
 const alias=join(f.root,'product-epoch-alias');
 linkSync(p,alias);assert.equal(gate(),false);unlinkSync(alias);
 unlinkSync(f.marker);
 assert.equal(gate(),false);assert.throws(()=>changeProductAdmission(f.root,'check'));
});
