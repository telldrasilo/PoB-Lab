// SPDX-License-Identifier: GPL-3.0-only
// Only independently installed OS utilities may use a protected symlink or
// multicall alias. Project, runtime and Node admission keep their own rules.
import {lstat,readlink,realpath} from 'node:fs/promises';
import {posix as path} from 'node:path';
import {sameFileSnapshot} from '../../src/file-identity.mjs';

const aliases=new Set(['/usr/bin/timeout','/usr/bin/prlimit','/usr/bin/bwrap','/usr/bin/unshare']);
const MAX_LINKS=40,MAX_STEPS=256,MAX_PATH_BYTES=4096;
const invalid=()=>Error('POB2_SYSTEM_TOOL_UNVERIFIED');
const within=(root,value)=>value===root||value.startsWith(root==='/'?'/':root+'/');
const bounded=value=>typeof value==='string'&&value.length>0&&!value.includes('\0')&&Buffer.byteLength(value)<=MAX_PATH_BYTES;

async function inspectAlias(alias,{root,ownerUid}){
 try{
  if(process.platform!=='linux'||!bounded(root)||!bounded(alias)||!path.isAbsolute(root)||
   path.resolve(root)!==root||!path.isAbsolute(alias)||path.resolve(alias)!==alias||!within(root,alias)||
   !Number.isSafeInteger(ownerUid)||ownerUid<0||ownerUid>4294967294||await realpath(root)!==root)throw invalid();
  const owner=BigInt(ownerUid),observed=[];
  const owned=stat=>stat.uid===owner&&(stat.mode&0o022n)===0n;
  const inspect=async name=>{
   const stat=await lstat(name,{bigint:true});observed.push([name,stat]);return stat;
  };
  const initial=await inspect(root);
  if(!initial.isDirectory()||initial.isSymbolicLink()||!owned(initial))throw invalid();
  let current=root,pending=path.relative(root,alias).split('/'),links=0,steps=0,final;
  while(pending.length){
   if(++steps>MAX_STEPS)throw invalid();
   const component=pending.shift();
   if(!component||component==='.')continue;
   if(component==='..'){
    if(current===root)throw invalid();
    current=path.dirname(current);continue;
   }
   const candidate=path.join(current,component);
   if(!bounded(candidate)||!within(root,candidate))throw invalid();
   const stat=await inspect(candidate);
   if(stat.isSymbolicLink()){
    // Linux symlinks normally display 0777. Their owner and already verified
    // containing directory control replacement; those mode bits do not.
    if(stat.uid!==owner||++links>MAX_LINKS)throw invalid();
    const target=await readlink(candidate);
    if(!bounded(target))throw invalid();
    if(path.isAbsolute(target)){
     if(!within(root,target))throw invalid();
     current=root;
     pending=[...target.slice(root==='/'?1:root.length+1).split('/'),...pending];
    }else pending=[...target.split('/'),...pending];
    continue;
   }
   if(!owned(stat))throw invalid();
   if(pending.length){
    if(!stat.isDirectory())throw invalid();
    current=candidate;
   }else{
    if(!stat.isFile()||(stat.mode&0o111n)===0n)throw invalid();
    final=candidate;
   }
  }
  if(!final||await realpath(alias)!==final)throw invalid();
  // Root administration is trusted. Recheck the observed chain to refuse
  // changes during inspection; this is not atomic execution or root defense.
  for(const [name,before] of observed){
   const after=await lstat(name,{bigint:true});
   if(!sameFileSnapshot(before,after)||['mode','uid','gid','nlink'].some(k=>before[k]!==after[k]))throw invalid();
  }
  // Preserve basename/argv0 dispatch for installed multicall implementations.
  return alias;
 }catch{throw invalid();}
}

export async function verifyLinuxSystemTool(alias){
 if(!aliases.has(alias))throw invalid();
 return inspectAlias(alias,{root:'/',ownerUid:0});
}

// Internal real-filesystem fixture seam. Production has no configurable root
// or owner UID and calls only verifyLinuxSystemTool above.
export async function verifySystemToolFixture({alias,root,ownerUid}={}){
 if(root==='/')throw invalid();
 return inspectAlias(alias,{root,ownerUid});
}
