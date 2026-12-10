// SPDX-License-Identifier: GPL-3.0-only
// Bookkeeping/staging tests with recorded public rows and small Git fixtures.
// These tests do not execute or establish fresh native numerical acceptance.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,linkSync,mkdirSync,mkdtempSync,readFileSync,rmSync,statSync,symlinkSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {PUBLIC_CAMPAIGN_PINS,parsePublicCiReceipt} from '../../src/public-ci-receipt.mjs';
import {parsePublicEndgameCiReceipt} from '../../src/public-endgame-ci-receipt.mjs';
import {createPublicLinuxCompletion,createPublicLinuxPreparationFailure,
 publicLinuxCaseClosed,readPublicLinuxCase} from './public-linux-qualification.mjs';

const revision='a'.repeat(40),pins=Object.values(PUBLIC_CAMPAIGN_PINS);
const emitter=fileURLToPath(new URL('./public-linux-qualification.mjs',import.meta.url));
const campaign=JSON.parse(readFileSync(new URL('./fixtures/public/campaign.baseline.json',import.meta.url),'utf8')).cases;
const endgame=JSON.parse(readFileSync(new URL('./fixtures/public/gemling100.baseline.json',import.meta.url),'utf8')).case;
const rows=kind=>structuredClone(kind==='campaign'?campaign:[endgame]);
const failure=(fixture,reason='INSPECT_ENGINE_FAILED')=>({fixture,result:'FAIL',reason,component:null,
 phase:'ENGINE_PHASE_EVIDENCE',...(fixture==='gemling100'?{diagnostic:null}:{})});
function temporary(t){const p=mkdtempSync(join(tmpdir(),'pob2-public-bookkeeping-'));t.after(()=>rmSync(p,{recursive:true,force:true}));return p;}
function store(work,kind,row,rc=row.result==='FAIL'?1:0,source='case'){
 const name=source==='baseline'?row.fixture+'-baseline-case.json':kind==='endgame'?'endgame-case.json':row.fixture+'-case.json';
 writeFileSync(join(work,name),JSON.stringify(row)+'\n',{mode:0o600});
 writeFileSync(join(work,row.fixture+'-exit'),String(rc)+'\n',{mode:0o600});
 return join(work,name);
}
function parsed(kind,result){
 const stage=kind==='campaign'?'public-complete':'endgame-complete';
 const text=JSON.stringify(result.envelope)+'\nPOB_CI_RESULT\t'+revision+'\t'+stage+'\t'+result.exitCode;
 return (kind==='campaign'?parsePublicCiReceipt:parsePublicEndgameCiReceipt)(revision,text);
}
function cli(args){return spawnSync(process.execPath,[emitter,...args],{encoding:'utf8',timeout:5000,maxBuffer:65536});}

test('shared completion preserves the complete recorded fixed rows and existing host contracts',t=>{
 for(const kind of ['campaign','endgame']){
  const work=temporary(t),cases=rows(kind);for(const row of cases)store(work,kind,row);
  const result=createPublicLinuxCompletion(kind,work,revision,pins);
  assert.equal(result.exitCode,0);assert.equal(parsed(kind,result).state,'PASS');
  assert.deepEqual(kind==='campaign'?result.envelope.cases:[result.envelope.case],cases);
  const native=store(work,kind,cases[0],0,'baseline');
  assert.deepEqual(readPublicLinuxCase(kind,work,cases[0].fixture,'baseline',0),cases[0]);
  assert.ok(statSync(native).size>0);
 }
});

test('early preparation refusal needs no writable workspace and never claims native PASS',t=>{
 for(const kind of ['campaign','endgame']){
  const work=join(temporary(t),'not-created');
  const result=createPublicLinuxPreparationFailure(kind,work,revision,pins,'BASELINE_ARCHIVE',2,0);
  assert.equal(parsed(kind,result).state,'FAIL');assert.equal(existsSync(work),false);
  const cases=kind==='campaign'?result.envelope.cases:[result.envelope.case];
  assert.ok(cases.every(row=>row.result==='FAIL'&&row.phase==='ENGINE_PHASE_BOOTSTRAP'&&!Object.hasOwn(row,'stats')));
  assert.deepEqual(result.diagnostic,{result:'POB2_PUBLIC_LINUX_PREPARATION_FAILURE_V1',recipe:kind,
   stage:'BASELINE_ARCHIVE',diagnostic:'PREPARATION_FAILED',exitCode:2});
  const child=cli(['prepare',kind,work,revision,...pins,'BASELINE_ARCHIVE','2','0']);
  assert.ifError(child.error);assert.equal(child.status,1);
  assert.deepEqual(JSON.parse(child.stdout),result.envelope);
  assert.deepEqual(JSON.parse(child.stderr),result.diagnostic);
  assert.ok(!child.stderr.includes(work));
 }
});

test('a later preparation refusal preserves already completed PASS or confirmed FAIL rows',t=>{
 for(const first of [rows('campaign')[0],failure('oracle25')]){
  const work=temporary(t);store(work,'campaign',first);
  const result=createPublicLinuxPreparationFailure('campaign',work,revision,pins,'BASELINE_ARCHIVE',1,1);
  assert.deepEqual(result.envelope.cases[0],first);
  assert.equal(result.envelope.cases[1].phase,'ENGINE_PHASE_BOOTSTRAP');
  assert.equal(parsed('campaign',result).state,'FAIL');
 }
});

test('uncertain close and raw timeout evidence cannot become ordinary preparation failure',t=>{
 for(const reason of ['INSPECT_TIMEOUT','INSPECT_CLOSE_UNCONFIRMED']){
  const work=temporary(t),row=failure('oracle25',reason);store(work,'campaign',row);
  assert.equal(publicLinuxCaseClosed(row),false);
  assert.throws(()=>createPublicLinuxPreparationFailure('campaign',work,revision,pins,'WORKER_ARCHIVE',2,1));
  const child=cli(['case','campaign',work,'oracle25','case','1']);
  assert.equal(child.status,2);assert.equal(child.stdout,'');
  assert.equal(child.stderr,'POB2_PUBLIC_LINUX_EVIDENCE_UNVERIFIED\n');
 }
 for(const status of [124,125,128,130,137,143,255]){
  assert.throws(()=>createPublicLinuxPreparationFailure('campaign','unused',revision,pins,'BUILD_JIT',status,0));
 }
});

test('bounded case parsing refuses malformed bytes, oversized, linked or mismatched records',t=>{
 const work=temporary(t),row=rows('campaign')[0];
 let path=store(work,'campaign',row);
 for(const bytes of [JSON.stringify(row)+'\n{}',JSON.stringify({...row,privatePath:'/private/marker'}),
  'x'.repeat(8193),Buffer.from([0xff,0xfe]),
  JSON.stringify(row).replace('"fixture":','"fixture":"duplicate","fixture":')]){
  writeFileSync(path,bytes);assert.throws(()=>readPublicLinuxCase('campaign',work,row.fixture,'case',0));
 }
 path=store(work,'campaign',row);assert.throws(()=>readPublicLinuxCase('campaign',work,row.fixture,'case',1));
 assert.throws(()=>readPublicLinuxCase('campaign',work,row.fixture,'case',124));
 linkSync(path,join(work,'linked'));assert.throws(()=>readPublicLinuxCase('campaign',work,row.fixture,'case',0));
});

test('Linux file admission refuses symbolic aliases and nonblocking FIFO records',
 {skip:process.platform!=='linux'?'Linux O_NOFOLLOW/O_NONBLOCK admission; no Windows symlink privilege assumed':false},t=>{
 const work=temporary(t),row=rows('campaign')[0],path=join(work,row.fixture+'-case.json');
 const other=join(work,'other');writeFileSync(other,JSON.stringify(row));symlinkSync(other,path);
 assert.throws(()=>readPublicLinuxCase('campaign',work,row.fixture,'case',0));
 rmSync(path);
 const fifo=spawnSync('mkfifo',[path],{encoding:'utf8',timeout:5000});
 assert.ifError(fifo.error);assert.equal(fifo.status,0,fifo.stderr);
 const child=cli(['case','campaign',work,row.fixture,'case','0']);
 assert.ifError(child.error);assert.equal(child.status,2);assert.equal(child.stdout,'');
 assert.equal(child.stderr,'POB2_PUBLIC_LINUX_EVIDENCE_UNVERIFIED\n');
});

test('bad pins, stage, revision and prior evidence are sanitized and cannot emit an envelope',t=>{
 const work=temporary(t);
 const args=['prepare','campaign',work,revision,...pins,'/private/marker','2','0'];
 for(const changed of [args,args.map((v,i)=>i===3?'bad':v),args.map((v,i)=>i===4?'b'.repeat(40):v)]){
  const child=cli(changed);assert.equal(child.status,2);assert.equal(child.stdout,'');
  assert.equal(child.stderr,'POB2_PUBLIC_LINUX_EVIDENCE_UNVERIFIED\n');
 }
 for(const rc of [0,124,137]){
  store(work,'campaign',failure('oracle25'),rc);
  assert.throws(()=>createPublicLinuxPreparationFailure('campaign',work,revision,pins,'BASELINE_ARCHIVE',2,1));
 }
});

test('actual runner EXIT traps emit once for preparation and retain uncertain owned work',
 {skip:process.platform!=='linux'},t=>{
 for(const kind of ['campaign','endgame']){
  const source=readFileSync(new URL('./run-public-'+kind+'-linux.sh',import.meta.url),'utf8');
  const trap=source.match(/^finish\(\) \{[\s\S]*?^\}\ntrap finish EXIT$/m)?.[0];assert.ok(trap);
  for(const [phase,status,cleanup,expected] of [['prepare',2,1,1],['evidence',1,0,1],
   ...[124,125,128,130,137,143,255].map(code=>['prepare',code,1,code])]){
   const parent=temporary(t),work=join(parent,'owned'),other=join(parent,'unrelated');mkdirSync(work);mkdirSync(other);
   const script='set -euo pipefail\n'+
    'work=$1; node=$2; emitter=$3; profile=$4; revision=$5; pob=$6; jit=$7; utf=$8; phase=$9; status=${10}; cleanup_allowed=${11}\n'+
    'stage=BASELINE_ARCHIVE; completed=0\n'+trap+'\nprepare_fixture() { return "$status"; }\nprepare_fixture\n';
   const child=spawnSync('bash',['-c',script,'test',work,process.execPath,emitter,kind,revision,...pins,phase,String(status),String(cleanup)],
    {encoding:'utf8',timeout:5000,maxBuffer:65536});
   assert.ifError(child.error);assert.equal(child.status,expected,child.stderr);assert.equal(existsSync(other),true);
   if(phase==='prepare'&&status===2){
    const e=JSON.parse(child.stdout);assert.equal(parsed(kind,{envelope:e,exitCode:1}).state,'FAIL');
    assert.equal(child.stdout.trim().split('\n').length,1);assert.equal(existsSync(work),false);
   }else{
    assert.equal(child.stdout,'');assert.equal(existsSync(work),true);
    assert.match(child.stderr,/POB2_PUBLIC_LINUX_INNER_CLEANUP_WITHHELD_UNCERTAIN/);
   }
  }
 }
});

test('no-checkout fetch plus populated index verifies two complete independent archives',
 {skip:process.platform!=='linux'},t=>{
 const work=temporary(t),source=join(work,'source'),objects=join(work,'objects');mkdirSync(source);mkdirSync(objects);
 const command=(cmd,args,options={})=>{
  const result=spawnSync(cmd,args,{encoding:'utf8',timeout:5000,maxBuffer:1024*1024,...options});
  assert.ifError(result.error);assert.equal(result.status,0,result.stderr);return result.stdout;
 };
 command('git',['-C',source,'init','-q']);
 for(const [path,bytes] of [['src/Launch.lua','return true\n'],['src/TreeData/fixed.png','image-bytes'],['runtime/lua/xml.lua','return {}\n']]){
  mkdirSync(join(source,path,'..'),{recursive:true});writeFileSync(join(source,path),bytes);
 }
 command('git',['-C',source,'add','.']);
 command('git',['-C',source,'-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm','fixture']);
 const pin=command('git',['-C',source,'rev-parse','HEAD']).trim();
 command('git',['-C',objects,'init','-q']);
 command('git',['-C',objects,'fetch','-q','--depth=1',pathToFileURL(source).href,pin]);
 assert.equal(command('git',['-C',objects,'rev-parse','FETCH_HEAD']).trim(),pin);
 command('git',['-C',objects,'read-tree',pin]);
 assert.equal(existsSync(join(objects,'src')),false);
 const archive=command('git',['-C',objects,'archive',pin],{encoding:null});
 const diff=path=>spawnSync('git',['--git-dir='+join(objects,'.git'),'--work-tree='+path,'diff','--quiet',pin,'--'],{timeout:5000});
 for(const trial of ['first','second']){
  const dest=join(work,trial);mkdirSync(dest);command('tar',['-xf','-','-C',dest],{input:archive});
  assert.equal(diff(dest).status,0);assert.equal(statSync(join(dest,'src/Launch.lua')).nlink,1);
 }
 assert.notEqual(statSync(join(work,'first/src/Launch.lua')).ino,statSync(join(work,'second/src/Launch.lua')).ino);
 writeFileSync(join(work,'first/src/Launch.lua'),'changed\n');
 assert.equal(diff(join(work,'first')).status,1);assert.equal(diff(join(work,'second')).status,0);
});

test('actual public schedule releases closed failure copies before the next archive',
 {skip:process.platform!=='linux'},t=>{
 for(const kind of ['campaign','endgame']){
  const source=readFileSync(new URL('./run-public-'+kind+'-linux.sh',import.meta.url),'utf8');
  const marker=kind==='campaign'?'for fixture in oracle25 mercenary41; do':'stage=BASELINE_ARCHIVE\n';
  const start=source.indexOf(marker);assert.ok(start>0);
  for(const mode of ['pass','baseline-fail','worker-fail','uncertain','cleanup-fail']){
   const parent=temporary(t),work=join(parent,'owned'),inputs=join(parent,'inputs');
   mkdirSync(work);mkdirSync(inputs);
   for(const row of rows(kind)){
    for(const phase of ['baseline','worker']){
     const failed=(mode==='baseline-fail'&&phase==='baseline')||
      (['worker-fail','uncertain'].includes(mode)&&phase==='worker');
     const value=failed?failure(row.fixture,mode==='uncertain'?'INSPECT_CLOSE_UNCONFIRMED':'INSPECT_ENGINE_FAILED'):row;
     writeFileSync(join(inputs,row.fixture+'-'+phase+'.json'),JSON.stringify(value)+'\n');
     writeFileSync(join(inputs,row.fixture+'-'+phase+'.code'),failed?'1':'0');
    }
   }
   const setup=`set -euo pipefail
work=$1; inputs=$2; realnode=$3; emitter=$4; profile=$5; revision=$6; pob=$7; jit=$8; utf=$9; mode=\${10}
root=$inputs; node=mock_node; offline_parent='net:[1]'; completed=0
phase=prepare; cleanup_allowed=1; baseenv=()
fixture=gemling100
count_copies(){
 n=$(find "$work" -type d -name inspect | wc -l)
 printf '%s\\n' "$n" >> "$work/counts"
 if (( n > 2 )); then echo COPY_LIMIT >&2; return 87; fi
}
stage_trial(){ mkdir -p "$work/$fixture-$1/inspect"; count_copies; }
verify_trial(){ [[ -d "$work/$fixture-$1/inspect" ]]; }
git(){ return 0; }
offline(){ "$@"; }
timeout(){ shift 2; "$@"; }
rm(){
 if [[ $mode == cleanup-fail && $* == *-first* ]]; then echo DELETE_FAILED >&2; return 53; fi
 command rm "$@"
}
mock_node(){
 if [[ $1 == "$emitter" ]]; then "$realnode" "$@"; return; fi
 local part=baseline
 if [[ $1 == */public-readonly-runtime-check.mjs ]]; then
   part=worker
   mkdir -p "$work/$fixture-scratch/snapshot/inspect"
   count_copies
   if [[ $mode != uncertain ]]; then command rm -rf "$work/$fixture-scratch/snapshot"; fi
 fi
 cat "$inputs/$fixture-$part.json"
 return "$(cat "$inputs/$fixture-$part.code")"
}
`;
   const child=spawnSync('bash',['-c',setup+source.slice(start),'test',work,inputs,process.execPath,
    emitter,kind,revision,...pins,mode],{encoding:'utf8',timeout:10000,maxBuffer:65536});
   assert.ifError(child.error);
   assert.doesNotMatch(child.stderr,/COPY_LIMIT/);
   const counts=readFileSync(join(work,'counts'),'utf8').trim().split('\n').map(Number);
   assert.equal(Math.max(...counts),2);
   assert.equal(child.status,mode==='pass'?0:mode==='cleanup-fail'?53:1,child.stderr);
   const fixture=rows(kind)[0].fixture;
   if(mode==='cleanup-fail'){
    assert.match(child.stderr,/DELETE_FAILED/);assert.equal(child.stdout,'');
    assert.equal(existsSync(join(work,fixture+'-worker')),false);
   }else if(mode==='uncertain'){
    assert.match(child.stderr,/EVIDENCE_UNVERIFIED/);assert.equal(child.stdout,'');
    assert.equal(existsSync(join(work,fixture+'-worker')),true);
    if(kind==='campaign')assert.equal(existsSync(join(work,'mercenary41-first')),false);
   }else{
    for(const row of rows(kind))for(const role of ['first','second','worker'])
     assert.equal(existsSync(join(work,row.fixture+'-'+role)),false);
    const envelope=JSON.parse(child.stdout.split('\n')[0]);
    assert.equal(parsed(kind,{envelope,exitCode:child.status}).state,mode==='pass'?'PASS':'FAIL');
   }
  }
 }
});

import {DatabaseSync} from 'node:sqlite';
import {createCiService} from '../../src/local-ci-queue.mjs';
test('confirmed preparation failure releases the existing queue and preserves the failed record',async()=>{
 for(const kind of ['campaign','endgame']){
  const db=new DatabaseSync(':memory:');
  try{
   const recipe='linux-poe2-public-'+kind,stage=kind==='campaign'?'public-complete':'endgame-complete';
   const service=createCiService({db,adapters:{[recipe]:async sha=>{
    const result=createPublicLinuxPreparationFailure(kind,'unused',sha,pins,'BASELINE_ARCHIVE',2,0);
    return JSON.stringify(result.envelope)+'\nPOB_CI_RESULT\t'+sha+'\t'+stage+'\t1\n';
   }}});
   const first=service.submit({recipe,revision});assert.equal(first.status,'QUEUED');
   await service.idle();
   const result=service.result(first.job.job_id);
   assert.equal(result.job.state,'FAIL');assert.equal(service.status().recovery_or_busy,false);
   assert.equal(service.status().active,null);
   const next=service.submit({recipe,revision:'b'.repeat(40)});assert.equal(next.status,'QUEUED');
   await service.idle();
   assert.deepEqual(service.result(first.job.job_id),result);
   assert.equal(service.status().recovery_or_busy,false);
   assert.equal(db.prepare('SELECT count(*) n FROM pob_ci_jobs').get().n,2);
  }finally{db.close();}
 }
});
