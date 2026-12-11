// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {runInspectionChild} from './inspect-process.mjs';
const run=(source,opts={})=>runInspectionChild(process.execPath,['-e',source],{
 cwd:process.cwd(),env:{},timeoutMs:5000,...opts});
test('actual child gets EOF, scrubbed environment and returns only stdout',async()=>{
 const result=await run("process.stdin.resume();process.stdin.on('end',()=>{process.stderr.write('private diagnostic');process.stdout.write(String(Object.hasOwn(process.env,'POB_TEST_SECRET'))+' ok')})");
 assert.equal(result,'false ok');
});
test('actual child failure returns only fixed error and allowlisted phase',async()=>{
 await assert.rejects(run("process.stderr.write('POB_CI_PHASE ENGINE_PHASE_IMPORT\\nsecret text');process.exitCode=3"),e=>
  e.message==='INSPECT_ENGINE_FAILED'&&e.phase==='ENGINE_PHASE_IMPORT'&&!String(e).includes('secret'));
});
test('Build Lab diagnostic is failure-only and restricted to one bounded marker',async()=>{
 const token='POE2_BUILD_LAB_ASSERT_V1\tBUILD_LAB_BOOTSTRAP';
 const fail=(text,opts)=>run("process.stderr.write("+JSON.stringify(text)+");process.exitCode=1",opts);
 for(const text of [token+' /private/root',token+'\n'+token,token+'x','prefix '+token])
  await assert.rejects(fail(text,{buildLabDiagnostics:true}),e=>e.diagnostic===null);
 await assert.rejects(fail(token,{}),e=>e.diagnostic===null);
 await assert.rejects(fail(token+'\n/private/root',{buildLabDiagnostics:true}),e=>
  e.message==='INSPECT_ENGINE_FAILED'&&e.diagnostic==='BUILD_LAB_BOOTSTRAP'&&!String(e).includes('/private'));
});
test('bounded combined output, fatal UTF-8 and absolute deadline',async()=>{
 await assert.rejects(run("process.stdout.write('a'.repeat(800));process.stderr.write('b'.repeat(800))",{outputLimit:1024}),/INSPECT_OUTPUT_LIMIT/);
 await assert.rejects(run("process.stdout.write(Buffer.from([255]))"),/INSPECT_INVALID_UTF8/);
 await assert.rejects(run("setInterval(()=>process.stderr.write('.'),20)",{timeoutMs:1000}),/INSPECT_TIMEOUT/);
});
test('spawn failure, invalid bounds and subsequent fresh child',async()=>{
 await assert.rejects(runInspectionChild('/not-an-existing-executable',[],{cwd:process.cwd(),env:{},timeoutMs:5000}),/INSPECT_SPAWN_FAILED/);
 assert.throws(()=>run('',{timeoutMs:90001}),/INSPECT_INVALID_LIMIT/);
 assert.equal(await run("process.stdout.write('fresh')"),'fresh');
});

test('only one exact allowlisted child assertion marker survives failure sanitization',async()=>{
 const failure=diagnostic=>run("process.stderr.write("+JSON.stringify(diagnostic)+");process.exitCode=1");
 const valid='POB2_ENGINE_ASSERT_V1\tR2_ITEM_MOD_PARSE';
 await assert.rejects(failure(valid+'\nsecret path'),e=>e.message==='INSPECT_ENGINE_FAILED'&&
  e.diagnostic==='R2_ITEM_MOD_PARSE'&&!String(e).includes('secret'));
 await assert.rejects(failure('POB2_ENGINE_ASSERT_V1\tR2_ITEM_FIXTURE'),e=>e.message==='INSPECT_ENGINE_FAILED'&&e.diagnostic==='R2_ITEM_FIXTURE');
 for(const code of ['R2_ITEM_SLOT','R2_ITEM_CALC_SLOT'])
  await assert.rejects(failure('POB2_ENGINE_ASSERT_V1\t'+code),e=>e.message==='INSPECT_ENGINE_FAILED'&&e.diagnostic===code);
 for(const marker of [valid+'\n'+valid,valid+' extra','POB2_ENGINE_ASSERT_V1\tR2_PRIVATE_SECRET',
  'prefix '+valid])
  await assert.rejects(failure(marker),e=>e.message==='INSPECT_ENGINE_FAILED'&&e.diagnostic===null);
});

test('concurrent actual children isolate partial failure output from successful response',async()=>{
 const outcomes=await Promise.allSettled([
  run("process.stdout.write('discarded partial output');process.stderr.write('POB_CI_PHASE ENGINE_PHASE_IMPORT\\nprivate diagnostic');process.exitCode=1",{timeoutMs:10000}),
  run("process.stdout.write('independent success')",{timeoutMs:10000})
 ]);
 assert.equal(outcomes[0].status,'rejected');
 assert.equal(outcomes[0].reason.message,'INSPECT_ENGINE_FAILED');
 assert.equal(outcomes[0].reason.phase,'ENGINE_PHASE_IMPORT');
 assert(!String(outcomes[0].reason).includes('discarded partial output'));
 assert(!String(outcomes[0].reason).includes('private diagnostic'));
 assert.deepEqual(outcomes[1],{status:'fulfilled',value:'independent success'});
 assert.equal(await run("process.stdout.write('fresh after parallel failure')"),'fresh after parallel failure');
});


test('component is an exact bounded failure-only marker, never raw diagnostics',async()=>{
 const failure=lines=>run("process.stderr.write("+JSON.stringify(lines)+");process.exitCode=1");
 const phase='POB_CI_PHASE ENGINE_PHASE_IMPORT\n',marker='POB2_ENGINE_COMPONENT_V1\t';
 for(const component of ['TREE','GEM','ITEM','SELECTION','DECLARATION','RECORD']){
  await assert.rejects(failure(phase+marker+component+'\nprivate text'),e=>
   e.message==='INSPECT_ENGINE_FAILED'&&e.phase==='ENGINE_PHASE_IMPORT'&&e.component===component&&
   e.diagnostic===null&&!String(e).includes('private'));
 }
 for(const bad of [marker+'TREE\n'+marker+'GEM',marker+'TREE extra',marker+'PRIVATE',
  'prefix '+marker+'ITEM']){
  await assert.rejects(failure(phase+bad),e=>e.message==='INSPECT_ENGINE_FAILED'&&e.component===undefined);
 }
 await assert.rejects(failure(marker+'TREE'),e=>e.component===undefined);
 await assert.rejects(failure('POB_CI_PHASE ENGINE_PHASE_BOOTSTRAP\n'+marker+'TREE'),e=>e.component===undefined);
 const success=await run("process.stderr.write("+JSON.stringify(phase+marker+'TREE')+");process.stdout.write('ok')");
 assert.equal(success,'ok');
});

test('fixed worker input uses bounded bytes and EOF; old ignored stdin unchanged',async()=>{
 const input=Buffer.from('test-only-pob-request');
 const value=await run("let parts=[];process.stdin.on('data',c=>parts.push(c));process.stdin.on('end',()=>process.stdout.write(Buffer.concat(parts)))",{input});
 assert.equal(value,input.toString());
 assert.throws(()=>run('',{input:Buffer.alloc(65537)}),/INSPECT_INVALID_LIMIT/);
 assert.throws(()=>run('',{input:'not bytes'}),/INSPECT_INVALID_LIMIT/);
});
