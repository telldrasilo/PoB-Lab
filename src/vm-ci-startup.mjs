// SPDX-License-Identifier: GPL-3.0-only
import {join,isAbsolute,relative,sep} from 'node:path';
import {readVmCiBinding,pinVmCiGit,samePath} from './vm-ci-files.mjs';
import {createVmCiReader} from './vm-ci-reader.mjs';
import {createVmCiGit,createVmCiSync} from './vm-ci-sync.mjs';
import {createLegacyCiHistory,createVmCiService} from './vm-ci-service.mjs';

const unavailable=()=>({status:'UNAVAILABLE',backend:'vm-ci',project:'pob',reason:'VM_CI_BINDING_UNVERIFIED',live:'NOT_RUN'});
const unavailableReader={status:unavailable,result:unavailable,sourceState:unavailable};
const inside=(path,root)=>{const r=relative(root,path);return r===''||(r!=='..'&&!r.startsWith('..'+sep)&&!isAbsolute(r));};

// Pure composition for tests. A present broken binding disables legacy
// dispatch, while all unrelated PoB calculation tools stay available.
export async function prepareVmCiStartup({readBinding,compose}){
  try{
    const binding=await readBinding();
    if(binding===null)return {mode:'LEGACY',service:null,start(){},stop(){}};
    return await compose(binding);
  }catch{
    return {mode:'VM_CI',service:createVmCiService({reader:unavailableReader}),start(){},stop(){}};
  }
}
export function createVmCiStartup({stateRoot,runtimeRoot,env=process.env,admissionOpen}){
  return prepareVmCiStartup({readBinding:()=>readVmCiBinding(stateRoot),compose:binding=>{
    if(process.platform!=='win32'||typeof env.ProgramData!=='string'||!isAbsolute(env.ProgramData)||
       samePath(binding.sourceRoot,runtimeRoot)||inside(binding.sourceRoot,runtimeRoot)||inside(runtimeRoot,binding.sourceRoot)||
       inside(stateRoot,binding.sourceRoot)||inside(binding.sourceRoot,stateRoot))throw Error();
    const dbPath=join(env.ProgramData,'VM-CI','queue.sqlite');
    const reader=createVmCiReader({dbPath,...binding});
    let sync={status:()=>({state:'DISABLED'}),start(){},stop(){},idle:()=>Promise.resolve()};
    if(binding.autoSync){
      try{
        const verifyGit=pinVmCiGit(binding.gitExecutable,binding.gitSha256);
        const git=createVmCiGit({...binding,verifyGit});
        sync=createVmCiSync({dbPath,legacyDbPath:join(stateRoot,'ci.sqlite'),binding,reader,git,admissionOpen});
      }catch{
        // A missing/changed fetch tool does not invalidate readable receipts.
        sync={status:()=>({state:'UNAVAILABLE',reason:'VM_CI_GIT_UNVERIFIED'}),start(){},stop(){},idle:()=>Promise.resolve()};
      }
    }
    const history=createLegacyCiHistory(join(stateRoot,'ci.sqlite'));
    return {mode:'VM_CI',service:createVmCiService({reader,sync,history}),start:()=>sync.start(),stop:()=>sync.stop()};
  }});
}
