// SPDX-License-Identifier: GPL-3.0-only
// Owner-local qualification of the enrolled profile against fixed historic data.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {decodeNativeDeclarations} from '../../research/poe2/native-declarations.mjs';
import {admitPoe2ArchiveImport} from '../../src/poe2-readonly-startup.mjs';

const revision='19669ca0d3c6ed1f17c162f0f4e48934e96c51ae';
const expectedCode='d72d8dc00ca722a55a62544481ac710e6030d6202fd39e1d11a0bde74f98d189';
const corpus='457b2320a7602de1f64fcc63c67c0bb930e542bd:research/build-encyclopedia/0.5.5-forbidden-rites/';
const source=fileURLToPath(new URL('../../',import.meta.url));
const installed='D:/PoB-Lab-Git';
const fixes=[
 ['gemling-final','pob/01-gemling-twister.pob.txt','38c5338bf478cc44f587726b59a8c39f5e0d462deeb55ac1ebabef6c8eb397c0',3,0],
 ['gemling-day-1','timeline/pob/01-gemling-twister/day-1.pob.txt','19ba67bbe8457e9593e0c594fc926899095f46acbb39d293794c815e3da0b69b',3,0],
 ['varashta-final','pob/03-varashta-navira-fracturing.pob.txt','d8e31782e8efb3dbff6af9c6b97748ffc3555c9e170742f0e93339ab1e82d85b',3,4],
];
let phase='CONFIG';
try{
 assert.equal(process.platform,'win32');
 assert.ok(process.argv.length===3||process.argv.length===4&&process.argv[3]==='--probe-only');
 const token=process.argv[2];
 assert.match(token,/^[A-Za-z0-9_-]{1,1024}$/);
 const bytes=Buffer.from(token,'base64url');
 assert.equal(bytes.toString('base64url'),token);
 const receipt=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
 assert.deepEqual(Object.keys(receipt).sort(),['codeDigest','projectRevision','result','runtimeDigest']);
 assert.equal(receipt.result,'POE2_ARCHIVE_GUEST_INSTALLED');
 assert.equal(receipt.projectRevision,revision);
 assert.equal(receipt.codeDigest,expectedCode);
 const {vmId,mac,hostKeyAlias}=JSON.parse(readFileSync(join(installed,'workspace/secrets/pob-ci-host.json'),'utf8').replace(/^\uFEFF/,''));
 const binding={vmId,mac,hostKeyAlias,projectRevision:revision,codeDigest:expectedCode,runtimeDigest:receipt.runtimeDigest};
 const importBuild=await admitPoe2ArchiveImport(binding);
 phase='PROBE';
 await importBuild.probe();
 if(process.argv[3]==='--probe-only'){
  console.log('POE2_ARCHIVE_SSH_PROBE_PASS');
 }else{
  const results=[];
  for(const [caseId,file,digest,jewels,limitations] of fixes){
   phase='CORPUS';
   const fixed=execFileSync('git.exe',['-c','core.fsmonitor=false','--no-replace-objects','-C',source,'show',corpus+file],
    {encoding:'utf8',timeout:15000,maxBuffer:128*1024,windowsHide:true,stdio:['ignore','pipe','pipe']}).trim();
   const sha=createHash('sha256').update(decodeNativeDeclarations(fixed,'code').xml).digest('hex');
   assert.equal(sha,digest);
   phase='REIMPORT';
   const first=await importBuild(fixed,'code');
   const repeat=await importBuild(fixed,'code');
   assert.deepEqual(first,repeat);
   assert.equal(first.sourceSha256,digest);
   assert.equal(first.treeJewels?.length,jewels);
   assert.equal(first.itemModifierLimitations?.length??0,limitations);
   if(caseId==='varashta-final')assert.ok(first.minion?.totalDPS>0);
   results.push({caseId,sourceSha256:digest,jewels,limitations});
  }
  console.log(JSON.stringify({result:'POE2_ARCHIVE_SSH_REIMPORT_PASS',binding,results}));
 }
}catch(error){
 const reason=error?.diagnostic??error?.message;
 const code=typeof reason==='string'&&/^[A-Z][A-Z0-9_]{2,70}$/.test(reason)?reason:'CHECK_FAILED';
 console.error(JSON.stringify({result:'POE2_ARCHIVE_SSH_UNVERIFIED',phase,code}));
 process.exitCode=1;
}
