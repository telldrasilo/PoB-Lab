// SPDX-License-Identifier: GPL-3.0-only
// Source candidate for an independently installed, root-owned forced entry.
// No enrollment, service, network listener or mutable-branch execution.
import {open,lstat,realpath} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {userInfo} from 'node:os';
import {protectedReadFlags,sameFileSnapshot} from '../../src/file-identity.mjs';
import {decodeRpcBody} from '../../src/guards.mjs';
import {decodeWorkerRequest,MAX_WORKER_REPLY} from './readonly-worker.mjs';
import {decodeReadonlyInspection,MAX_READONLY_INSPECTION} from './ssh-readonly-protocol.mjs';
import {decodeNativeDeclarations} from './native-declarations.mjs';
import {KNIGHT,PRIMARY} from './knight-profile.mjs';
import {createLinuxKnightRuntime,createLinuxBuildLabRuntime,createLinuxExperimentRuntime,createLinuxMigrationRuntime,createLinuxReadonlyRuntime} from './linux-readonly-runtime.mjs';
import {decodeBuildLabTrial,parseBuildLabWorkerReply} from './build-lab-service.mjs';
import {decodeExperimentSource,decodeExperimentTrial,EXPERIMENT_REPLY_LIMIT} from './build-experiment-contract.mjs';
import {parseExperimentReply} from './build-experiment-result.mjs';
import {decodeMigrationFrame,decodeMigrationTrial,checkMigrationReply,MIGRATION_FRAME_LIMIT,MIGRATION_TRIAL_REPLY_LIMIT} from './migration-1_0-wire.mjs';

const CONFIG='/etc/pob-lab-poe2/runtime.json';
const BUILD_LAB_CONFIG='/etc/pob-lab-poe2/build-lab-runtime.json';
const EXPERIMENT_CONFIG='/etc/pob-lab-poe2/experiment-runtime.json';
const KNIGHT_CONFIG='/etc/pob-lab-poe2/knight-76a451c-runtime.json';
const MIGRATION_CONFIG='/etc/pob-lab-poe2/migration-1_0-runtime.json';
const INSTALL='/opt/pob-lab-poe2';
const STATE='/var/lib/pob-lab-poe2';
const configError=()=>Error('POB2_GUEST_CONFIG_INVALID');
export function validateGuestManifest(value){
 const keys=['version','projectRevision','codeDigest','runtimeDigest'];
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==keys.length||
    keys.some(k=>!Object.hasOwn(value,k))||value.version!==1||
    typeof value.projectRevision!=='string'||!/^[a-f0-9]{40}$/.test(value.projectRevision)||
    ['codeDigest','runtimeDigest'].some(k=>typeof value[k]!=='string'||!/^[a-f0-9]{64}$/.test(value[k])))throw configError();
 return Object.freeze({...value});
}

// Path and ownerUid are trusted local test/controller configuration only.
// The executable entry below always uses the one fixed path and owner 0.
export async function readTrustedGuestManifest(path,{ownerUid=0}={}){
 let f;
 try{
  if(process.platform!=='linux'||typeof path!=='string'||resolve(path)!==path||
     !Number.isSafeInteger(ownerUid)||ownerUid<0||await realpath(path)!==path)throw configError();
  const parent=await lstat(dirname(path));
  if(!parent.isDirectory()||parent.isSymbolicLink()||parent.uid!==ownerUid||(parent.mode&0o022)!==0)throw configError();
  const before=await lstat(path,{bigint:true});
  const ordinary=s=>s.isFile()&&!s.isSymbolicLink()&&s.nlink===1n&&s.uid===BigInt(ownerUid)&&
   (s.mode&0o022n)===0n&&s.size>0n&&s.size<=2048n;
  if(!ordinary(before))throw configError();
  f=await open(path,protectedReadFlags());
  const first=await f.stat({bigint:true});
  if(!ordinary(first)||!sameFileSnapshot(before,first))throw configError();
  const bytes=Buffer.alloc(2049);let n=0;
  while(n<bytes.length){const r=await f.read(bytes,n,bytes.length-n,n);if(!r.bytesRead)break;n+=r.bytesRead;}
  const end=await f.stat({bigint:true}),named=await lstat(path,{bigint:true});
  if(n!==Number(first.size)||!ordinary(named)||!sameFileSnapshot(first,end)||!sameFileSnapshot(end,named))throw configError();
  return validateGuestManifest(decodeRpcBody(bytes.subarray(0,n)));
 }catch{throw configError();}finally{if(f)await f.close();}
}

export function readGuestRequest(stream,{deadlineMs=10000,maxBytes=MAX_READONLY_INSPECTION}={}){
 if(![MAX_READONLY_INSPECTION,MIGRATION_FRAME_LIMIT].includes(maxBytes)||!Number.isSafeInteger(deadlineMs)||deadlineMs<1||deadlineMs>10000)throw Error('POB2_WORKER_PROTOCOL_INVALID');
 return new Promise((ok,bad)=>{
  const parts=[];let size=0,done=false;
  const finish=(error,result)=>{
   if(done)return;done=true;clearTimeout(timer);
   stream.removeListener('data',data);stream.removeListener('end',end);stream.removeListener('error',errorHandler);
   stream.pause();parts.length=0;
   if(error)bad(Error('POB2_WORKER_PROTOCOL_INVALID'));else ok(result);
  };
  const data=chunk=>{
   const bytes=Buffer.from(chunk);size+=bytes.length;
   if(size>maxBytes){finish(true);return;}parts.push(bytes);
  };
  const end=()=>{if(!size){finish(true);return;}finish(false,Buffer.concat(parts,size));};
  const errorHandler=()=>finish(true);
  const timer=setTimeout(()=>finish(true),deadlineMs);
  stream.on('data',data);stream.once('end',end);stream.once('error',errorHandler);
 });
}

export async function invokeReadonlyGuest({command,manifest,input,createRuntime=createLinuxReadonlyRuntime}={}){
 if(!['probe-v1','inspect-v1'].includes(command))throw Error('POB2_GUEST_COMMAND_INVALID');
 const accepted=validateGuestManifest(manifest);
 if(command==='probe-v1'){
  // This is protected configuration identity, not a numerical/OS health PASS.
  return Buffer.from(`POB2_READONLY_CONFIG_V1 ${accepted.projectRevision} ${accepted.codeDigest} ${accepted.runtimeDigest}\n`);
 }
 // Compare with the manifest read by this invocation before decoding the
 // worker body or creating any runtime. The header cannot select a release.
 const body=decodeReadonlyInspection(input,accepted);
 const request=decodeWorkerRequest(body);
 decodeNativeDeclarations(request.input,request.format);
 try{
  const run=await createRuntime({
   codeRoot:INSTALL+'/releases/'+accepted.projectRevision,
   artifactRoot:INSTALL+'/artifacts/'+accepted.runtimeDigest,
   scratchRoot:STATE+'/scratch',stateRoot:STATE+'/state',
   expectedCodeDigest:accepted.codeDigest,expectedDigest:accepted.runtimeDigest
  });
  const reply=await run(body);
  if(!Buffer.isBuffer(reply)||!reply.length||reply.length>MAX_WORKER_REPLY)throw Error('INSPECT_CLOSE_UNCONFIRMED');
  return reply;
 }catch{
  // A failed native/controller path is never replayed. The supervisor retains
  // pending state when completion was uncertain, independently of SSH exit.
  return Buffer.from(JSON.stringify({version:1,game:'poe2',status:'ERROR',error:'POB2_ENGINE_QUARANTINED'}));
 }
}

export async function invokeBuildLabGuest({command,manifest,input,createRuntime=createLinuxBuildLabRuntime}={}){
 if(!['probe-build-lab-v1','build-lab-v1'].includes(command))throw Error('POB2_GUEST_COMMAND_INVALID');
 const accepted=validateGuestManifest(manifest);
 if(command==='probe-build-lab-v1')
  return Buffer.from(`POB2_BUILD_LAB_CONFIG_V1 ${accepted.projectRevision} ${accepted.codeDigest} ${accepted.runtimeDigest}\n`);
 const body=decodeReadonlyInspection(input,accepted);
 const request=decodeBuildLabTrial(body);
 const run=await createRuntime({
  codeRoot:INSTALL+'/releases/'+accepted.projectRevision,
  artifactRoot:INSTALL+'/artifacts/'+accepted.runtimeDigest,
  scratchRoot:STATE+'/build-lab/scratch',stateRoot:STATE+'/build-lab/state',
  expectedCodeDigest:accepted.codeDigest,expectedDigest:accepted.runtimeDigest
 });
 const reply=await run(body);
 parseBuildLabWorkerReply(reply,request.trial);
 return Buffer.from(reply);
}

const experimentCommands=['probe-experiment-v1','experiment-v1'];

export async function invokeExperimentGuest({command,manifest,input,createRuntime=createLinuxExperimentRuntime}={}){
 if(!experimentCommands.includes(command))throw Error('POB2_GUEST_COMMAND_INVALID');
 const accepted=validateGuestManifest(manifest);
 if(command==='probe-experiment-v1')
  return Buffer.from(['POB2_EXPERIMENT_CONFIG_V1',accepted.projectRevision,accepted.codeDigest,accepted.runtimeDigest].join(' ')+'\n');
 // Bind to the protected digest triple before admitting compressed input.
 const body=decodeReadonlyInspection(input,accepted);
 const trial=decodeExperimentTrial(body);
 decodeExperimentSource(trial.input,trial.format);
 const run=await createRuntime({
  codeRoot:INSTALL+'/releases/'+accepted.projectRevision,
  artifactRoot:INSTALL+'/artifacts/'+accepted.runtimeDigest,
  scratchRoot:STATE+'/experiment/scratch',stateRoot:STATE+'/experiment/state',
  expectedCodeDigest:accepted.codeDigest,expectedDigest:accepted.runtimeDigest
 });
 const envelope=parseExperimentReply(await run(body));
 if(envelope.status==='OK'&&(envelope.result.scenarios.length!==trial.scenarios.length||
    (trial.exportScenario===undefined)!==(envelope.result.xml===undefined)))throw Error('POE2_EXPERIMENT_REPLY');
 // Forward only the validated record. The engine's startup text is internal.
 const reply=Buffer.from('POB2_EXPERIMENT_WIRE_V1\t'+JSON.stringify(envelope)+'\n');
 if(reply.length>EXPERIMENT_REPLY_LIMIT)throw Error('POE2_EXPERIMENT_REPLY');
 return reply;
}

const knightCommands=['probe-knight-76a451c-v1','knight-76a451c-v1'];
const migrationCommands=['probe-migration-1_0-v1','migration-1_0-v1',...knightCommands];
export async function invokeMigrationGuest({command,manifest,input,createRuntime}={}){
 if(!migrationCommands.includes(command))throw Error('POB2_GUEST_COMMAND_INVALID');
 const accepted=validateGuestManifest(manifest);
 const knight=knightCommands.includes(command);
 if(command==='probe-migration-1_0-v1'||command===knightCommands[0])
  return Buffer.from([knight?'POB2_KNIGHT_76A451C_CONFIG_V1':'POB2_MIGRATION_1_0_CONFIG_V1',accepted.projectRevision,accepted.codeDigest,accepted.runtimeDigest].join(' ')+'\n');
 const body=decodeMigrationFrame(input,accepted),request=decodeMigrationTrial(body);
 if(knight!==[KNIGHT.id,PRIMARY.id].includes(request.profileId))throw Error('POB2_GUEST_IDENTITY_MISMATCH');
 const dir=STATE+(knight?'/knight-76a451c':'/migration-1_0');
 const run=await (createRuntime??(knight?createLinuxKnightRuntime:createLinuxMigrationRuntime))({
  codeRoot:INSTALL+'/releases/'+accepted.projectRevision,
  artifactRoot:INSTALL+'/artifacts/'+accepted.runtimeDigest,
  scratchRoot:dir+'/scratch',stateRoot:dir+'/state',
  expectedCodeDigest:accepted.codeDigest,expectedDigest:accepted.runtimeDigest
 });
 const stdout=await run(body);
 checkMigrationReply(stdout,request);
 const reply=Buffer.from(stdout.trimEnd().split(/\r?\n/).at(-1)+'\n');
 if(reply.length>MIGRATION_TRIAL_REPLY_LIMIT)throw Error('POB2_MIGRATION_WIRE_INVALID');
 return reply;
}

if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1])){
 try{
  const [command,...extra]=process.argv.slice(2);
  const migration=migrationCommands.includes(command);
  const experiment=experimentCommands.includes(command);
  const buildLab=['probe-build-lab-v1','build-lab-v1'].includes(command);
  if(process.platform!=='linux'||process.getuid()===0||
     userInfo().username!==(buildLab||experiment||migration?'pobbuildlab':'pobreadonly')||
     extra.length||!(['probe-v1','inspect-v1'].includes(command)||buildLab||experiment||migration))
    throw Error('POB2_GUEST_COMMAND_INVALID');
  const manifest=await readTrustedGuestManifest(knightCommands.includes(command)?KNIGHT_CONFIG:migration?MIGRATION_CONFIG:experiment?EXPERIMENT_CONFIG:buildLab?BUILD_LAB_CONFIG:CONFIG);
  const input=['inspect-v1','build-lab-v1','experiment-v1','migration-1_0-v1',knightCommands[1]].includes(command)?
   await readGuestRequest(process.stdin,migration?{maxBytes:MIGRATION_FRAME_LIMIT}:{}):undefined;
  const invoke=migration?invokeMigrationGuest:experiment?invokeExperimentGuest:buildLab?invokeBuildLabGuest:invokeReadonlyGuest;
  const reply=await invoke({command,manifest,input});
  await new Promise((ok,bad)=>process.stdout.write(reply,e=>e?bad(e):ok()));
 }catch{process.stderr.write('POB2_READONLY_FAILED\n');process.exitCode=1;}
}
