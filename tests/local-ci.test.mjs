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
 const options={platform:'win32',env:{SystemRoot:'C:/Windows',USERPROFILE:'C:/Users/test',COMPUTERNAME:'host',CONTROL_PLANE_API_KEY:'secret',POBLAB_API_TOKEN:'secret'},read:()=>JSON.stringify({vmId:'a'.repeat(8)+'-aaaa-aaaa-aaaa-'+ 'a'.repeat(12),mac:'00155D000001',hostKeyAlias:'pob-ci'}),exists:()=>true,run:async(file,args,opts)=>{calls.push({file,args,opts});return {stdout:calls.length===1?'172.20.1.5\n':calls.length===2?'POB_CI_PROBE_OK pobrunner\n':success()};}};
 const exec=createSshExecutor(options);
 assert.equal(await exec(sha,'linux-poe2-engine'),success());assert.equal(calls.length,3);
 assert.ok(calls[1].args.includes('StrictHostKeyChecking=yes'));assert.ok(calls[1].args.includes('IdentityAgent=none'));assert.ok(calls[1].args.includes('ServerAliveCountMax=2'));assert.deepEqual(calls[1].args.slice(0,4),['-F','none','-T','-n']);assert.ok(calls[1].args.includes('pobrunner@172.20.1.5'));assert.deepEqual(calls[2].args.slice(-3),['run','linux-poe2-engine',sha]);assert.equal(calls[1].opts.env.CONTROL_PLANE_API_KEY,undefined);assert.equal(calls[1].opts.env.POBLAB_API_TOKEN,undefined);assert.equal(calls[1].args.at(-1),'probe');assert.equal(calls[2].opts.timeout,2400000);
 await assert.rejects(exec('main','linux-offline'));assert.equal(calls.length,3);
 let refusedCalls=0; const refused=createSshExecutor({...options,run:async()=>({stdout:++refusedCalls===1?'172.20.1.5':'UNKNOWN'})});await assert.rejects(refused(sha,'linux-offline'),e=>e instanceof CiNotDispatched&&e.message==='CI_PROBE_UNVERIFIED');assert.equal(refusedCalls,2);
 const bad=createSshExecutor({...options,run:async()=>({stdout:'127.0.0.1'})});await assert.rejects(bad(sha,'linux-offline'),e=>e instanceof CiNotDispatched&&e.message==='CI_ADDRESS_INVALID');
 const transport=createSshExecutor({...options,run:async(file,args)=>{if(args.at(-1)==='probe')return {stdout:'POB_CI_PROBE_OK pobrunner'};if(args.includes('run'))throw Error('lost connection');return {stdout:'172.20.1.5'};}});await assert.rejects(transport(sha,'linux-offline'),e=>!(e instanceof CiNotDispatched)&&e.message==='lost connection');
});
test('bounded diagnostic enum only; no raw remote error',()=>{assert.equal(parseCiReceipt(sha,row('engine',1)+'\tLUA_MODULE_MISSING').diagnostic,'LUA_MODULE_MISSING');assert.throws(()=>parseCiReceipt(sha,row('engine',1)+'\t/home/private/key'),/CI_EVIDENCE_INVALID/);assert.throws(()=>parseCiReceipt(sha,success()+'\tUNKNOWN'),/CI_EVIDENCE_INVALID/);});

test('log overflow has a bounded diagnostic',()=>{assert.equal(parseCiReceipt(sha,row('engine',125)+'\tCI_LOG_LIMIT').diagnostic,'CI_LOG_LIMIT');});
