// SPDX-License-Identifier: GPL-3.0-only
// Owner-local G1 transport qualification. The fixed test accepts only a guest
// identity receipt; there is no caller-selected executable, input XML or URL.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {inflateSync} from 'node:zlib';
import {admitPoe2BuildLabTransport} from '../../src/poe2-readonly-startup.mjs';
import {createBuildLabService,LOOKUP,DESIGN,decodeBuildLabTrial} from '../../research/poe2/build-lab-service.mjs';
import {BRIEF_ID,CURRENT_SOURCE_PROFILE,fixedCampaignPlan} from '../../research/poe2/build-lab-plan.mjs';

const revision='b15c5f4a308d25ef04d4189ac593d054d3ee3464';
const expectedCode='0176d8e7f34315276abc4744c390e79c42b99e89698861e460b4981c89dc729c';
const repo='D:/PoB-Lab-Git';
const phase={current:'CONFIG'};
try {
 assert.equal(process.platform,'win32');
 assert.ok(process.argv.length===3||process.argv.length===4&&process.argv[3]==='--probe-only');
 assert.match(process.argv[2],/^[A-Za-z0-9_-]{1,1024}$/);
 const bytes=Buffer.from(process.argv[2],'base64url');
 assert.equal(bytes.toString('base64url'),process.argv[2]);
 const receipt=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
 assert.deepEqual(Object.keys(receipt).sort(),['codeDigest','projectRevision','result','runtimeDigest']);
 assert.equal(receipt.result,'POE2_BUILD_LAB_GUEST_INSTALLED');
 assert.equal(receipt.projectRevision,revision);
 assert.equal(receipt.codeDigest,expectedCode);
 const {vmId,mac,hostKeyAlias}=JSON.parse(readFileSync(join(repo,'workspace/secrets/pob-ci-host.json'),'utf8').replace(/^\uFEFF/,''));
 const binding={vmId,mac,hostKeyAlias,projectRevision:revision,codeDigest:expectedCode,runtimeDigest:receipt.runtimeDigest};
 const run=await admitPoe2BuildLabTransport(binding);
 phase.current='PROBE';
 await run.probe();
 if(process.argv[3]==='--probe-only'){
  console.log('POE2_BUILD_LAB_SSH_PROBE_PASS');
 }else{
 const trials=[];
 const service=createBuildLabService({runIsolatedTrial:async bytes=>{
   const {trial,index}=decodeBuildLabTrial(bytes);
   trials.push(trial==='1'?'capture':index);
   return run(bytes);
 }});
 const profileId=CURRENT_SOURCE_PROFILE.id;
 const lookup=await service.call(LOOKUP,{profileId,query:'шок по боссу'});
 assert.ok(lookup.entries.some(entry=>entry.name==='Orb of Storms'&&entry.relation==='applies'));
 assert.equal(trials.length,0);
 const plan=fixedCampaignPlan(profileId);
 const call=available=>service.call(DESIGN,{profileId,briefId:BRIEF_ID,available});
 const validate=result=>{
  assert.equal(result.status,'REIMPORT_VERIFIED_FIXED_SCOPE');
  return result.candidates.map(row=>{
   const xml=inflateSync(Buffer.from(row.artifact.code,'base64url'),{maxOutputLength:65536});
   const digest=createHash('sha256').update(xml).digest('hex');
   assert.equal(digest,row.sha256);
   return {id:row.id,sha256:digest,prepared:row.measurements[2].averageHit};
  });
 };
 phase.current='BASE';
 const base=await call(plan.candidates[0].required);
 const baseRows=validate(base);
 assert.deepEqual(trials,['capture',1]);
 assert.deepEqual(baseRows.map(row=>row.id),['direct-arc']);
 assert.deepEqual(base.blocked.map(row=>row.missing),[['OrbOfStormsPlayer'],['LightningConduitPlayer']]);
 phase.current='FULL';
 trials.length=0;
 const full=validate(await call([...new Set(plan.candidates.flatMap(candidate=>candidate.required))]));
 assert.deepEqual(trials,['capture',1,2,3]);
 assert.deepEqual(full.map(row=>row.id),['direct-arc','orb-infusion','conduit-payoff']);
 assert.deepEqual(baseRows,full.slice(0,1));
 for(const [i,expected] of [22.31775,67.4492,243.7435].entries())assert.ok(Math.abs(full[i].prepared-expected)<0.001);
 console.log(JSON.stringify({result:'POE2_BUILD_LAB_SSH_REIMPORT_PASS',binding,base:baseRows,full}));
 }
} catch(error) {
 const reason=error?.diagnostic??error?.message;
 const code=typeof reason==='string'&&/^[A-Z][A-Z0-9_]{2,70}$/.test(reason)?reason:'CHECK_FAILED';
 console.error(JSON.stringify({result:'POE2_BUILD_LAB_SSH_UNVERIFIED',phase:phase.current,code}));
 process.exitCode=1;
}
