// SPDX-License-Identifier: GPL-3.0-only
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFileSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {isIPv4} from 'node:net';
import {fileURLToPath} from 'node:url';
import {validRevision,CiNotDispatched} from './local-ci.mjs';
import {PUBLIC_CAMPAIGN_RECIPE} from './public-ci-receipt.mjs';
import {PUBLIC_ENDGAME_RECIPE} from './public-endgame-ci-receipt.mjs';
const execAsync=promisify(execFile);
const exec=(...args)=>{const pending=execAsync(...args);pending.child?.stdin?.end();return pending;};
// Keep normal Windows OS/module discovery, not the gateway's secrets or executable paths.
const systemEnvNames=['SystemRoot','WINDIR','SystemDrive','USERPROFILE','LOCALAPPDATA','APPDATA','TEMP','TMP','COMPUTERNAME','ProgramFiles','ProgramFiles(x86)','ProgramW6432','ProgramData','ALLUSERSPROFILE','HOMEDRIVE','HOMEPATH','USERNAME','USERDOMAIN','OS','ComSpec','PATHEXT','PROCESSOR_ARCHITECTURE','PROCESSOR_ARCHITEW6432','NUMBER_OF_PROCESSORS','PUBLIC'];
function systemEnvironment(env){
  const entries=new Map(Object.entries(env).map(([k,v])=>[k.toUpperCase(),v]));
  return Object.fromEntries(systemEnvNames.flatMap(k=>typeof entries.get(k.toUpperCase())==='string'?[[k,entries.get(k.toUpperCase())]]:[]));
}
function failure(stage,error){
  const stderr=typeof error?.stderr==='string'?error.stderr:'';
  const stdout=typeof error?.stdout==='string'?error.stdout.trim():'';
  if(error?.killed||error?.code==='ETIMEDOUT')return new CiNotDispatched(stage==='vm'?'CI_VM_TIMEOUT':'CI_SSH_TIMEOUT');
  if(stage==='vm'){
    for(const code of ['VM_ID_REQUIRED','VM_IDENTITY_CHANGED','HOST_MEMORY_RESERVE','VM_STATE_REVIEW','VM_ADDRESS_AMBIGUOUS','VM_ADDRESS_UNAVAILABLE'])if(stderr.includes(code))return new CiNotDispatched('CI_'+code);
    if(/CommandNotFoundException|CouldNotAutoloadMatchingModule|ModuleNotFound/i.test(stderr))return new CiNotDispatched('CI_VM_MODULE_UNAVAILABLE');
    if(/AccessDenied|UnauthorizedAccess|Access is denied/i.test(stderr))return new CiNotDispatched('CI_VM_ACCESS_DENIED');
    return new CiNotDispatched('CI_VM_RESOLVER_FAILED');
  }
  if(stdout==='POB_CI_PROBE_MISSING_COMPONENT')return new CiNotDispatched('CI_PROBE_COMPONENT_MISSING');
  if(stdout==='POB_CI_PROBE_NODE_VERSION')return new CiNotDispatched('CI_PROBE_NODE_VERSION');
  if(/Host key verification failed|REMOTE HOST IDENTIFICATION HAS CHANGED|No .* host key is known/i.test(stderr))return new CiNotDispatched('CI_SSH_HOST_KEY_FAILED');
  if(/Permission denied|no such identity|Load key/i.test(stderr))return new CiNotDispatched('CI_SSH_AUTH_FAILED');
  if(/Connection timed out|Connection refused|No route to host|Connection reset/i.test(stderr))return new CiNotDispatched('CI_SSH_CONNECTION_FAILED');
  return new CiNotDispatched('CI_PROBE_FAILED');
}
const root=fileURLToPath(new URL('../',import.meta.url));
export function createSshExecutor({platform=process.platform,env=process.env,run=exec,read=readFileSync,exists=existsSync,project=root}={}) {
  if(platform!=='win32')throw Error('CI_WINDOWS_HOST_REQUIRED');
  const childEnv=systemEnvironment(env);
  const {SystemRoot,USERPROFILE}=childEnv;
  if(!SystemRoot||!USERPROFILE)throw Error('CI_HOST_CONFIG_MISSING');
  const config=JSON.parse(read(join(project,'workspace','secrets','pob-ci-host.json'),'utf8').replace(/^\uFEFF/,''));
  if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(config?.vmId)||!/^[A-F0-9]{12}$/.test(config?.mac)||typeof config?.hostKeyAlias!=='string'||!/^([A-Za-z0-9][A-Za-z0-9.-]{0,127})$/.test(config.hostKeyAlias))throw Error('CI_HOST_CONFIG_INVALID');
  const ps=join(SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  const ssh=join(SystemRoot,'System32','OpenSSH','ssh.exe');
  const key=join(USERPROFILE,'.ssh','pob-ci-host');
  const known=join(USERPROFILE,'.ssh','known_hosts');
  const resolver=resolve(project,'scripts','ci','resolve-pob-ci.ps1');
  if(![ps,ssh,key,known,resolver].every(exists))throw Error('CI_HOST_COMPONENT_MISSING');
  const psHome=join(SystemRoot,'System32','WindowsPowerShell','v1.0');
  childEnv.Path=[join(SystemRoot,'System32'),SystemRoot,join(SystemRoot,'System32','Wbem'),psHome,join(SystemRoot,'System32','OpenSSH')].join(';');
  childEnv.PSModulePath=[...(childEnv.ProgramFiles?[join(childEnv.ProgramFiles,'WindowsPowerShell','Modules')]:[]),join(psHome,'Modules')].join(';');
  const options={env:childEnv,windowsHide:true,maxBuffer:16384,encoding:'utf8'};
  async function resolveAddress(noStart=false){
    let ip;
    try {ip=(await run(ps,['-NoProfile','-NonInteractive','-ExecutionPolicy','RemoteSigned','-File',resolver,'-VmId',config.vmId,'-Mac',config.mac,...(noStart?['-NoStart']:[])],{...options,timeout:noStart?20000:120000})).stdout.trim();}
    catch(error){
      if(noStart&&typeof error?.stderr==='string'&&error.stderr.includes('VM_NOT_RUNNING'))throw Error('CI_VM_NOT_RUNNING');
      throw failure('vm',error);
    }
    if(!isIPv4(ip)||!/^172\.(1[6-9]|2[0-9]|3[01])\./.test(ip))throw new CiNotDispatched('CI_ADDRESS_INVALID');
    return ['-F','none','-T','-n','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes','-o','HostKeyAlias='+config.hostKeyAlias,'-o','CheckHostIP=no','-o','UpdateHostKeys=no','-o','GlobalKnownHostsFile=none','-o','IdentityAgent=none','-o','ForwardAgent=no','-o','ForwardX11=no','-o','ClearAllForwardings=yes','-o','IdentitiesOnly=yes','-o','PasswordAuthentication=no','-o','KbdInteractiveAuthentication=no','-o','PreferredAuthentications=publickey','-o','ConnectTimeout=5','-o','ServerAliveInterval=15','-o','ServerAliveCountMax=2','-o','UserKnownHostsFile=~/.ssh/known_hosts','-i',key,'pobrunner@'+ip];
  }
  async function preflight(recipe){
    const sshArgs=await resolveAddress();
    const endgame=recipe===PUBLIC_ENDGAME_RECIPE;
    let probe;
    try{probe=await run(ssh,[...sshArgs,endgame?'probe-endgame':'probe'],{...options,timeout:15000});}
    catch(error){throw failure('ssh',error);}
    if(probe.stdout.trim()!==(endgame?'POB_CI_PROBE_ENDGAME_OK pobrunner':'POB_CI_PROBE_OK pobrunner'))
      throw new CiNotDispatched('CI_PROBE_UNVERIFIED');
    return sshArgs;
  }
  const publicCampaignEnabled=config.publicCampaignEnabled===true;
  const publicEndgameEnabled=config.publicEndgameEnabled===true;
  const readDiagnosticsEnabled=config.readDiagnosticsEnabled===true;
  const execute=async (revision,recipe)=>{
    if(!validRevision(revision)||!['linux-offline','linux-poe2-engine',PUBLIC_CAMPAIGN_RECIPE,PUBLIC_ENDGAME_RECIPE].includes(recipe)||
       (recipe===PUBLIC_CAMPAIGN_RECIPE&&!publicCampaignEnabled)||
       (recipe===PUBLIC_ENDGAME_RECIPE&&!publicEndgameEnabled))throw Error('CI_INVALID_REQUEST');
    const sshArgs=await preflight(recipe);
    const {stdout}=await run(ssh,[...sshArgs,'run',recipe,revision],{...options,timeout:2400000});
    return stdout;
  };
  // Operator-local readiness check only, not an MCP command or a CI result.
  execute.probe=async()=>{await preflight();return 'POB_CI_PREFLIGHT_OK';};
  // This fixed observation has no recipe, revision, path or command arguments.
  // It deliberately bypasses the ordinary preflight, which can start the VM.
  execute.diagnostics=async(...args)=>{
    if(args.length)throw Error('CI_DIAGNOSTICS_REQUEST_INVALID');
    if(!readDiagnosticsEnabled)throw Error('CI_DIAGNOSTICS_DISABLED');
    const sshArgs=await resolveAddress(true);
    try{
      const {stdout}=await run(ssh,[...sshArgs,'diagnostics-v1'],{...options,maxBuffer:32768,timeout:15000});
      return stdout;
    }catch(error){
      const mapped=failure('ssh',error);
      throw Error(mapped.message==='CI_PROBE_FAILED'?'CI_DIAGNOSTICS_TRANSPORT_UNAVAILABLE':mapped.message);
    }
  };
  Object.defineProperty(execute,'publicCampaignEnabled',{value:publicCampaignEnabled});
  Object.defineProperty(execute,'publicEndgameEnabled',{value:publicEndgameEnabled});
  Object.defineProperty(execute,'readDiagnosticsEnabled',{value:readDiagnosticsEnabled});
  return execute;
}
