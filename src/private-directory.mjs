// Trusted local filesystem protection; not a public RPC or OS sandbox.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {randomBytes} from 'node:crypto';
import {mkdir,mkdtemp,lstat} from 'node:fs/promises';
import {join,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isolatedUpstreamEnvironment} from './child-env.mjs';
const run=promisify(execFile);
const script=fileURLToPath(new URL('../scripts/lib/private-directory.ps1',import.meta.url));
async function windowsAcl(mode,path){
 if(process.platform!=='win32')return;
 const root=process.env.SystemRoot;
 if(!root||!isAbsolute(root)||!isAbsolute(path))throw Error('PRIVATE_ACL_UNSAFE');
 const executable=join(root,'System32','WindowsPowerShell','v1.0','powershell.exe');
 try{
  const {stdout}=await run(executable,['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',script,'-Mode',mode,'-Path',path],{
   env:isolatedUpstreamEnvironment(),windowsHide:true,shell:false,timeout:15000,maxBuffer:4096,encoding:'utf8'});
  if(stdout.trim()!=='PRIVATE_ACL_VERIFIED')throw Error('PRIVATE_ACL_UNSAFE');
 }catch{throw Error('PRIVATE_ACL_UNSAFE');}
}
export async function ensurePrivateDirectory(path){
 if(process.platform==='win32')return windowsAcl('EnsureDirectory',path);
 await mkdir(path,{mode:0o700}).catch(e=>{if(e.code!=='EEXIST')throw e;});
}
export const assertPrivateDirectory=path=>windowsAcl('CheckDirectory',path);
export const assertPrivateFile=path=>windowsAcl('CheckFile',path);
// Trusted canonical OS temporary parent; no reuse or ACL change on the parent.
export async function createPrivateScratch(parent,prefix){
 if(process.platform!=='win32')return mkdtemp(join(parent,prefix));
 const path=join(parent,prefix+randomBytes(16).toString('hex'));
 const existing=await lstat(path).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
 if(existing)throw Error('PRIVATE_ACL_UNSAFE');
 await windowsAcl('FreshDirectory',path);
 return path;
}
