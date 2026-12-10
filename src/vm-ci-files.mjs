// SPDX-License-Identifier: GPL-3.0-only
// Fixed, private PoB enrollment. No request may select these paths or values.
import {lstatSync,realpathSync,readFileSync,openSync,fstatSync,readSync,closeSync} from 'node:fs';
import {resolve,dirname,join,isAbsolute} from 'node:path';
import {createHash} from 'node:crypto';
import {protectedReadFlags,sameFileIdentity,sameFileSnapshot} from './file-identity.mjs';
import {assertPrivateDirectory,assertPrivateFile} from './private-directory.mjs';
import {validJobId} from './local-ci.mjs';

export const VM_CI_REF='refs/heads/research/poe2-engine';
export const VM_CI_URL='https://github.com/telldrasilo/PoB-Lab.git';
const fail=()=>{throw Error('VM_CI_BINDING_UNVERIFIED');};
export const samePath=(a,b)=>process.platform==='win32'?resolve(a).toLowerCase()===resolve(b).toLowerCase():resolve(a)===resolve(b);
export function ordinaryVmCiPath(path,directory=false,pinnedExecutable=false){
  if(typeof path!=='string'||!isAbsolute(path))fail();
  const s=lstatSync(path,{bigint:true});
  if(s.isSymbolicLink()||(directory?!s.isDirectory():!s.isFile())||!samePath(path,realpathSync.native(path)))fail();
  if(!directory&&!pinnedExecutable&&s.nlink!==1n)fail();
  return s;
}
export function ordinaryVmCiParents(path){
  for(let p=resolve(path);;){
    ordinaryVmCiPath(p,true);const up=dirname(p);if(up===p)break;p=up;
  }
}
export function validateVmCiBinding(v){
  const keys=['version','registrationId','sourceRoot','gitExecutable','gitSha256','autoSync'];
  if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).sort().join()!==keys.sort().join()||
     v.version!==1||!validJobId(v.registrationId)||
     !['sourceRoot','gitExecutable'].every(k=>typeof v[k]==='string'&&isAbsolute(v[k])&&resolve(v[k])===v[k]&&!/[\0\r\n]/.test(v[k]))||
     typeof v.gitSha256!=='string'||!/^[a-f0-9]{64}$/.test(v.gitSha256)||typeof v.autoSync!=='boolean')fail();
  return Object.freeze({...v,ref:VM_CI_REF});
}
// Missing means legacy mode. Present but unreadable/invalid means an enrolled
// mode that is unavailable, never permission to dispatch through legacy CI.
export async function readVmCiBinding(stateRoot){
  let fd;
  try{
    ordinaryVmCiParents(stateRoot);
    const root=ordinaryVmCiPath(stateRoot,true),path=join(stateRoot,'vm-ci.json');
    let before;
    try{before=ordinaryVmCiPath(path);}catch(e){if(e.code==='ENOENT')return null;throw e;}
    if(before.size<1n||before.size>4096n)fail();
    const checks=await Promise.allSettled([assertPrivateDirectory(stateRoot),assertPrivateFile(path)]);
    if(checks.some(x=>x.status!=='fulfilled'))fail();
    ordinaryVmCiParents(stateRoot);
    if(!sameFileIdentity(root,ordinaryVmCiPath(stateRoot,true))||!sameFileSnapshot(before,ordinaryVmCiPath(path)))fail();
    fd=openSync(path,protectedReadFlags());
    const opened=fstatSync(fd,{bigint:true});
    if(!sameFileSnapshot(before,opened))fail();
    const bytes=Buffer.alloc(Number(opened.size)+1);let n=0;
    while(n<bytes.length){const got=readSync(fd,bytes,n,bytes.length-n,n);if(!got)break;n+=got;}
    if(n!==Number(opened.size)||!sameFileSnapshot(opened,fstatSync(fd,{bigint:true}))||
       !sameFileSnapshot(opened,ordinaryVmCiPath(path))||!sameFileIdentity(root,ordinaryVmCiPath(stateRoot,true)))fail();
    return validateVmCiBinding(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,n))));
  }catch{fail();}
  finally{if(fd!==undefined)closeSync(fd);}
}
export function pinVmCiGit(path,sha256){
  ordinaryVmCiParents(dirname(path));
  // Git for Windows can install the same pinned binary under multiple names.
  // This exception applies to the hashed executable, never private data.
  const executable=()=>ordinaryVmCiPath(path,false,true);
  const before=executable();
  if(before.size<1n||before.size>64n*1024n*1024n)fail();
  const verify=()=>{
    if(!sameFileSnapshot(before,executable())||
       createHash('sha256').update(readFileSync(path)).digest('hex')!==sha256||
       !sameFileSnapshot(before,executable()))fail();
  };
  verify();
  return verify;
}
