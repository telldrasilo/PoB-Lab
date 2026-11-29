// Trusted local filesystem protection; not a public RPC or OS sandbox.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {randomBytes} from 'node:crypto';
import {mkdir,mkdtemp,lstat} from 'node:fs/promises';
import {join,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isolatedUpstreamEnvironment} from './child-env.mjs';
const run=promisify(execFile);
const stages=new Set(['START','IDENTITY','CREATE','ATTRIBUTES','DACL','RULES','DONE']);
// A bounded, allowlisted diagnostic only. Never return child argv, output,
// paths, SIDs, environment or raw exceptions to callers or logs.
function aclError(reason,stderr=''){
 const stage=String(stderr).split(/\r?\n/).filter(l=>l.startsWith('PRIVATE_ACL_STAGE_')).at(-1)?.slice('PRIVATE_ACL_STAGE_'.length);
 return new Error('PRIVATE_ACL_UNSAFE',{cause:new Error('PRIVATE_ACL_HELPER_'+reason+(stages.has(stage)?'_AT_'+stage:''))});
}
const script=fileURLToPath(new URL('../scripts/lib/private-directory.ps1',import.meta.url));
async function windowsAcl(mode,path){
 if(process.platform!=='win32')return;
 const root=process.env.SystemRoot;
 if(!root||!isAbsolute(root)||!isAbsolute(path))throw aclError('CONFIG');
 const executable=join(root,'System32','WindowsPowerShell','v1.0','powershell.exe');
 let result;
 try{
  const pending=run(executable,['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',script,'-Mode',mode,'-Path',path],{
   env:isolatedUpstreamEnvironment(),windowsHide:true,shell:false,timeout:15000,maxBuffer:4096,encoding:'utf8'});
  // execFile leaves stdin open by default. Windows PowerShell must see EOF,
  // even with -NonInteractive/-File, rather than wait on a redirected pipe.
  pending.child.stdin.on('error',()=>{}); // child may already have exited
  pending.child.stdin.end();
  result=await pending;
 }catch(e){
  const reason=e?.code==='ERR_CHILD_PROCESS_STDIO_MAXBUFFER'?'OUTPUT_LIMIT':e?.killed?'TIMEOUT':typeof e?.code==='number'?'REJECTED':'SPAWN';
  throw aclError(reason,e?.stderr);
 }
 if(result.stdout.trim()!=='PRIVATE_ACL_VERIFIED')throw aclError('BAD_REPLY',result.stderr);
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
