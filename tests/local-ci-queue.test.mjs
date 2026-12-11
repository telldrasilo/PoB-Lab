import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createCiService,parseJobReceipt} from '../src/local-ci-queue.mjs';
import {CiNotDispatched} from '../src/local-ci.mjs';
const sha='a'.repeat(40),other='b'.repeat(40);
const request=(revision=sha,recipe='linux-offline')=>({recipe,revision});
const pass=revision=>`POB_CI_RESULT\t${revision}\tunit-complete\t0`;
const tick=()=>new Promise(r=>setImmediate(r));
test('durable result and idempotent submission across restart',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'pob-ci-queue-')),path=join(dir,'ci.sqlite');let db;
 try{let calls=0;db=new DatabaseSync(path);let svc=createCiService({db,adapters:{'linux-offline':async rev=>{calls++;return pass(rev);}}});
 const queued=svc.submit(request());assert.equal(queued.status,'QUEUED');assert.equal(svc.submit(request()).status,'EXISTS');await svc.idle();assert.equal(svc.result(queued.job.job_id).job.state,'PASS');db.close();
 db=new DatabaseSync(path);svc=createCiService({db,adapters:{'linux-offline':async()=>{calls++;}}});assert.equal(svc.submit(request()).job.state,'PASS');assert.equal(svc.result(queued.job.job_id).job.evidence.stage,'unit-complete');assert.equal(calls,1);
 }finally{db?.close();rmSync(dir,{recursive:true,force:true});}
});
test('single slot enforced across independent connections; uncertain result survives restart',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'pob-ci-queue-')),path=join(dir,'ci.sqlite');let a,b;
 try{a=new DatabaseSync(path);b=new DatabaseSync(path);let reject;let calls=0;
 const first=createCiService({db:a,adapters:{'linux-offline':()=>{calls++;return new Promise((_,r)=>reject=r);}}});
 const second=createCiService({db:b,adapters:{'linux-offline':async()=>{calls++;}}});const job=first.submit(request()).job;
 assert.equal(second.status().active.state,'CLAIMED');assert.equal(second.submit(request(other)).reason,'BUSY_OR_RECOVERY');await tick();reject(Error('private'));await first.idle();
 assert.equal(second.result(job.job_id).job.state,'UNVERIFIED');assert.equal(second.submit(request(other)).reason,'BUSY_OR_RECOVERY');assert.equal(calls,1);assert.ok(!JSON.stringify(second.status()).includes('private'));
 }finally{a?.close();b?.close();rmSync(dir,{recursive:true,force:true});}
});
test('claimed job is never replayed on new service; no implicit dispatch from status',()=>{
 const db=new DatabaseSync(':memory:');try{let calls=0;const adapters={'linux-offline':async()=>{calls++;}};const svc=createCiService({db,adapters});db.prepare("INSERT INTO pob_ci_jobs(id,recipe,revision,state,submitted,claimed) VALUES(?,?,?,'CLAIMED',1,2)").run('a'.repeat(8)+'-aaaa-aaaa-aaaa-'+'a'.repeat(12),'linux-offline',sha);const fresh=createCiService({db,adapters});assert.equal(fresh.status().active.state,'CLAIMED');assert.equal(fresh.submit(request(other)).reason,'BUSY_OR_RECOVERY');assert.equal(calls,0);}finally{db.close();}
});
test('fixed recipe, no arbitrary fields, unenrolled Windows refused',()=>{
 const db=new DatabaseSync(':memory:');try{const svc=createCiService({db,adapters:{'linux-offline':async()=>{throw Error('must not run')}}});for(const args of [{...request(),command:'id'},request('main'),request(sha,'other'),null])assert.equal(svc.submit(args).reason,'REQUEST_SCHEMA');assert.equal(svc.submit(request(sha,'windows-targeted')).reason,'RECIPE_NOT_ENROLLED');assert.deepEqual(svc.status().recipes,['linux-offline']);}finally{db.close();}
});
test('unit receipt cannot be substituted for engine or Windows, wrong SHA rejected',()=>{
 assert.equal(parseJobReceipt('linux-offline',sha,pass(sha)).state,'PASS');assert.throws(()=>parseJobReceipt('linux-poe2-engine',sha,pass(sha)));assert.throws(()=>parseJobReceipt('windows-targeted',sha,pass(sha)));assert.throws(()=>parseJobReceipt('linux-offline',sha,pass(other)));assert.equal(parseJobReceipt('linux-offline',sha,`POB_CI_RESULT\t${sha}\tunit\t1`).state,'FAIL');
});
test('restart resumes only an unclaimed queued record exactly once',async()=>{
 const db=new DatabaseSync(':memory:');try{let calls=0;const adapters={'linux-offline':async rev=>{calls++;return pass(rev);}};createCiService({db,adapters});const id='b'.repeat(8)+'-bbbb-bbbb-bbbb-'+'b'.repeat(12);db.prepare("INSERT INTO pob_ci_jobs(id,recipe,revision,state,submitted) VALUES(?,?,?,'QUEUED',1)").run(id,'linux-offline',sha);const fresh=createCiService({db,adapters});const second=createCiService({db,adapters});await fresh.idle();assert.equal(second.result(id).job.state,'PASS');assert.equal(calls,1);}finally{db.close();}
});

test('preflight refusal does not lock queue; only explicit retry of undelivered job',async()=>{
 const db=new DatabaseSync(':memory:');try{let calls=0;const svc=createCiService({db,adapters:{'linux-offline':async rev=>{if(++calls===1)throw new CiNotDispatched('private');return pass(rev);}}});const job=svc.submit(request()).job;await svc.idle();const failed=svc.result(job.job_id).job;assert.equal(failed.reason,'NOT_DISPATCHED');assert.equal(failed.evidence.dispatched,false);assert.equal(failed.evidence.diagnostic,'CI_PREFLIGHT_FAILED');assert.equal(svc.status().recovery_or_busy,false);assert.equal(calls,1);assert.ok(!JSON.stringify(failed).includes('private'));const retry=svc.submit(request());assert.equal(retry.status,'QUEUED');assert.equal(retry.job.job_id,job.job_id);await svc.idle();assert.equal(svc.result(job.job_id).job.state,'PASS');assert.equal(svc.submit(request()).status,'EXISTS');assert.equal(svc.result(job.job_id).previous_attempts[0].reason,'NOT_DISPATCHED');assert.equal(calls,2);}finally{db.close();}
});

test('confirmed terminal failure retry preserves old receipt and is idempotent across restart',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'pob-ci-retry-')),path=join(dir,'ci.sqlite');let db;
 try{
  let calls=0;db=new DatabaseSync(path);
  const adapters={'linux-offline':async rev=>++calls===1?'POB_CI_RESULT\t'+rev+'\tunit\t1':pass(rev)};
  let svc=createCiService({db,adapters});const first=svc.submit(request()).job;await svc.idle();
  const failed=svc.result(first.job_id).job;assert.equal(failed.state,'FAIL');
  assert.equal(svc.submit(request()).status,'EXISTS');
  assert.equal(svc.submit({...request(other),retry_job_id:first.job_id}).reason,'RETRY_TARGET_CHANGED');
  const second=svc.submit({...request(),retry_job_id:first.job_id});
  assert.equal(second.status,'QUEUED');assert.notEqual(second.job.job_id,first.job_id);
  assert.equal(svc.submit({...request(),retry_job_id:first.job_id}).job.job_id,second.job.job_id);
  await svc.idle();assert.deepEqual(svc.result(first.job_id).job,failed);
  assert.equal(svc.result(first.job_id).superseded_by,second.job.job_id);
  assert.equal(svc.result(second.job.job_id).job.state,'PASS');
  assert.equal(svc.submit({...request(),retry_job_id:second.job.job_id}).reason,'RETRY_NOT_TERMINAL_FAILURE');
  db.close();db=new DatabaseSync(path);svc=createCiService({db,adapters});
  assert.deepEqual(svc.result(first.job_id).job,failed);assert.equal(svc.result(second.job.job_id).job.state,'PASS');assert.equal(calls,2);
 }finally{db?.close();rmSync(dir,{recursive:true,force:true});}
});
test('uncertain execution remains blocked and cannot be retried',async()=>{
 const db=new DatabaseSync(':memory:');try{
  let calls=0;const svc=createCiService({db,adapters:{'linux-offline':async()=>{calls++;throw Error('transport');}}});
  const first=svc.submit(request()).job;await svc.idle();
  assert.equal(svc.result(first.job_id).job.state,'UNVERIFIED');
  assert.equal(svc.submit({...request(),retry_job_id:first.job_id}).reason,'RETRY_NOT_TERMINAL_FAILURE');
  assert.equal(svc.submit(request(other)).reason,'BUSY_OR_RECOVERY');assert.equal(calls,1);
 }finally{db.close();}
});
test('retry respects closed admission and active job',async()=>{
 const db=new DatabaseSync(':memory:');try{
  let open=true,finish,calls=0;const svc=createCiService({db,admissionOpen:()=>open,adapters:{'linux-offline':async rev=>{
   calls++;if(rev===other)return new Promise(r=>{finish=r;});return 'POB_CI_RESULT\t'+rev+'\tunit\t1';}}});
  const first=svc.submit(request()).job;await svc.idle();open=false;
  assert.equal(svc.submit({...request(),retry_job_id:first.job_id}).reason,'ADMISSION_CLOSED');open=true;
  svc.submit(request(other));await tick();
  assert.equal(svc.submit({...request(),retry_job_id:first.job_id}).reason,'BUSY_OR_RECOVERY');finish(pass(other));await svc.idle();assert.equal(calls,2);
 }finally{db.close();}
});

test('signal and output-limit results cannot retry even when an older service stored FAIL',async()=>{
 for(const code of [124,125,128,130,137,143,255]){
  const db=new DatabaseSync(':memory:');
  try{
   let calls=0;const svc=createCiService({db,adapters:{'linux-offline':async rev=>{
    calls++;return `POB_CI_RESULT\t${rev}\tunit\t${code}`;
   }}});
   const job=svc.submit(request()).job;await svc.idle();
   assert.equal(svc.result(job.job_id).job.state,'UNVERIFIED');
   const retry={...request(),retry_job_id:job.job_id};
   assert.equal(svc.submit(retry).reason,'RETRY_NOT_TERMINAL_FAILURE');
   assert.equal(svc.submit(request(other)).reason,'BUSY_OR_RECOVERY');
   // Reconstruct a previously recorded ordinary FAIL without changing code
   // or consulting any owner database. Refusal must survive such an upgrade.
   db.prepare("UPDATE pob_ci_jobs SET state='FAIL',reason='PROCESS_FAILED',evidence=? WHERE id=?")
    .run(JSON.stringify({state:'FAIL',stage:'unit',exitCode:code}),job.job_id);
   const before=db.prepare('SELECT * FROM pob_ci_jobs WHERE id=?').get(job.job_id);
   assert.equal(svc.submit(retry).reason,'RETRY_NOT_TERMINAL_FAILURE');
   assert.equal(svc.submit(request()).status,'EXISTS');
   assert.deepEqual(db.prepare('SELECT * FROM pob_ci_jobs WHERE id=?').get(job.job_id),before);
   assert.equal(db.prepare("SELECT count(*) n FROM sqlite_schema WHERE name='pob_ci_attempt_history'").get().n,0);
   assert.equal(calls,1);
  }finally{db.close();}
 }
});

test('idle upgrade and status do not migrate existing database before first actual retry',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'pob-ci-compat-')),path=join(dir,'ci.sqlite');let db;
 try{
  db=new DatabaseSync(path);
  const adapters={'linux-offline':async rev=>'POB_CI_RESULT\t'+rev+'\tunit\t1'};
  let svc=createCiService({db,adapters});const job=svc.submit(request()).job;await svc.idle();
  assert.equal(db.prepare("SELECT count(*) n FROM sqlite_schema WHERE name='pob_ci_attempt_history'").get().n,0);
  db.close();db=null;const before=readFileSync(path);
  db=new DatabaseSync(path);svc=createCiService({db,adapters});
  assert.equal(svc.status().recovery_or_busy,false);assert.equal(svc.result(job.job_id).job.state,'FAIL');
  db.close();db=null;assert.deepEqual(readFileSync(path),before);
  db=new DatabaseSync(path);svc=createCiService({db,adapters});
  assert.equal(svc.submit({...request(),retry_job_id:job.job_id}).status,'QUEUED');await svc.idle();
  assert.equal(db.prepare("SELECT count(*) n FROM pob_ci_attempt_history").get().n,1);
  assert.equal(svc.result(job.job_id).job.state,'FAIL');
 }finally{db?.close();rmSync(dir,{recursive:true,force:true});}
});
