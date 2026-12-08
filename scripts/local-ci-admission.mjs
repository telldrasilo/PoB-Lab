// SPDX-License-Identifier: GPL-3.0-only
// Fixed Windows-local CLI for the lifecycle owner. Not callable through MCP.
// The future launcher must hold the lifecycle mutex; no enrollment here.
import {join,isAbsolute} from 'node:path';
import {lstatSync,realpathSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {changeLifecycleAdmission,assertLifecycleQueueIdle} from '../src/local-ci-admission.mjs';
const action=process.argv[2];
try{
 if(process.platform!=='win32'||process.argv.length!==3||!['check','open','close'].includes(action)||
    !process.env.LOCALAPPDATA||!isAbsolute(process.env.LOCALAPPDATA))throw Error('CI_LOCAL_ONLY');
 const root=join(process.env.LOCALAPPDATA,'PoB-CI-Host'),path=join(root,'ci.sqlite');
 for(const suffix of ['','-journal','-wal','-shm']){
  try{
   const file=path+suffix,s=lstatSync(file);
   if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1||
      realpathSync.native(file).toLowerCase()!==file.toLowerCase())throw Error('CI_LIFECYCLE_STATE_REVIEW');
  }catch(e){if(!suffix||e.code!=='ENOENT')throw e;}
 }
 const db=new DatabaseSync(path,{readOnly:action==='check'});
 try{
  if(action==='check'){assertLifecycleQueueIdle(db);console.log('POB_CI_QUEUE_IDLE');}
  else console.log(changeLifecycleAdmission(db,root,action));
 }finally{db.close();}
}catch(e){
 console.error(['CI_LOCAL_ONLY','CI_BUSY_OR_RECOVERY','CI_ADMISSION_ALREADY_OPEN'].includes(e?.message)?e.message:'CI_LIFECYCLE_STATE_REVIEW');
 process.exitCode=1;
}
