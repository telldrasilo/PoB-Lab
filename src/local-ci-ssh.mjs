// SPDX-License-Identifier: GPL-3.0-only
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFileSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {isIPv4} from 'node:net';
import {fileURLToPath} from 'node:url';
import {validRevision,CiNotDispatched} from './local-ci.mjs';
const exec=promisify(execFile);
const root=fileURLToPath(new URL('../',import.meta.url));
export function createSshExecutor({platform=process.platform,env=process.env,run=exec,read=readFileSync,exists=existsSync,project=root}={}) {
  if(platform!=='win32')throw Error('CI_WINDOWS_HOST_REQUIRED');
  const {SystemRoot,USERPROFILE}=env;
  if(!SystemRoot||!USERPROFILE)throw Error('CI_HOST_CONFIG_MISSING');
  const config=JSON.parse(read(join(project,'workspace','secrets','pob-ci-host.json'),'utf8').replace(/^\uFEFF/,''));
  if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(config?.vmId)||!/^[A-F0-9]{12}$/.test(config?.mac)||typeof config?.hostKeyAlias!=='string'||!/^([A-Za-z0-9][A-Za-z0-9.-]{0,127})$/.test(config.hostKeyAlias))throw Error('CI_HOST_CONFIG_INVALID');
  const ps=join(SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  const ssh=join(SystemRoot,'System32','OpenSSH','ssh.exe');
  const key=join(USERPROFILE,'.ssh','pob-ci-host');
  const known=join(USERPROFILE,'.ssh','known_hosts');
  const resolver=resolve(project,'scripts','ci','resolve-pob-ci.ps1');
  if(![ps,ssh,key,known,resolver].every(exists))throw Error('CI_HOST_COMPONENT_MISSING');
  const childEnv=Object.fromEntries(['SystemRoot','WINDIR','SystemDrive','USERPROFILE','LOCALAPPDATA','APPDATA','TEMP','TMP','COMPUTERNAME'].filter(k=>typeof env[k]==='string').map(k=>[k,env[k]]));
  childEnv.Path=join(SystemRoot,'System32')+';'+join(SystemRoot,'System32','WindowsPowerShell','v1.0')+';'+join(SystemRoot,'System32','OpenSSH');
  const options={env:childEnv,windowsHide:true,maxBuffer:16384,encoding:'utf8'};
  return async (revision,recipe)=>{
    if(!validRevision(revision)||!['linux-offline','linux-poe2-engine'].includes(recipe))throw Error('CI_INVALID_REQUEST');
    let sshArgs;
    try {
    const ip=(await run(ps,['-NoProfile','-NonInteractive','-ExecutionPolicy','RemoteSigned','-File',resolver,'-VmId',config.vmId,'-Mac',config.mac],{...options,timeout:120000})).stdout.trim();
    if(!isIPv4(ip)||!/^172\.(1[6-9]|2[0-9]|3[01])\./.test(ip))throw new CiNotDispatched('CI_ADDRESS_INVALID');
    sshArgs=['-F','none','-T','-n','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes','-o','HostKeyAlias='+config.hostKeyAlias,'-o','CheckHostIP=no','-o','UpdateHostKeys=no','-o','GlobalKnownHostsFile=none','-o','IdentityAgent=none','-o','ForwardAgent=no','-o','ForwardX11=no','-o','ClearAllForwardings=yes','-o','IdentitiesOnly=yes','-o','PasswordAuthentication=no','-o','KbdInteractiveAuthentication=no','-o','PreferredAuthentications=publickey','-o','ConnectTimeout=5','-o','ServerAliveInterval=15','-o','ServerAliveCountMax=2','-o','UserKnownHostsFile=~/.ssh/known_hosts','-i',key,'pobrunner@'+ip];
    const probe=await run(ssh,[...sshArgs,'probe'],{...options,timeout:15000});
    if(probe.stdout.trim()!=='POB_CI_PROBE_OK pobrunner')throw new CiNotDispatched('CI_PROBE_UNVERIFIED');
    } catch(e) {
      if(e instanceof CiNotDispatched)throw e;
      throw new CiNotDispatched('CI_PREFLIGHT_FAILED');
    }
    const {stdout}=await run(ssh,[...sshArgs,'run',recipe,revision],{...options,timeout:2400000});
    return stdout;
  };
}
