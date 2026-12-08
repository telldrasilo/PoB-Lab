import test from 'node:test';
import assert from 'node:assert/strict';
import {createLocalCi,parseCiReceipt} from '../src/local-ci.mjs';
const sha='a'.repeat(40);
const e={result:'R1_LINUX_SYNTHETIC_REPEAT_PASS',revision:sha,pob:'7d6f530cbdab20389ff8bc6ba97a37ac27f74e41',jit:'2460b3ff93a1c955de3d62cfc825de7d68dc272e',utf:'1bb70d45208d4033dcc75efee968be70534dd3ab',independentReimport:'NOT_RUN',game1_0:'UNVERIFIED',observed:{version:'0.23.1',tree:'0_5',characterClass:'Witch',skill:'Chaos Bolt',life:100,dps:12.5}};
const row=(stage='complete',code=0)=>`POB_CI_RESULT\t${sha}\t${stage}\t${code}`;
const success=()=>JSON.stringify(e)+'\n'+row();
const tick=()=>new Promise(r=>setImmediate(r));
test('success projects only observed fields, no unrelated values',()=>{const r=parseCiReceipt(sha,success());assert.equal(r.state,'PASS');assert.equal(r.observed.dps,12.5);assert.equal(r.windows,'NOT_RUN');});
test('wrong revision, duplicate markers, invalid stats and oversized output rejected',()=>{for(const bad of [success().replace(sha,'b'.repeat(40)),success()+'\n'+row(),success().replace('12.5','0'),success().replace('0.23.1','0.23.2'),'a'.repeat(17000)])assert.throws(()=>parseCiReceipt(sha,bad),/CI_EVIDENCE_INVALID/);});
test('failure and uncertain receipt are distinct',()=>{assert.equal(parseCiReceipt(sha,row('unit',1)).state,'FAIL');assert.equal(parseCiReceipt(sha,row('busy',75)).state,'UNVERIFIED');assert.equal(parseCiReceipt(sha,row('engine',124)).state,'UNVERIFIED');assert.throws(()=>parseCiReceipt(sha,row('complete',0)));});
test('one job, strict SHA, exact result ID, no concurrent dispatch',async()=>{let finish;let calls=0;const ci=createLocalCi(()=>{calls++;return new Promise(r=>finish=r)});assert.throws(()=>ci.submit('main'));const job=ci.submit(sha);assert.throws(()=>ci.submit(sha),/CI_BUSY/);assert.equal(ci.result(job.jobId).state,'RUNNING');await tick();finish(success());await tick();assert.equal(ci.result(job.jobId).state,'PASS');assert.equal(calls,1);assert.throws(()=>ci.result('0'.repeat(36)));});
test('transport uncertainty blocks retry until owner recovery',async()=>{const ci=createLocalCi(()=>Promise.reject(Error('private path')));ci.submit(sha);await tick();assert.equal(ci.status().state,'UNVERIFIED');assert.throws(()=>ci.submit(sha),/CI_RECOVERY_REQUIRED/);assert.ok(!JSON.stringify(ci.status()).includes('private'));});
import {createSshExecutor} from '../src/local-ci-ssh.mjs';
test('fixed host transport, no inherited MCP secrets or forwarding, strict host key',async()=>{
 const calls=[];
 const options={platform:'win32',env:{SystemRoot:'C:/Windows',USERPROFILE:'C:/Users/test',COMPUTERNAME:'host',CONTROL_PLANE_API_KEY:'secret',POBLAB_API_TOKEN:'secret'},read:()=>JSON.stringify({vmId:'a'.repeat(8)+'-aaaa-aaaa-aaaa-'+ 'a'.repeat(12),mac:'00155D000001',hostKeyAlias:'pob-ci'}),exists:()=>true,run:async(file,args,opts)=>{calls.push({file,args,opts});return {stdout:calls.length===1?'172.20.1.5\n':success()};}};
 const exec=createSshExecutor(options);
 assert.equal(await exec(sha),success());assert.equal(calls.length,2);
 assert.ok(calls[1].args.includes('StrictHostKeyChecking=yes'));assert.ok(calls[1].args.includes('IdentityAgent=none'));assert.ok(calls[1].args.includes('ServerAliveCountMax=2'));assert.deepEqual(calls[1].args.slice(0,4),['-F','none','-T','-n']);assert.ok(calls[1].args.includes('pobrunner@172.20.1.5'));assert.deepEqual(calls[1].args.slice(-2),['run',sha]);assert.equal(calls[1].opts.env.CONTROL_PLANE_API_KEY,undefined);assert.equal(calls[1].opts.env.POBLAB_API_TOKEN,undefined);
 await assert.rejects(exec('main'));assert.equal(calls.length,2);
 const bad=createSshExecutor({...options,run:async()=>({stdout:'127.0.0.1'})});await assert.rejects(bad(sha),/CI_ADDRESS_INVALID/);
});
test('bounded diagnostic enum only; no raw remote error',()=>{assert.equal(parseCiReceipt(sha,row('engine',1)+'\tLUA_MODULE_MISSING').diagnostic,'LUA_MODULE_MISSING');assert.throws(()=>parseCiReceipt(sha,row('engine',1)+'\t/home/private/key'),/CI_EVIDENCE_INVALID/);assert.throws(()=>parseCiReceipt(sha,success()+'\tUNKNOWN'),/CI_EVIDENCE_INVALID/);});

test('log overflow has a bounded diagnostic',()=>{assert.equal(parseCiReceipt(sha,row('engine',125)+'\tCI_LOG_LIMIT').diagnostic,'CI_LOG_LIMIT');});
