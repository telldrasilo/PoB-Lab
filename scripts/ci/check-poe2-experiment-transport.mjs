// SPDX-License-Identifier: GPL-3.0-only
// Owner-local public fixture only. The protected binding is not published
// and the fixture's export is verified but never printed.
import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {admitPoe2ExperimentTransport} from '../../src/poe2-readonly-startup.mjs';
import {createBuildExperimentService} from '../../research/poe2/build-experiment-result.mjs';
import {decodeExperimentSource,decodeExperimentTrial,digest,experimentProfile} from '../../research/poe2/build-experiment-contract.mjs';
import {lookupTechniques} from '../../research/poe2/build-techniques.mjs';

const repo='D:/PoB-Lab-Git';
const folder=join(process.env.LOCALAPPDATA??'', 'PoB-CI-Host');
const read=path=>JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,''));
try{
 const [encoded,revision,mode,...extra]=process.argv.slice(2);
 assert.ok(process.platform==='win32'&&extra.length===0&&[undefined,'--probe-only'].includes(mode));
 assert.match(encoded,/^[A-Za-z0-9_-]{1,1000}$/);assert.match(revision,/^[a-f0-9]{40}$/);
 const bytes=Buffer.from(encoded,'base64url');
 assert.equal(bytes.toString('base64url'),encoded);
 const receipt=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
 assert.deepEqual(Object.keys(receipt).sort(),['codeDigest','projectRevision','result','runtimeDigest']);
 assert.equal(receipt.result,'POE2_EXPERIMENT_GUEST_INSTALLED');
 assert.equal(receipt.projectRevision,revision);
 const old=read(join(folder,'poe2-build-lab.json'));
 assert.equal(receipt.runtimeDigest,old.runtimeDigest);
 const {vmId,mac,hostKeyAlias}=read(join(repo,'workspace/secrets/pob-ci-host.json'));
 const binding={vmId,mac,hostKeyAlias,projectRevision:revision,codeDigest:receipt.codeDigest,runtimeDigest:receipt.runtimeDigest};
 assert.deepEqual([binding.vmId,binding.mac,binding.hostKeyAlias],[old.vmId,old.mac,old.hostKeyAlias]);
 const run=await admitPoe2ExperimentTransport(binding);
 await run.probe();
 if(mode==='--probe-only'){
  console.log('POE2_EXPERIMENT_SSH_PROBE_PASS');
 }else{
  const phases=[];
  const experiment=createBuildExperimentService({runIsolatedTrial:wire=>{
   phases.push(decodeExperimentTrial(wire).phase);
   return run(wire);
  }});
  const profileId=experimentProfile.id;
  const techniques=lookupTechniques({kind:'techniques',query:'Blood Magic Atalui',profileId,limit:1});
  assert.ok(JSON.stringify(techniques).includes('local-and-global-costs'));
  const input=readFileSync(new URL('../../research/poe2/fixtures/public/oracle25.pob.txt',import.meta.url),'utf8').trim();
  const report=await experiment({version:1,game:'poe2',profileId,input,format:'code',
   action:{sourceGroup:2,skillId:'BonestormPlayer',weaponSet:1},
   operations:[{type:'setItemResistance',slot:'Boots',element:'lightning',from:11,to:12}],
   scenarios:[{}],exportScenario:1});
  assert.equal(report.results[0].delta.LightningResist,1);
  assert.equal(report.artifact.status,'REIMPORT_VERIFIED_EXPERIMENT_SCOPE');
  assert.equal(digest(decodeExperimentSource(report.artifact.code,'code').xml),report.artifact.sha256);
  assert.deepEqual(phases,['capture','capture','verify']);
  console.log(JSON.stringify({result:'POE2_EXPERIMENT_SSH_REIMPORT_PASS',binding,
   sourceSha256:report.sourceSha256,artifactSha256:report.artifact.sha256}));
 }
}catch(error){
 const code=typeof error?.message==='string'&&/^[A-Z][A-Z0-9_]{1,70}$/.test(error.message)?error.message:'CHECK_FAILED';
 console.error(JSON.stringify({result:'POE2_EXPERIMENT_SSH_UNVERIFIED',code}));
 process.exitCode=1;
}
