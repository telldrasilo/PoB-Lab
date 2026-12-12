import test from 'node:test';
import assert from 'node:assert/strict';
import {parseCiReceipt,CiNotDispatched} from '../src/local-ci.mjs';
const sha='a'.repeat(40);
const e={result:'R1_LINUX_SYNTHETIC_REPEAT_PASS',revision:sha,pob:'7d6f530cbdab20389ff8bc6ba97a37ac27f74e41',jit:'2460b3ff93a1c955de3d62cfc825de7d68dc272e',utf:'1bb70d45208d4033dcc75efee968be70534dd3ab',independentReimport:'NOT_RUN',game1_0:'UNVERIFIED',observed:{version:'0.23.1',tree:'0_5',characterClass:'Witch',skill:'Chaos Bolt',life:100,dps:12.5}};
const row=(stage='complete',code=0)=>`POB_CI_RESULT\t${sha}\t${stage}\t${code}`;
const success=()=>JSON.stringify(e)+'\n'+row();
test('success projects only observed fields, no unrelated values',()=>{const r=parseCiReceipt(sha,success());assert.equal(r.state,'PASS');assert.equal(r.observed.dps,12.5);assert.equal(r.windows,'NOT_RUN');});
test('wrong revision, duplicate markers, invalid stats and oversized output rejected',()=>{for(const bad of [success().replace(sha,'b'.repeat(40)),success()+'\n'+row(),success().replace('12.5','0'),success().replace('0.23.1','0.23.2'),'a'.repeat(17000)])assert.throws(()=>parseCiReceipt(sha,bad),/CI_EVIDENCE_INVALID/);});
test('failure and uncertain receipt are distinct',()=>{assert.equal(parseCiReceipt(sha,row('unit',1)).state,'FAIL');assert.equal(parseCiReceipt(sha,row('busy',75)).state,'UNVERIFIED');assert.equal(parseCiReceipt(sha,row('engine',124)).state,'UNVERIFIED');assert.throws(()=>parseCiReceipt(sha,row('complete',0)));});
import {createSshExecutor} from '../src/local-ci-ssh.mjs';
test('fixed host transport, no inherited MCP secrets or forwarding, strict host key',async()=>{
 const calls=[];
 const options={platform:'win32',env:{SystemRoot:'C:/Windows',USERPROFILE:'C:/Users/test',COMPUTERNAME:'host',PROGRAMFILES:'C:/Program Files',SYSTEMROOT:'C:/Windows',PSModulePath:'C:/untrusted/module',PATH:'C:/untrusted/bin',POBLAB_BUILDS_DIR:'secret',CONTROL_PLANE_API_KEY:'secret',POBLAB_API_TOKEN:'secret'},read:()=>JSON.stringify({vmId:'a'.repeat(8)+'-aaaa-aaaa-aaaa-'+ 'a'.repeat(12),mac:'00155D000001',hostKeyAlias:'pob-ci'}),exists:()=>true,run:async(file,args,opts)=>{calls.push({file,args,opts});return {stdout:calls.length===1?'172.20.1.5\n':calls.length===2?'POB_CI_PROBE_OK pobrunner\n':success()};}};
 const exec=createSshExecutor(options);
 assert.equal(await exec(sha,'linux-poe2-engine'),success());assert.equal(calls.length,3);
 assert.ok(calls[1].args.includes('StrictHostKeyChecking=yes'));assert.ok(calls[1].args.includes('IdentityAgent=none'));assert.ok(calls[1].args.includes('ServerAliveCountMax=2'));assert.deepEqual(calls[1].args.slice(0,4),['-F','none','-T','-n']);assert.ok(calls[1].args.includes('pobrunner@172.20.1.5'));assert.deepEqual(calls[2].args.slice(-3),['run','linux-poe2-engine',sha]);assert.equal(calls[1].opts.env.CONTROL_PLANE_API_KEY,undefined);assert.equal(calls[1].opts.env.POBLAB_API_TOKEN,undefined);assert.equal(calls[1].args.at(-1),'probe');assert.equal(calls[0].opts.env.ProgramFiles,'C:/Program Files');assert.ok(calls[0].opts.env.PSModulePath.includes('WindowsPowerShell'));assert.ok(!calls[0].opts.env.PSModulePath.includes('untrusted'));assert.ok(!calls[0].opts.env.Path.includes('untrusted'));assert.equal(calls[0].opts.env.POBLAB_BUILDS_DIR,undefined);assert.equal(calls[2].opts.timeout,2400000);
 await assert.rejects(exec('main','linux-offline'));assert.equal(calls.length,3);
 let refusedCalls=0; const refused=createSshExecutor({...options,run:async()=>({stdout:++refusedCalls===1?'172.20.1.5':'UNKNOWN'})});await assert.rejects(refused(sha,'linux-offline'),e=>e instanceof CiNotDispatched&&e.message==='CI_PROBE_UNVERIFIED');assert.equal(refusedCalls,2);
 const bad=createSshExecutor({...options,run:async()=>({stdout:'127.0.0.1'})});await assert.rejects(bad(sha,'linux-offline'),e=>e instanceof CiNotDispatched&&e.message==='CI_ADDRESS_INVALID');
 const transport=createSshExecutor({...options,run:async(file,args)=>{if(args.at(-1)==='probe')return {stdout:'POB_CI_PROBE_OK pobrunner'};if(args.includes('run'))throw Error('lost connection');return {stdout:'172.20.1.5'};}});await assert.rejects(transport(sha,'linux-offline'),e=>!(e instanceof CiNotDispatched)&&e.message==='lost connection');
});
test('bounded diagnostic enum only; no raw remote error',()=>{assert.equal(parseCiReceipt(sha,row('engine',1)+'\tLUA_MODULE_MISSING').diagnostic,'LUA_MODULE_MISSING');assert.throws(()=>parseCiReceipt(sha,row('engine',1)+'\t/home/private/key'),/CI_EVIDENCE_INVALID/);assert.throws(()=>parseCiReceipt(sha,success()+'\tUNKNOWN'),/CI_EVIDENCE_INVALID/);});

test('log overflow has a bounded diagnostic without confirming scope closure',()=>{const result=parseCiReceipt(sha,row('engine',125)+'\tCI_LOG_LIMIT');assert.equal(result.diagnostic,'CI_LOG_LIMIT');assert.equal(result.state,'UNVERIFIED');});
test('timeout, output-limit and signal-derived statuses stay uncertain across fixed failure stages',()=>{
 for(const stage of ['fetch','revision','unit','engine']){
  for(const code of [124,125,128,130,137,143,255]){
   const result=parseCiReceipt(sha,row(stage,code));
   assert.equal(result.state,'UNVERIFIED',stage+':'+code);assert.equal(result.exitCode,code);
  }
  for(const code of [1,2,126,127])assert.equal(parseCiReceipt(sha,row(stage,code)).state,'FAIL');
 }
});

test('readiness-only probe never dispatches; bounded stage-specific failures',async()=>{
 const base={platform:'win32',env:{SYSTEMROOT:'C:/Windows',USERPROFILE:'C:/Users/test'},read:()=>JSON.stringify({vmId:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',mac:'00155D000001',hostKeyAlias:'pob-ci'}),exists:()=>true};
 let calls=[];
 const ready=createSshExecutor({...base,run:async(file,args)=>{calls.push(args);return {stdout:calls.length===1?'172.20.1.5':'POB_CI_PROBE_OK pobrunner'};}});
 assert.equal(await ready.probe(),'POB_CI_PREFLIGHT_OK');assert.equal(calls.length,2);assert.equal(calls[1].at(-1),'probe');
 for(const [stage,stderr,stdout,expected] of [['vm','CommandNotFoundException private path','','CI_VM_MODULE_UNAVAILABLE'],['vm','VM_ADDRESS_AMBIGUOUS','','CI_VM_ADDRESS_AMBIGUOUS'],['ssh','Permission denied (publickey).','','CI_SSH_AUTH_FAILED'],['ssh','Host key verification failed.','','CI_SSH_HOST_KEY_FAILED'],['ssh','','POB_CI_PROBE_MISSING_COMPONENT','CI_PROBE_COMPONENT_MISSING']]){
   let n=0;const executor=createSshExecutor({...base,run:async()=>{n++;if(stage==='ssh'&&n===1)return {stdout:'172.20.1.5'};throw Object.assign(Error('private'),{stderr,stdout});}});
   await assert.rejects(executor.probe(),e=>e instanceof CiNotDispatched&&e.message===expected);assert.equal(n,stage==='vm'?1:2);
 }
});

import {readFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
const researchDiagnostics=["EXPECTED_IMPORT_REJECTION","INDEPENDENT_SYNTHETIC_IMPORT_MISMATCH","R2_BASELINE_RESTORE_FAILED","R2_BUILD_NOT_READY","R2_CLASS_MISSING","R2_EXPECTED_LOW_INT","R2_EXPECTED_REJECTION","R2_GEM_IDENTITY","R2_GEM_NO_EFFECT","R2_GEM_READBACK","R2_GEM_REQUIREMENT","R2_GEM_REQUIREMENT_UNKNOWN","R2_INVALID_GEM_INDEX","R2_INVALID_GEM_LEVEL","R2_INVALID_LEVEL","R2_ITEM_BASE_DELTA","R2_ITEM_CALC_SLOT","R2_ITEM_FIXTURE","R2_ITEM_IDENTITY","R2_ITEM_LIFE_DELTA","R2_ITEM_MOD_PARSE","R2_ITEM_POOL_CONTEXT","R2_ITEM_READBACK","R2_ITEM_REQUIREMENT","R2_ITEM_REQUIREMENT_UNKNOWN","R2_ITEM_SLOT","R2_ITEM_SLOT_OCCUPIED","R2_LEVEL_NO_EFFECT","R2_LEVEL_READBACK","R2_MUTATION_RELOAD_MISMATCH","R2_POSITIVE_FIXTURE_REQUIREMENT","R2_REJECTED_MUTATION_CHANGED_BUILD","R2_SCRIPT_PATH","R2_UNEXPECTED_FIXTURE","R2_UNSUPPORTED_GEM","REJECTED_IMPORT_LEFT_BUILD_ACTIVE","REJECTION_RECOVERY_FAILED"];
test('fixed R1/R2 diagnostic codes are accepted but arbitrary suffixes are not',()=>{
 for(const code of researchDiagnostics)assert.equal(parseCiReceipt(sha,row('engine',1)+'\t'+code).diagnostic,code);
 for(const code of ['R2_ARBITRARY_SECRET','R2_ITEM_LIFE_DELTA extra','R2_ITEM_LIFE_DELTA\nprivate'])assert.throws(()=>parseCiReceipt(sha,row('engine',1)+'\t'+code),/CI_EVIDENCE_INVALID/);
});
test('guest diagnostic classifier matches the host enum without returning log text',{skip:process.platform!=='linux'},()=>{
 const source=readFileSync(new URL('../scripts/ci/pob-ci-ssh.sh',import.meta.url),'utf8');
 const start=source.indexOf('diagnose() {'),end=source.indexOf('\n# Bound captured output',start);
 assert.ok(start>=0&&end>start);
 const dir=mkdtempSync(join(tmpdir(),'pob-ci-diag-'));
 try{
  const file=join(dir,'synthetic.log');
  const classify=line=>{
   writeFileSync(file,line);
   const p=spawnSync('/bin/bash',['-c',source.slice(start,end)+'\nlog="$1"; diagnose','fixture',file],{encoding:'utf8',timeout:5000});
   assert.equal(p.status,0,p.stderr);return p.stdout;
  };
  for(const code of researchDiagnostics)assert.equal(classify('/tmp/synthetic/fixture.lua:1: '+code+'\nstack traceback:\n'),code);
  for(const line of ['R2_ITEM_LIFE_DELTA\n','fixture: R2_ITEM_LIFE_DELTA extra\n','fixture: R2_ARBITRARY_SECRET\n','private data\n'])assert.equal(classify(line),'UNKNOWN');
 }finally{rmSync(dir,{recursive:true,force:true});}
});

const enginePhases=["ENGINE_PHASE_BOOTSTRAP","ENGINE_PHASE_BASELINE","ENGINE_PHASE_IMPORT","ENGINE_PHASE_GEM","ENGINE_PHASE_EQUIPMENT","ENGINE_PHASE_PASSIVE","ENGINE_PHASE_REIMPORT","ENGINE_PHASE_EVIDENCE"];
test('stable phase diagnostics are bounded, existing failure receipts stay compatible',()=>{
 for(const phase of enginePhases)assert.deepEqual(parseCiReceipt(sha,row('engine',1)+'\t'+phase),{state:'FAIL',stage:'engine',exitCode:1,diagnostic:phase});
 assert.throws(()=>parseCiReceipt(sha,row('engine',1)+'\tENGINE_PHASE_PRIVATE_DATA'),/CI_EVIDENCE_INVALID/);
 assert.equal(parseCiReceipt(sha,row('engine',1)+'\tUNKNOWN').diagnostic,'UNKNOWN');
});
test('engine-only phase fallback preserves specific error precedence and rejects arbitrary data',{skip:process.platform!=='linux'},()=>{
 const source=readFileSync(new URL('../scripts/ci/pob-ci-ssh.sh',import.meta.url),'utf8');
 const start=source.indexOf('diagnose() {'),end=source.indexOf('\n# Bound captured output',start);
 assert.ok(start>=0&&end>start);
 const dir=mkdtempSync(join(tmpdir(),'pob-ci-phase-'));
 try{
  const file=join(dir,'synthetic.log');
  function classify(body,engine=true){
   writeFileSync(file,body);
   const p=spawnSync('/bin/bash',['-c',source.slice(start,end)+'\nlog="$1"; if [[ $2 == engine ]]; then diagnose "$log"; else diagnose; fi','fixture',file,engine?'engine':'unit'],{encoding:'utf8',timeout:5000});
   assert.equal(p.status,0,p.stderr);return p.stdout;
  }
  for(const phase of enginePhases)assert.equal(classify('POB_CI_PHASE '+phase+'\nunknown runtime error\n'),phase);
  assert.equal(classify('POB_CI_PHASE ENGINE_PHASE_GEM\nPOB_CI_PHASE ENGINE_PHASE_EQUIPMENT\nunknown runtime error\n'),'ENGINE_PHASE_EQUIPMENT');
  assert.equal(classify('POB_CI_PHASE ENGINE_PHASE_EQUIPMENT\nfixture.lua:1: R2_ITEM_LIFE_DELTA\n'),'R2_ITEM_LIFE_DELTA');
  assert.equal(classify('POB_CI_PHASE ENGINE_PHASE_EQUIPMENT\nfixture.lua:1: INVALID_STATS\n'),'INVALID_STATS');
  assert.equal(classify('POB_CI_PHASE ENGINE_PHASE_EQUIPMENT\n',false),'UNKNOWN');
  for(const body of ['POB_CI_PHASE ENGINE_PHASE_PRIVATE_DATA\n','POB_CI_PHASE ENGINE_PHASE_EQUIPMENT secret\n','private POB_CI_PHASE ENGINE_PHASE_GEM\n'])assert.equal(classify(body),'UNKNOWN');
 }finally{rmSync(dir,{recursive:true,force:true});}
});
