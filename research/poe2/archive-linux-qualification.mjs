// SPDX-License-Identifier: GPL-3.0-only
// Fixed archive originals through the same isolated worker and client as the
// candidate read-only route. No source code, XML or import codes enter CI logs.
import {createHash} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {isAbsolute,join} from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {decodeNativeDeclarations} from './native-declarations.mjs';
import {createLinuxReadonlyRuntime} from './linux-readonly-runtime.mjs';
import {createReadonlyWorkerClient} from './readonly-worker.mjs';
import {inspectPreparedArtifact} from './readonly-snapshot-supervisor.mjs';
import {POE2_PROFILE} from './engine-profile.mjs';

const originals=[
 ['gemling-final','pob/01-gemling-twister.pob.txt','38c5338bf478cc44f587726b59a8c39f5e0d462deeb55ac1ebabef6c8eb397c0',3,0],
 ['gemling-day-1','timeline/pob/01-gemling-twister/day-1.pob.txt','19ba67bbe8457e9593e0c594fc926899095f46acbb39d293794c815e3da0b69b',3,0],
 ['oracle-final','pob/04-oracle-grim-pillars.pob.txt','0d1ecb72d8baf99d192cf8ffe48e4db21cefe6f72eda997d71ab86ce65e92898',12,10],
 ['infernalist-final','pob/05-infernalist-ailment-comet.pob.txt','64b4561f882282f739c8399ebe30cc5c4dc7a2cbc2be4759d982359e98caf4a0',10,12],
 ['varashta-final','pob/03-varashta-navira-fracturing.pob.txt','d8e31782e8efb3dbff6af9c6b97748ffc3555c9e170742f0e93339ab1e82d85b',3,4],
];
const sha=value=>createHash('sha256').update(value).digest('hex');
const insist=(ok,code)=>{if(!ok)throw Error(code);};
const token=e=>typeof e==='string'&&/^[A-Z][A-Z0-9_]{2,64}$/.test(e)?e:null;
const [work,engine,...extra]=process.argv.slice(2);
try{
 insist(process.platform==='linux'&&process.getuid()!==0&&isAbsolute(work??'')&&
  engine===POE2_PROFILE.pins.pob&&extra.length===0,'ARCHIVE_LINUX_SCOPE');
 const artifactRoot=join(work,'artifact'),codeRoot=join(work,'project');
 const scratchRoot=join(work,'scratch'),stateRoot=join(work,'state');
 const corpus=join(work,'corpus','research/build-encyclopedia/0.5.5-forbidden-rites');
 const project={profile:'project'};
 const expectedDigest=(await inspectPreparedArtifact(artifactRoot)).digest;
 const expectedCodeDigest=(await inspectPreparedArtifact(codeRoot,project)).digest;
 const exchange=await createLinuxReadonlyRuntime({artifactRoot,codeRoot,scratchRoot,stateRoot,expectedDigest,expectedCodeDigest});
 const inspect=createReadonlyWorkerClient({exchange});
 const results=[];
 for(const [caseId,file,expected,jewels,limits] of originals){
  const path=join(corpus,file);
  const source=await readFile(path);
  const code=source.toString('utf8').trim();
  insist(sha(decodeNativeDeclarations(code,'code').xml)===expected,'ARCHIVE_LINUX_SOURCE');
  const first=await inspect(code,'code');
  const second=await inspect(code,'code');
  insist(first.sourceSha256===expected&&isDeepStrictEqual(first,second)&&
   first.treeJewels?.length===jewels&&(first.itemModifierLimitations?.length??0)===limits,'ARCHIVE_LINUX_REIMPORT');
  if(caseId==='varashta-final')insist(first.minion?.totalDPS>0,'ARCHIVE_LINUX_MINION');
  insist((await readFile(path)).equals(source),'ARCHIVE_LINUX_MUTATION');
  results.push({caseId,sourceSha256:expected,jewels,limitations:limits});
 }
 insist((await readdir(scratchRoot)).length===0&&(await readdir(stateRoot)).length===0&&
  (await inspectPreparedArtifact(artifactRoot)).digest===expectedDigest&&
  (await inspectPreparedArtifact(codeRoot,project)).digest===expectedCodeDigest,'ARCHIVE_LINUX_CLEANUP');
 console.log(JSON.stringify({result:'POE2_ARCHIVE_LINUX_REIMPORT_PASS',engine,results}));
}catch(error){
 console.error(JSON.stringify({result:'FAIL',reason:token(error?.message)??'ARCHIVE_LINUX_FAILED'}));
 process.exitCode=error?.message==='INSPECT_CLOSE_UNCONFIRMED'||error?.message==='POB2_ENGINE_QUARANTINED'?125:1;
}
