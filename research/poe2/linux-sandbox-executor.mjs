// SPDX-License-Identifier: GPL-3.0-only
// Fixed local PoE2 worker executor candidate. Only a trusted supervisor supplies
// these paths, after independently admitting immutable project/runtime bytes.
// No request can select a command, argument, environment, path or mount.
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {lstat,realpath,readlink,readFile} from 'node:fs/promises';
import {isAbsolute,join,relative,resolve,sep} from 'node:path';
import {decodeWorkerRequest,MAX_WORKER_REQUEST,MAX_WORKER_REPLY} from './readonly-worker.mjs';
import {decodeBuildLabTrial} from './build-lab-service.mjs';
import {decodeExperimentTrial} from './build-experiment-contract.mjs';
import {decodeMigrationTrial,MIGRATION_TRIAL_REQUEST_LIMIT} from './migration-1_0-wire.mjs';

const tools={deadline:'/usr/bin/timeout',limit:'/usr/bin/prlimit',unshare:'/usr/bin/unshare',sandbox:'/usr/bin/bwrap'};
const entry='research/poe2/linux-readonly-worker.mjs';
const buildLabEntry='research/poe2/linux-build-lab-worker.mjs';
const experimentEntry='research/poe2/linux-build-experiment-worker.mjs';
const migrationEntry='research/poe2/linux-migration-worker.mjs';
const CLOSE_MS=5000,STATUS_LIMIT=4096;
const limits=['--as=4294967296','--cpu=120','--fsize=2097152','--nofile=256','--nproc=64','--core=0','--'];
// This fixed probe runs before a project or request snapshot is mounted. It
// proves the selected backend actually supplies a separate offline namespace;
// a successful executable/version probe alone is not isolation evidence.
const networkProbe=`
 import {readlink,readFile} from 'node:fs/promises';
 const net=await readlink('/proc/self/ns/net');
 const devices=(await readFile('/proc/net/dev','utf8')).trim().split('\\n').slice(2);
 const routes=(await readFile('/proc/net/route','utf8')).trim().split('\\n');
 if(process.pid<=1||process.ppid!==1||net===process.argv[1]||
  !/^net:\\[\\d+\\]$/.test(net)||!devices.every(x=>/^\\s*lo:/.test(x))||routes.length!==1)process.exit(1);
 process.stdout.write(JSON.stringify({net,pid:process.pid,ppid:process.ppid}));
`;
// A separate trusted Node process owns namespace PID1. Its event loop never
// executes engine code. The controller keeps this framed input pipe open;
// EOF or any extra byte cancels the whole namespace even if an OS exec/LSM
// transition clears bubblewrap's parent-death signal. The worker receives
// a separate, ended stdin pipe. The independent guardian deadline still
// applies if the controlling pipe stays open.
const guardianSource=`
 import {spawn} from 'node:child_process';
 const [duration,mode,parentNet,outerUid,...extra]=process.argv.slice(1);
 const timeoutMs=Number(duration),max=mode==='migration'?${MIGRATION_TRIAL_REQUEST_LIMIT}:${MAX_WORKER_REQUEST};
 const cancel=()=>process.exit(124);
 if(process.pid!==1||process.ppid!==0||extra.length||
  !Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>120000||
  !['probe','worker','build-lab','experiment','migration'].includes(mode)||!/^net:\\[\\d+\\]$/.test(parentNet??'')||
  (mode!=='probe'&&!/^[1-9][0-9]{0,9}$/.test(outerUid??'')))process.exit(125);
 setTimeout(cancel,timeoutMs);
 const frame=Buffer.alloc(max+4);let used=0,length=null,started=false;
 process.stdin.on('end',cancel);process.stdin.on('error',cancel);
 process.stdin.on('data',bytes=>{
  if(started||used+bytes.length>frame.length)cancel();
  bytes.copy(frame,used);used+=bytes.length;
  if(length===null&&used>=4){
   length=frame.readUInt32BE(0);
   if(length>max||(mode==='probe'?length!==0:length===0))cancel();
  }
  if(length===null)return;
  if(used>length+4)cancel();
  if(used!==length+4)return;
  started=true;
  const args=mode==='probe'
   ?['--max-old-space-size=64','--input-type=module','-e',${JSON.stringify(networkProbe)},parentNet]
   :mode==='migration'
    ?['--max-old-space-size=256','/project/${migrationEntry}']
   :mode==='experiment'
    ?['--max-old-space-size=256','/project/${experimentEntry}']
   :mode==='build-lab'
    ?['--max-old-space-size=256','/project/${buildLabEntry}']
    :['--max-old-space-size=256','/project/${entry}',parentNet,outerUid,'--readonly-input'];
  let child;
  try{child=spawn('/runtime/node',args,{shell:false,stdio:['pipe','inherit','inherit']});}
  catch{process.exit(125);}
  child.once('error',()=>process.exit(125));
  child.once('exit',(code,signal)=>process.exit(code===0&&!signal?0:125));
  child.stdin.on('error',()=>process.exit(125));
  child.stdin.end(frame.subarray(4,used));
 });
`;
const inside=(root,p)=>{const r=relative(root,p);return !r||(!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep));};
const namespace=kind=>new RegExp('^'+kind+':\\[(\\d+)\\]$');
const invalid=()=>{throw Error('POB2_SANDBOX_CONFIG_INVALID');};
const uncertain=reason=>Object.assign(Error('INSPECT_CLOSE_UNCONFIRMED'),{diagnostic:reason});
const unavailable=reason=>Object.assign(Error('INSPECT_ISOLATION_REQUIRED'),{diagnostic:reason});
async function checkSandboxCapabilities(){
 // These flags are present in upstream bubblewrap 0.8.0 and later. Probe
 // actual capabilities (including backports); never install missing tools.
 let result;
 try{
  const pending=promisify(execFile)(tools.sandbox,['--help'],{
   env:{PATH:'/usr/bin:/bin',LC_ALL:'C'},encoding:'utf8',timeout:5000,killSignal:'SIGKILL',maxBuffer:16384});
  pending.child.stdin.on('error',()=>{});pending.child.stdin.end();
  result=await pending;
 }catch{throw unavailable('SANDBOX_CAPABILITY_PROBE_FAILED');}
 for(const flag of ['--json-status-fd','--disable-userns','--as-pid-1','--size','--perms','--remount-ro','--unshare-all','--unshare-user','--share-net'])
  if(!result.stdout.includes(flag+' '))throw unavailable('SANDBOX_CAPABILITY_MISSING');
}
export function validateSandboxOuterUid(observed,map,expected){
 if(observed===0){
  // The accepted CI network helper maps one ordinary host user to namespace
  // root. Inspect the actual mapping rather than accept caller-supplied uid.
  // A host-root map, a broad map or another nested ambiguous map refuses.
  const match=/^0\s+([1-9][0-9]{0,9})\s+1$/.exec(typeof map==='string'?map.trim():'');
  if(!match)invalid();
  observed=Number(match[1]);
 }
 if(!Number.isSafeInteger(observed)||observed<1||observed>4294967294||
    (expected!==undefined&&expected!==observed))invalid();
 return observed;
}
async function verifiedOuterUid(expected){
 const uid=process.getuid();
 return validateSandboxOuterUid(uid,uid===0?await readFile('/proc/self/uid_map','utf8'):undefined,expected);
}
async function directory(path,{privateToUser=false}={}){
 if(typeof path!=='string'||!isAbsolute(path))invalid();
 const stat=await lstat(path);
 if(!stat.isDirectory()||stat.isSymbolicLink()||await realpath(path)!==resolve(path))invalid();
 if(privateToUser&&((stat.mode&0o077)!==0||stat.uid!==process.getuid()))invalid();
 return resolve(path);
}
async function executable(path){
 if(typeof path!=='string'||!isAbsolute(path))invalid();
 const stat=await lstat(path);
 if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1||(stat.mode&0o111)===0||await realpath(path)!==resolve(path))invalid();
 return resolve(path);
}
async function systemTool(path){
 // This primitive receives OS tools admitted by the composed runtime, just
 // as it receives independently admitted project/runtime bytes. Production
 // root-owner/ancestor verification is mandatory at that composition boundary.
 // Preserve the fixed alias for distro multicall-binary argv[0] dispatch.
 if(!Object.values(tools).includes(path))invalid();
 const stat=await lstat(await realpath(path));
 if(!stat.isFile()||stat.isSymbolicLink()||(stat.mode&0o111)===0)invalid();
 return path;
}
function confirmedScope(bytes,parentPidNamespace){
 // This FD belongs to bubblewrap, not the worker's stdout protocol. With
 // --as-pid-1 its supervised command is namespace init. A normal wait result
 // for that init follows kernel termination of every remaining descendant.
 let rows;
 try{rows=bytes.toString('utf8').trim().split('\n').map(x=>JSON.parse(x));}catch{return false;}
 if(rows.length!==2)return false;
 const [start,end]=rows;
 const keys=new Set(['child-pid','user-namespace','cgroup-namespace','ipc-namespace','mnt-namespace','pid-namespace','uts-namespace','net-namespace']);
 if(!start||typeof start!=='object'||Array.isArray(start)||Object.keys(start).some(k=>!keys.has(k))||
    !Object.values(start).every(v=>Number.isSafeInteger(v)&&v>0)||
    !Object.hasOwn(start,'child-pid')||!Object.hasOwn(start,'pid-namespace')||
    !Object.hasOwn(start,'mnt-namespace')||String(start['pid-namespace'])===parentPidNamespace)return false;
 return end!==null&&typeof end==='object'&&!Array.isArray(end)&&Object.keys(end).length===1&&end['exit-code']===0;
}

function sandboxArguments(backend,{libraries,nodeExecutable,mounts=[],mode,parentNet,outerUid='',timeoutMs}){
 return ['--signal=TERM','--kill-after=5s',String(timeoutMs/1000)+'s',
  ...(backend==='unshare'?[tools.unshare,'-Urn','--']:[]),tools.sandbox,
  '--unshare-all','--unshare-user',...(backend==='unshare'?['--share-net']:[]),
  '--as-pid-1','--die-with-parent','--new-session','--cap-drop','ALL',
  '--disable-userns','--hostname','pob2-readonly','--clearenv',
  ...libraries.flatMap(p=>['--ro-bind',p,p]),
  '--proc','/proc','--dev','/dev','--perms','0700','--size','16777216','--tmpfs','/tmp',
  '--dir','/runtime','--ro-bind',nodeExecutable,'/runtime/node',
  '--dir','/work',...mounts,
  '--perms','0700','--size','16777216','--tmpfs','/work/home',
  '--perms','0700','--size','16777216','--tmpfs','/work/tmp',
  '--remount-ro','/proc','--remount-ro','/dev/pts','--remount-ro','/dev','--remount-ro','/',
  '--setenv','PATH','/usr/bin:/bin','--setenv','HOME','/work/home','--setenv','TMPDIR','/work/tmp',
  '--setenv','LC_ALL','C','--setenv','CI','true','--chdir','/work','--json-status-fd','3','--',
  // Set NPROC only inside the newly established user namespace, so unrelated
  // host UID threads cannot exhaust the worker's per-process accounting limit.
  // prlimit execs the fixed guardian and preserves its namespace-init PID.
  tools.limit,...limits,'/runtime/node','--max-old-space-size=64','--input-type=module','-e',guardianSource,
  '--',String(timeoutMs),mode,parentNet,String(outerUid)];
}

function runFixedSandbox(args,request,parentPid,timeoutMs,buildLab=false){
 return new Promise((ok,bad)=>{
  let child;
  try{child=spawn(tools.deadline,args,{env:{PATH:'/usr/bin:/bin',LC_ALL:'C'},shell:false,stdio:['pipe','pipe','pipe','pipe']});}
  catch{bad(uncertain('SANDBOX_SPAWN_FAILED'));return;}
  let total=0,statusSize=0,stdout=[],status=[],stderr=[],stderrSize=0,fault=null,settled=false,closed=false,closeTimer,cancelTimer;
  const finish=(error,value)=>{
   if(settled)return;
   settled=true;clearTimeout(timer);clearTimeout(closeTimer);clearTimeout(cancelTimer);stdout=[];status=[];
   if(error)bad(error);else ok(value);
  };
  const stop=reason=>{
   if(closed||fault)return;
   fault=reason;
   // EOF is the guardian's primary cancellation signal. Give its namespace
   // init exit a chance to be reported before asking the outer watcher to
   // terminate bootstrap as a backup. Neither mechanism trusts worker code.
   try{child.stdin.end();}catch{}
   cancelTimer=setTimeout(()=>{try{child.kill('SIGTERM');}catch{}},250);
   closeTimer=setTimeout(()=>finish(uncertain('SANDBOX_CLOSE_UNCONFIRMED')),CLOSE_MS);
  };
  const timer=setTimeout(()=>stop('SANDBOX_TIMEOUT'),timeoutMs);
  child.stdout.on('data',bytes=>{
   if(fault||closed)return;
   total+=bytes.length;
   if(total>MAX_WORKER_REPLY){stop('SANDBOX_OUTPUT_LIMIT');return;}
   stdout.push(bytes);
  });
  child.stderr.on('data',bytes=>{
   if(fault||closed)return;
   total+=bytes.length;
   if(buildLab&&(stderrSize+=bytes.length)<=4096)stderr.push(bytes);
   if(total>MAX_WORKER_REPLY)stop('SANDBOX_OUTPUT_LIMIT');
  });
  child.stdio[3].on('data',bytes=>{
   if(fault||closed)return;
   statusSize+=bytes.length;
   if(statusSize>STATUS_LIMIT){stop('SANDBOX_STATUS_LIMIT');return;}
   status.push(bytes);
  });
  for(const stream of [child.stdin,child.stdout,child.stderr,child.stdio[3]])stream.on('error',()=>stop('SANDBOX_STREAM_FAILED'));
  child.on('error',()=>stop('SANDBOX_SPAWN_FAILED'));
  child.once('close',(code,signal)=>{
   closed=true;
   if(fault){finish(uncertain(fault));return;}
   if(code!==0||signal){
    const failure=uncertain(signal?'SANDBOX_PROCESS_SIGNALLED':code===124?'SANDBOX_TIMEOUT':'SANDBOX_PROCESS_FAILED');
    if(buildLab&&stderrSize<=4096){
     const tokens=Buffer.concat(stderr).toString('utf8').split('\n')
      .map(line=>/^POE2_BUILD_LAB_WORKER_FAILED\t((?:BUILD_LAB|INSPECT)_[A-Z0-9_]{1,42})$/.exec(line)?.[1]).filter(Boolean);
     if(tokens.length===1)failure.workerDiagnostic=tokens[0];
    }
    finish(failure);return;
   }
   const reply=Buffer.concat(stdout);
   if(!reply.length||!confirmedScope(Buffer.concat(status),namespace('pid').exec(parentPid)[1])){
    finish(uncertain('SANDBOX_SCOPE_UNCONFIRMED'));return;
   }
   finish(null,reply);
  });
  const frame=Buffer.alloc(request.length+4);frame.writeUInt32BE(request.length);request.copy(frame,4);
  // This pipe intentionally remains open until success or cancellation. The
  // guardian gives the worker a different pipe with the exact body plus EOF.
  child.stdin.write(frame);
 });
}

async function selectNetworkBackend(environment){
 const parentNet=await readlink('/proc/self/ns/net'),parentPid=await readlink('/proc/self/ns/pid');
 if(!namespace('net').test(parentNet)||!namespace('pid').test(parentPid))invalid();
 for(const backend of ['bwrap','unshare']){
  if(backend==='unshare'){
   try{await systemTool(tools.unshare);}catch{throw unavailable('SANDBOX_NETWORK_UNAVAILABLE');}
  }
  let bytes;
  try{
   bytes=await runFixedSandbox(sandboxArguments(backend,{...environment,parentNet,timeoutMs:5000,mode:'probe'}),
    Buffer.alloc(0),parentPid,5000);
  }catch(e){
   // Only a closed, failed fixed probe may select the other equally isolated
   // route. Uncertain termination never starts another scope. No owner input
   // or runtime snapshot participates in either capability probe.
   if(e.diagnostic==='SANDBOX_PROCESS_FAILED')continue;
   throw unavailable('SANDBOX_NETWORK_PROBE_UNCONFIRMED');
  }
  let result;try{result=JSON.parse(bytes.toString('utf8'));}catch{throw unavailable('SANDBOX_NETWORK_PROBE_INVALID');}
  if(!result||Object.keys(result).sort().join(',')!=='net,pid,ppid'||
     !namespace('net').test(result.net)||result.net===parentNet||
     !Number.isSafeInteger(result.pid)||result.pid<=1||result.ppid!==1)
   throw unavailable('SANDBOX_NETWORK_PROBE_INVALID');
  return backend;
 }
 throw unavailable('SANDBOX_NETWORK_UNAVAILABLE');
}

// Successful return means the fixed guardian's PID namespace init exited zero,
// bubblewrap reported that exit and closed all pipes. Nonzero exit, timeout,
// incomplete status, stream failure or excessive output is uncertain: never
// release the reply or claim cleanup. The caller must persist quarantine.
export const createLinuxSandboxExecutor=configuration=>buildExecutor(configuration,'worker');
export const createLinuxBuildLabSandboxExecutor=configuration=>buildExecutor(configuration,'build-lab');
export const createLinuxExperimentSandboxExecutor=configuration=>buildExecutor(configuration,'experiment');
export const createLinuxMigrationSandboxExecutor=configuration=>buildExecutor(configuration,'migration');

async function buildExecutor({codeRoot,nodeExecutable=process.execPath,timeoutMs=120000,outerUid}={},mode){
 const entrypoint={worker:entry,'build-lab':buildLabEntry,experiment:experimentEntry,migration:migrationEntry}[mode];
 const decode={worker:decodeWorkerRequest,'build-lab':decodeBuildLabTrial,experiment:decodeExperimentTrial,migration:decodeMigrationTrial}[mode];
 if(process.platform!=='linux'||typeof process.getuid!=='function'||
    !Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>120000)invalid();
 outerUid=await verifiedOuterUid(outerUid);
 codeRoot=await directory(codeRoot);
 nodeExecutable=await executable(nodeExecutable);
 try{for(const path of [tools.deadline,tools.limit,tools.sandbox])await systemTool(path);}
 catch{throw unavailable('SANDBOX_COMPONENT_MISSING');}
 await checkSandboxCapabilities();
 const worker=await lstat(join(codeRoot,entrypoint));
 if(!worker.isFile()||worker.isSymbolicLink()||worker.nlink!==1)invalid();
 // Dedicated VM's OS libraries are read-only; no /, /home, /etc, owner data,
 // credentials, CI state or host process filesystem is mounted.
 const libraries=[];
 for(const path of ['/usr','/lib','/lib64']){
  try{if((await lstat(path)).isDirectory()||(await lstat(path)).isSymbolicLink())libraries.push(path);else invalid();}
  catch(e){if(e.code!=='ENOENT'||path==='/usr')throw e;}
 }
 const backend=await selectNetworkBackend({libraries,nodeExecutable});
 return async(snapshot,input)=>{
  decode(input);
  const request=Buffer.from(input);
  snapshot=await directory(snapshot,{privateToUser:true});
  if(inside(codeRoot,snapshot)||inside(snapshot,codeRoot)||inside(snapshot,nodeExecutable))invalid();
  const parentNet=await readlink('/proc/self/ns/net'),parentPid=await readlink('/proc/self/ns/pid');
  if(!namespace('net').test(parentNet)||!namespace('pid').test(parentPid))invalid();
  await verifiedOuterUid(outerUid);
  // Bounds below are inherited per-process limits, NOT aggregate cgroup or
  // filesystem-quota claims. Writable worker files are restricted to three
  // separate 16 MiB tmpfs mounts. The supervisor admits one request and bounds
  // retained source snapshots; their preparation precedes these limits.
  // Selection is complete before request bytes or snapshots reach a child.
  // A failed calculation never retries through another backend. The direct
  // route creates its own network namespace; the other creates one with
  // unshare and bwrap shares only that new namespace in the same invocation.
  // An independent outer bootstrap deadline remains. Missing scope or pipe
  // closure stays unverified; the guardian starts only after sandbox setup.
  const args=sandboxArguments(backend,{libraries,nodeExecutable,timeoutMs,mode,parentNet,outerUid,
   mounts:['--ro-bind',codeRoot,'/project','--ro-bind',snapshot,'/work'],
  });
  return runFixedSandbox(args,request,parentPid,timeoutMs,mode!=='worker');
 };
}
