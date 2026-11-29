// Early real Windows regression of the production Node -> PS 5.1 helper.
// CI scratch only, no owner data, secrets, credentials or external service.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,mkdir,writeFile,readFile,realpath,rm,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createPrivateScratch,ensurePrivateDirectory,assertPrivateDirectory,assertPrivateFile} from '../src/private-directory.mjs';

assert.equal(process.platform,'win32');
assert.equal(process.env.GITHUB_ACTIONS,'true');
const root=await mkdtemp(join(await realpath(process.env.RUNNER_TEMP),'pob ACL process '));
const acl=(path,...args)=>{
 try{execFileSync('icacls.exe',[path,...args],{stdio:'pipe',windowsHide:true,timeout:15000});}
 catch{throw Error('SYNTHETIC_ACL_SETUP_FAILED');}
};
const expectUnsafe=async operation=>{
 try{await operation();}
 catch(e){
  if(e.message==='PRIVATE_ACL_UNSAFE'&&/^PRIVATE_ACL_HELPER_REJECTED_AT_(RULES|DACL)$/.test(e.cause?.message??''))return;
  throw e; // preserve sanitized timeout/spawn/stage diagnosis
 }
 throw Error('SYNTHETIC_UNSAFE_ACL_ACCEPTED');
};
try{
 acl(root,'/grant','*S-1-1-0:(OI)(CI)RX');
 const unsafe=join(root,'existing');
 await mkdir(unsafe);
 await expectUnsafe(()=>ensurePrivateDirectory(unsafe));
 assert.deepEqual(await readdir(unsafe),[]);
 const scratch=await createPrivateScratch(root,'private-');
 await assertPrivateDirectory(scratch);
 const file=join(scratch,'synthetic.xml');
 await writeFile(file,'SYNTHETIC_BYTES',{flag:'wx'});
 await assertPrivateFile(file);
 acl(file,'/grant','*S-1-1-0:R');
 try{await expectUnsafe(()=>assertPrivateFile(file));}
 finally{acl(file,'/remove:g','*S-1-1-0');}
 await assertPrivateFile(file);
 assert.equal(await readFile(file,'utf8'),'SYNTHETIC_BYTES');
 const directory=join(root,'private variant directory');
 // Exercise repeat and simultaneous creation; never overwrite existing ACL.
 const results=await Promise.allSettled([ensurePrivateDirectory(directory),ensurePrivateDirectory(directory)]);
 for(const result of results)if(result.status==='rejected')throw result.reason;
 await assertPrivateDirectory(directory);
 console.log('WINDOWS_ACL_HELPER_NODE_PROCESS_PASSED');
}catch(e){
 // Only a known diagnostic code may cross the CI log boundary.
 const detail=e?.cause?.message;
 if(typeof detail==='string'&&/^PRIVATE_ACL_HELPER_(CONFIG|TIMEOUT|OUTPUT_LIMIT|REJECTED|SPAWN|BAD_REPLY)(?:_AT_(START|IDENTITY|CREATE|ATTRIBUTES|DACL|RULES|DONE))?$/.test(detail))console.error(detail);
 throw Error('WINDOWS_ACL_HELPER_NODE_PROCESS_FAILED');
}finally{await rm(root,{recursive:true,force:true});}
