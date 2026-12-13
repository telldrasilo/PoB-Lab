// SPDX-License-Identifier: GPL-3.0-only
// Candidate private Windows -> PoE2 guest transport. Trusted local enrollment
// supplies configuration; no RPC chooses identity, executable, paths or command.
// This does not install a key/account, bind startup or alter the fixed CI route.
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {isIPv4} from 'node:net';
import {fileURLToPath} from 'node:url';
import {decodeWorkerRequest,createReadonlyWorkerClient,MAX_WORKER_REPLY} from './readonly-worker.mjs';
import {encodeReadonlyInspection} from './ssh-readonly-protocol.mjs';
import {decodeRpcBody} from '../../src/guards.mjs';
import {decodeBuildLabTrial,parseBuildLabWorkerReply} from './build-lab-service.mjs';
import {decodeExperimentTrial,EXPERIMENT_REPLY_LIMIT} from './build-experiment-contract.mjs';
import {parseExperimentReply} from './build-experiment-result.mjs';
import {decodeMigrationTrial,encodeMigrationFrame,checkMigrationReply,MIGRATION_TRIAL_REPLY_LIMIT} from './migration-1_0-wire.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
const fields=['vmId','mac','hostKeyAlias','projectRevision','codeDigest','runtimeDigest'];
const systemEnvNames=['SystemRoot','WINDIR','SystemDrive','USERPROFILE','LOCALAPPDATA','APPDATA','TEMP','TMP',
 'COMPUTERNAME','ProgramFiles','ProgramFiles(x86)','ProgramW6432','ProgramData','ALLUSERSPROFILE',
 'HOMEDRIVE','HOMEPATH','USERNAME','USERDOMAIN','OS','ComSpec','PATHEXT','PROCESSOR_ARCHITECTURE',
 'PROCESSOR_ARCHITEW6432','NUMBER_OF_PROCESSORS','PUBLIC'];
const errorReply=error=>Buffer.from(JSON.stringify({version:1,game:'poe2',status:'ERROR',error}));
const uncertain=()=>Error('INSPECT_CLOSE_UNCONFIRMED');
const failure=diagnostic=>Object.assign(Error('POB2_TRANSPORT_FAILED'),{diagnostic});
const diagnosticOf=error=>['SPAWN_FAILED','STREAM_FAILED','OUTPUT_LIMIT','TIMEOUT','CLOSE_UNCONFIRMED','NONZERO_EXIT',
 'VM_UNVERIFIED','CONFIG_IDENTITY_MISMATCH','REPLY_UNVERIFIED'].includes(error?.diagnostic)?error.diagnostic:'TRANSPORT_UNVERIFIED';
const workerErrors=new Set(['INVALID_POB2_IMPORT','POB2_NATIVE_STRUCTURE_UNSUPPORTED',
 'POB2_ENGINE_BUSY','POB2_ENGINE_QUARANTINED','POB2_IMPORT_FAILED']);
function replyEnvelope(bytes){
 try{
  const value=decodeRpcBody(bytes);
  const keys=value?.status==='OK'?['version','game','status','result']:['version','game','status','error'];
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==keys.length||
   !keys.every(k=>Object.hasOwn(value,k))||value.version!==1||value.game!=='poe2'||
   (value.status!=='OK'&&(value.status!=='ERROR'||!workerErrors.has(value.error))))throw Error();
  return value;
 }catch{throw failure('REPLY_UNVERIFIED');}
}
function systemEnvironment(env){
 const entries=new Map(Object.entries(env).map(([k,v])=>[k.toUpperCase(),v]));
 return Object.fromEntries(systemEnvNames.flatMap(k=>typeof entries.get(k.toUpperCase())==='string'?[[k,entries.get(k.toUpperCase())]]:[]));
}
function validate(config){
 if(!config||typeof config!=='object'||Array.isArray(config)||Object.keys(config).length!==fields.length||
  !fields.every(k=>Object.hasOwn(config,k)&&typeof config[k]==='string')||
  !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(config.vmId)||
  !/^[A-F0-9]{12}$/.test(config.mac)||!/^[A-Za-z0-9][A-Za-z0-9.-]{0,127}$/.test(config.hostKeyAlias)||
  !/^[a-f0-9]{40}$/.test(config.projectRevision)||
  !/^[a-f0-9]{64}$/.test(config.codeDigest)||!/^[a-f0-9]{64}$/.test(config.runtimeDigest))
  throw Error('POB2_HOST_CONFIG_INVALID');
 return Object.freeze(Object.fromEntries(fields.map(k=>[k,config[k]])));
}

// Fixed native children only. Pipe limits are enforced while reading, not
// after an unbounded ReadToEnd/execFile capture. On uncertainty only the exact
// child is killed; no remote replay, queue recovery or unrelated PID action.
function runBounded(spawnProcess,executable,args,{env,input=null,timeoutMs,limit,exitCode=0}){
 return new Promise((resolve,reject)=>{
  let child;
  try{child=spawnProcess(executable,args,{env,windowsHide:true,shell:false,
   stdio:[input===null?'ignore':'pipe','pipe','pipe']});}
  catch{reject(failure('SPAWN_FAILED'));return;}
  let stdout=[],stderr=[],size=0,fault=null,closed=false,settled=false,closeTimer;
  const finish=(err,value)=>{
   if(settled)return;settled=true;clearTimeout(timer);clearTimeout(closeTimer);
   stdout=[];stderr=[];if(err)reject(err);else resolve(value);
  };
  const stop=diagnostic=>{
   if(closed||fault)return;fault=diagnostic;
   closeTimer=setTimeout(()=>finish(failure('CLOSE_UNCONFIRMED')),5000);
   try{child.kill('SIGKILL');}catch{}
  };
  const timer=setTimeout(()=>stop('TIMEOUT'),timeoutMs);
  const collect=(chunk,parts)=>{
   if(fault||closed)return;
   const bytes=Buffer.from(chunk);size+=bytes.length;
   if(size>limit){stop('OUTPUT_LIMIT');return;}
   parts.push(bytes);
  };
  child.stdout.on('data',chunk=>collect(chunk,stdout));
  child.stderr.on('data',chunk=>collect(chunk,stderr));
  child.stdout.on('error',()=>stop('STREAM_FAILED'));
  child.stderr.on('error',()=>stop('STREAM_FAILED'));
  child.on('error',()=>stop('SPAWN_FAILED'));
  child.once('close',(code,signal)=>{
   closed=true;
   if(fault){finish(failure(fault));return;}
   if(code!==exitCode||signal){finish(failure('NONZERO_EXIT'));return;}
   finish(null,{stdout:Buffer.concat(stdout),stderr:Buffer.concat(stderr)});
  });
  if(input!==null){
   child.stdin.on('error',()=>stop('STREAM_FAILED'));
   child.stdin.end(input);
  }
 });
}

const readonly={
 user:'pobreadonly',keyName:'pob2-readonly-host',
 prefix:'POB2_READONLY_CONFIG_V1 ',probeCommand:'probe-v1',executeCommand:'inspect-v1',
 decodeRequest:decodeWorkerRequest,replyLimit:MAX_WORKER_REPLY,
};
const buildLab={
 user:'pobbuildlab',keyName:'pob2-build-lab-host',
 prefix:'POB2_BUILD_LAB_CONFIG_V1 ',probeCommand:'probe-build-lab-v1',executeCommand:'build-lab-v1',
 decodeRequest:decodeBuildLabTrial,replyLimit:MAX_WORKER_REPLY,
 checkReply:(text,request)=>parseBuildLabWorkerReply(text,request.trial),
 unavailable:'BUILD_LAB_EXECUTOR_UNAVAILABLE',
};
const experiment={
 user:buildLab.user,keyName:buildLab.keyName,
 prefix:'POB2_EXPERIMENT_CONFIG_V1 ',probeCommand:'probe-experiment-v1',executeCommand:'experiment-v1',
 decodeRequest:decodeExperimentTrial,replyLimit:EXPERIMENT_REPLY_LIMIT,
 checkReply:text=>parseExperimentReply(text),unavailable:'POE2_EXPERIMENT_EXECUTOR_UNAVAILABLE',
};

// Source-only mode. The existing enrolled guest refuses these new fixed
// commands until a separately reviewed and authorized binding is installed.
const migration={
 user:buildLab.user,keyName:buildLab.keyName,
 prefix:'POB2_MIGRATION_1_0_CONFIG_V1 ',probeCommand:'probe-migration-1_0-v1',executeCommand:'migration-1_0-v1',
 decodeRequest:decodeMigrationTrial,encodeRequest:encodeMigrationFrame,replyLimit:MIGRATION_TRIAL_REPLY_LIMIT,
 checkReply:checkMigrationReply,unavailable:'POE2_EXPERIMENT_EXECUTOR_UNAVAILABLE',
};
export const createWindowsKnightTransport=options=>createTransport(options,{
 ...migration,prefix:'POB2_KNIGHT_76A451C_CONFIG_V1 ',probeCommand:'probe-knight-76a451c-v1',executeCommand:'knight-76a451c-v1'
});
export const createWindowsMigrationTransport=options=>createTransport(options,migration);
export const createWindowsReadonlyTransport=options=>createTransport(options,readonly);
export const createWindowsBuildLabTransport=options=>createTransport(options,buildLab);
export const createWindowsExperimentTransport=options=>createTransport(options,experiment);

function createTransport({config,platform=process.platform,env=process.env,
 project=root,spawnProcess=spawn,exists=existsSync}={},mode){
 if(platform!=='win32')throw Error('POB2_WINDOWS_HOST_REQUIRED');
 const accepted=validate(config),childEnv=systemEnvironment(env);
 const {SystemRoot,USERPROFILE}=childEnv;
 if(!SystemRoot||!USERPROFILE||typeof spawnProcess!=='function'||typeof exists!=='function')
  throw Error('POB2_HOST_CONFIG_INVALID');
 const psHome=join(SystemRoot,'System32','WindowsPowerShell','v1.0');
 const ps=join(psHome,'powershell.exe'),ssh=join(SystemRoot,'System32','OpenSSH','ssh.exe');
 const resolver=resolve(project,'scripts','ci','resolve-pob-ci.ps1');
 const key=join(USERPROFILE,'.ssh',mode.keyName);
 const known=join(USERPROFILE,'.ssh','known_hosts');
 try{if(![ps,ssh,resolver,key,known].every(exists))throw Error();}
 catch{throw Error('POB2_HOST_COMPONENT_MISSING');}
 childEnv.Path=[join(SystemRoot,'System32'),SystemRoot,join(SystemRoot,'System32','Wbem'),psHome,
  join(SystemRoot,'System32','OpenSSH')].join(';');
 childEnv.PSModulePath=[...(childEnv.ProgramFiles?[join(childEnv.ProgramFiles,'WindowsPowerShell','Modules')]:[]),
  join(psHome,'Modules')].join(';');
 const expected=Buffer.from(mode.prefix+accepted.projectRevision+' '+accepted.codeDigest+' '+accepted.runtimeDigest+'\n');
 const identity=Object.freeze({projectRevision:accepted.projectRevision,codeDigest:accepted.codeDigest,runtimeDigest:accepted.runtimeDigest});
 let busy=false,quarantined=false,state='NOT_PROBED',diagnostic=null,phase=null;
 const run=(exe,args,options)=>runBounded(spawnProcess,exe,args,{env:childEnv,...options});
 const preflight=async()=>{
  state='PREFLIGHT';diagnostic=null;phase='VM';
  const vm=await run(ps,['-NoProfile','-NonInteractive','-ExecutionPolicy','RemoteSigned','-File',resolver,
   '-VmId',accepted.vmId,'-Mac',accepted.mac],{timeoutMs:120000,limit:16384});
  const ip=vm.stdout.toString('utf8').trim();
  if(vm.stderr.length||!isIPv4(ip)||!/^172\.(1[6-9]|2[0-9]|3[01])\./.test(ip))throw failure('VM_UNVERIFIED');
  const sshArgs=['-F','none','-T','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes',
   '-o','HostKeyAlias='+accepted.hostKeyAlias,'-o','CheckHostIP=no','-o','UpdateHostKeys=no',
   '-o','GlobalKnownHostsFile=none','-o','IdentityAgent=none','-o','ForwardAgent=no','-o','ForwardX11=no',
   '-o','ClearAllForwardings=yes','-o','IdentitiesOnly=yes','-o','PasswordAuthentication=no',
   '-o','KbdInteractiveAuthentication=no','-o','PreferredAuthentications=publickey','-o','ConnectTimeout=5',
   '-o','ServerAliveInterval=15','-o','ServerAliveCountMax=2','-o','UserKnownHostsFile=~/.ssh/known_hosts',
   '-i',key,mode.user+'@'+ip];
  phase='PROBE';
  const probe=await run(ssh,[...sshArgs,mode.probeCommand],{timeoutMs:15000,limit:16384});
  if(probe.stderr.length||!probe.stdout.equals(expected))throw failure('CONFIG_IDENTITY_MISMATCH');
  return sshArgs;
 };
 const exchange=async bytes=>{
  // Decode and copy before any asynchronous work. Request paths/commands are
  // not part of the existing worker contract and never reach native argv.
  const decoded=mode.decodeRequest(bytes);
  const request=(mode.encodeRequest??encodeReadonlyInspection)(accepted,bytes);
  if(quarantined){
   if(mode.checkReply)throw Error('POB2_ENGINE_QUARANTINED');
   return errorReply('POB2_ENGINE_QUARANTINED');
  }
  if(busy){
   if(mode.checkReply)throw Error('POB2_ENGINE_BUSY');
   return errorReply('POB2_ENGINE_BUSY');
  }
  busy=true;let dispatched=false;
  try{
   // A prior standalone probe is evidence only. Every inspection resolves
   // and checks identity again before its independently bound stdin frame.
   const sshArgs=await preflight();
   // The stdin frame binds this inspection to the independently enrolled
   // identity even if the guest manifest changed after the earlier probe.
   // No retry after this point: local failure cannot prove remote completion.
   dispatched=true;state='RUNNING';phase='INSPECT';
   // The guest forced entry is bounded to 180s; leave transport/termination
   // margin while keeping an absolute host deadline and no automatic retry.
   const reply=await run(ssh,[...sshArgs,mode.executeCommand],{input:request,timeoutMs:240000,limit:mode.replyLimit});
   if(reply.stderr.length||!reply.stdout.length)throw failure('REPLY_UNVERIFIED');
   if(mode.checkReply){
    const text=new TextDecoder('utf-8',{fatal:true}).decode(reply.stdout);
    mode.checkReply(text,decoded);
    state='IDLE';return text;
   }
   const envelope=replyEnvelope(reply.stdout);
   if(envelope.status==='ERROR'&&envelope.error==='POB2_ENGINE_QUARANTINED'){
    quarantined=true;state='QUARANTINED';diagnostic='GUEST_QUARANTINED';return reply.stdout;
   }
   state='IDLE';return reply.stdout;
  }catch(e){
   diagnostic=diagnosticOf(e);
   if(dispatched){quarantined=true;state='QUARANTINED';throw uncertain();}
   // Resolver/probe never runs a calculation. A known pre-dispatch failure
   // is an ordinary worker error, so the existing client remains reusable.
   state='UNAVAILABLE';
   if(mode.unavailable)throw Error(mode.unavailable);
   return errorReply('POB2_IMPORT_FAILED');
  }finally{busy=false;}
 };
 // Operator-local configuration check; not an MCP operation or native PASS.
 // The existing resolver may start an enrolled VM that is Off. This method
 // accepts no request bytes and never invokes inspect-v1 or clears quarantine.
 Object.defineProperty(exchange,'probe',{value:async(...args)=>{
  if(args.length)throw Error('POB2_PROBE_ARGUMENTS_INVALID');
  if(quarantined)throw Error('POB2_ENGINE_QUARANTINED');
  if(busy)throw Error('POB2_ENGINE_BUSY');
  busy=true;
  try{
   const args=await preflight();
   const refusal=await run(ssh,[...args,mode.probeCommand+' refused'],
    {timeoutMs:15000,limit:16384,exitCode:64});
   if(refusal.stderr.length||refusal.stdout.length)throw failure('CONFIG_IDENTITY_MISMATCH');
   state='IDLE';return identity;
  }
  catch(e){diagnostic=diagnosticOf(e);state='UNAVAILABLE';throw failure(diagnostic);}
  finally{busy=false;}
 }});
 Object.defineProperty(exchange,'status',{value:()=>({state,phase,diagnostic,attestation:'LOCAL_TRANSPORT_OBSERVATION'})});
 return exchange;
}

export function createWindowsReadonlyImport(options){
 const exchange=createWindowsReadonlyTransport(options);
 const importBuild=createReadonlyWorkerClient({exchange});
 Object.defineProperty(importBuild,'status',{value:exchange.status});
 Object.defineProperty(importBuild,'probe',{value:exchange.probe});
 return importBuild;
}
