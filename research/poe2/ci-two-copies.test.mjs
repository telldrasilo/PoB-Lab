// SPDX-License-Identifier: GPL-3.0-only
// Disposable source fixtures and substituted native calls. No engine acceptance.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';

const runner=readFileSync(new URL('./run-r1-linux.sh',import.meta.url),'utf8');
const linux={skip:process.platform!=='linux'};
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
function temporary(t){const p=mkdtempSync(join(tmpdir(),'pob2-two-copies-'));t.after(()=>rmSync(p,{recursive:true,force:true}));return p;}
function run(cmd,args,options={}){const r=spawnSync(cmd,args,{encoding:'utf8',timeout:15000,maxBuffer:1024*1024,...options});assert.ifError(r.error);return r;}
function command(cmd,args,options){const r=run(cmd,args,options);assert.equal(r.status,0,r.stderr);return r.stdout;}

test('R3 shell prepares two concurrent trees then one cold tree, also on failures',linux,t=>{
 const parent=temporary(t),source=join(parent,'source');mkdirSync(source);
 command('git',['-C',source,'init','-q']);mkdirSync(join(source,'src'));
 writeFileSync(join(source,'src/Launch.lua'),'return true\n');
 // A complete archive must be staged outside the native 1 MiB file limit.
 writeFileSync(join(source,'src/large.bin'),Buffer.alloc(2*1024*1024,37));
 command('git',['-C',source,'add','.']);
 command('git',['-C',source,'-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm','fixture']);
 const pin=command('git',['-C',source,'rev-parse','HEAD']).trim();
 const stage=runner.match(/^stage_engine\(\) \{[\s\S]*?^\}/m)?.[0];assert.ok(stage);
 const r3=runner.slice(runner.indexOf('stage_parallel() {'),runner.indexOf('profile_end parallel-isolation'));
 assert.ok(r3.includes('stage_parallel reload'));
 const root=join(parent,'code');mkdirSync(join(root,'research/poe2'),{recursive:true});
 writeFileSync(join(root,'research/poe2/inspect-isolation-ci.mjs'),`
import {readdirSync,readFileSync,writeFileSync,appendFileSync} from 'node:fs';
import {join} from 'node:path';
const [work,,,phase]=process.argv.slice(2),mode=process.env.POB_R3_TEST;
const names=readdirSync(work).filter(x=>/^parallel-(accepted|refused|reload)$/.test(x)).sort();
const wanted=phase==='capture'?['parallel-accepted','parallel-refused']:['parallel-reload'];
if(JSON.stringify(names)!==JSON.stringify(wanted))throw Error('COPY_LIMIT');
appendFileSync(join(work,'counts'),names.length+'\\n');
for(const name of names)if(readFileSync(join(work,name,'inspect/src/large.bin')).length!==2097152)throw Error('INCOMPLETE_ARCHIVE');
if(mode===phase+'-fail')process.exit(1);
if(phase==='capture'){
 writeFileSync(join(work,'captured-winner'),'winner');
 if(mode==='source-changed')writeFileSync(join(work,'parallel-accepted/inspect/src/Launch.lua'),'changed');
 if(mode==='runtime-changed')writeFileSync(join(work,'parallel-refused/jit/src/luajit'),'changed');
}else if(readFileSync(join(work,'captured-winner'),'utf8')!=='winner')throw Error('CAPTURE_LOST');
`);
 for(const mode of ['pass','capture-fail','source-changed','runtime-changed','reload-fail']){
  const work=join(parent,mode);mkdirSync(work);mkdirSync(join(work,'pob'));mkdirSync(join(work,'modules'));mkdirSync(join(work,'jit/src'),{recursive:true});
  writeFileSync(join(work,'jit/src/luajit'),'runtime');writeFileSync(join(work,'modules/lua-utf8.so'),'module');
  command('git',['-C',join(work,'pob'),'init','-q']);
  command('git',['-C',join(work,'pob'),'fetch','-q',source,pin]);
  command('git',['-C',join(work,'pob'),'read-tree',pin]);
  assert.equal(existsSync(join(work,'pob/src')),false);
  const script='set -euo pipefail\nwork=$1; root=$2; node=$3; pob=$4; pob_objects="$work/pob"; cli="$work/jit/src/luajit"; offline_parent="net:[1]"\noffline(){ "$@"; }\n'+stage+
   '\nprobe_nested(){ local work=$1; mkdir "$work"; stage_engine "$work"; }\nprobe_nested "$work/nested"\nrm -rf -- "$work/nested"\n'+r3;
  const child=run('bash',['-c',script,'fixture',work,root,process.execPath,pin],{env:{...process.env,POB_R3_TEST:mode}});
  assert.equal(child.status,mode==='pass'?0:1,child.stderr);
  const counts=readFileSync(join(work,'counts'),'utf8').trim().split('\n').map(Number);
  assert.deepEqual(counts,['pass','reload-fail'].includes(mode)?[2,1]:[2]);
  assert.equal(existsSync(join(work,'parallel-reload')),['pass','reload-fail'].includes(mode));
 }
});

test('R3 phased supervisor carries the actual winning candidate into a fresh reload',linux,t=>{
 const parent=temporary(t),source=new URL('./inspect-isolation-ci.mjs',import.meta.url);
 const exact=readFileSync(source,'utf8').replace("'./managed-inspect.mjs'","'./mock.mjs'")
  .replace("'./candidate-fidelity.mjs'",JSON.stringify(new URL('./candidate-fidelity.mjs',import.meta.url).href))
  .replace("'../../src/file-identity.mjs'",JSON.stringify(new URL('../../src/file-identity.mjs',import.meta.url).href));
 const script=join(parent,'inspector.mjs');writeFileSync(script,exact);
 const original=Buffer.from('original synthetic XML'),winner=Buffer.from('actual concurrent winner'),evidence=Buffer.from('semantic evidence');
 const state={game:'poe2',sourceSha256:hash(original),declaredActiveStructure:'VERIFIED_NATIVE_ACTIVE_SUBSET',
  structuralVerification:'PARTIAL',game1_0:'UNVERIFIED',observation:{stats:{TotalDPS:20,Life:100}},structure:{skillGroups:[{index:1,gems:[{level:3}]}]},inventory:[]};
 const result={game:'poe2',status:'APPLIED',baseline:state,after:state,candidatePersistence:'NOT_PERFORMED',independentReimport:'NOT_RUN'};
 const expected={result,evidenceSha256:hash(evidence)};
 writeFileSync(join(parent,'mock.mjs'),`
import {readFile,writeFile,appendFile} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {inflateSync} from 'node:zlib';
const digest=x=>createHash('sha256').update(x).digest('hex'),seen=new Set();
export async function captureSequenceManaged(code,format,env,operations){
 const master=dirname(env.work);await appendFile(join(master,'calls'),'capture\\n');
 if(seen.has(env.work))throw Error('INSPECT_SOURCE_UNSAFE');seen.add(env.work);
 if(process.env.POB_R3_TEST==='uncertain')throw Error('INSPECT_CLOSE_UNCONFIRMED');
 const expected=JSON.parse(await readFile(join(master,'candidate-sequence-apply-expected.json')));
 const bytes=Buffer.from('actual concurrent winner'),evidence=Buffer.from('semantic evidence'),original=inflateSync(Buffer.from(code,'base64url'));
 const rejected=operations[1].level===20;
 await writeFile(join(env.work,'inspect/src/pob2-inspect.xml'),original);
 await writeFile(join(env.work,'inspect/src/pob2-candidate.xml'),rejected?Buffer.alloc(0):bytes);
 await writeFile(join(env.work,'inspect/src/pob2-candidate-evidence.json'),rejected?Buffer.alloc(0):evidence);
 if(!rejected)return {result:expected.result,candidate:{bytes,sha256:digest(bytes),evidenceSha256:digest(evidence)}};
 return {candidate:null,result:{status:'REJECTED',failedStep:2,reason:'R2_GEM_REQUIREMENT',appliedStepsBeforeRefusal:1,steps:[],after:null,comparison:null,candidatePersistence:'NOT_PERFORMED',baseline:expected.result.baseline}};
}
export async function inspectCandidateManaged(code,format,env){
 const master=dirname(env.work),bytes=inflateSync(Buffer.from(code,'base64url'));
 if(bytes.toString()!=='actual concurrent winner')throw Error('WRONG_WINNER');
 await appendFile(join(master,'calls'),'reload\\n');
 const expected=JSON.parse(await readFile(join(master,'candidate-sequence-apply-expected.json')));
 await writeFile(join(env.work,'inspect/src/pob2-inspect.xml'),bytes);
 return {result:{...expected.result.after,sourceSha256:digest(bytes)},evidenceSha256:expected.evidenceSha256};
}
`);
 for(const scenario of ['pass','candidate-changed','reference-oversize','uncertain']){
  const work=join(parent,scenario);mkdirSync(work);
  for(const name of ['accepted','refused'])mkdirSync(join(work,'parallel-'+name,'inspect/src'),{recursive:true});
  writeFileSync(join(work,'r2-synthetic.xml'),original);
  writeFileSync(join(work,'candidate-sequence-apply-expected.json'),JSON.stringify(expected));
  const capture=run(process.execPath,[script,work,'net:[1]','1001','capture'],{env:{...process.env,POB_R3_TEST:scenario}});
  assert.equal(capture.status,scenario==='uncertain'?1:0,capture.stderr);
  assert.equal(readFileSync(join(work,'calls'),'utf8').trim().split('\n').length,3);
  if(scenario==='uncertain'){assert.equal(existsSync(join(work,'parallel-reference.json')),false);continue;}
  assert.equal(capture.stdout,'POB2_MANAGED_PARALLEL_CAPTURE_READY\n');
  assert.deepEqual(readFileSync(join(work,'parallel-candidate.xml')),winner);
  rmSync(join(work,'parallel-accepted'),{recursive:true});rmSync(join(work,'parallel-refused'),{recursive:true});
  mkdirSync(join(work,'parallel-reload/inspect/src'),{recursive:true});
  if(scenario==='candidate-changed')writeFileSync(join(work,'parallel-candidate.xml'),'other');
  if(scenario==='reference-oversize')writeFileSync(join(work,'parallel-reference.json'),Buffer.alloc(512*1024+1));
  const reload=run(process.execPath,[script,work,'net:[1]','1001','reload']);
  assert.equal(reload.status,scenario==='pass'?0:1,reload.stderr);
  assert.equal(readFileSync(join(work,'calls'),'utf8').includes('reload\n'),scenario==='pass');
  if(scenario==='pass')assert.equal(reload.stdout,'POB2_MANAGED_PARALLEL_ISOLATION_PASS\n');
 }
});
