import {opendir,lstat,realpath,open} from 'node:fs/promises';
import {join} from 'node:path';
import {safeBuildName,MAX_XML_BYTES} from './guards.mjs';
import {sameFileSnapshot,protectedReadFlags} from './file-identity.mjs';

export const MAX_BUILD_DIRECTORY_ENTRIES=4096;
export const MAX_LISTED_BUILDS=150;

// Snapshot of names only, not a promise that XML content is valid or unchanged.
// Source reader must still enforce all its identity and XML checks.
export async function listBuildNames(buildsDir){
  const root=await realpath(buildsDir);
  const dir=await opendir(root,{bufferSize:32});
  const names=[];
  let count=0;
  for await(const entry of dir){
    if(++count>MAX_BUILD_DIRECTORY_ENTRIES)throw Error('BUILD_CATALOG_LIMIT');
    if(!entry.isFile())continue;
    try{names.push(safeBuildName(entry.name));}catch{}
  }
  const result=[];
  for(const name of names.sort()){
    const stat=await lstat(join(root,name)).catch(e=>{
      if(e.code==='ENOENT')return null;
      throw e;
    });
    if(!stat?.isFile()||stat.isSymbolicLink()||stat.nlink!==1||stat.size>MAX_XML_BYTES)continue;
    result.push(name);
    if(result.length===MAX_LISTED_BUILDS)break;
  }
  return result;
}

// Read through one handle, bounded even if the file grows after lstat.
// Compare pathname and opened-file identity before and after reading. On
// Windows this is defense in depth, not a guarantee against hostile reparse races.
const allowedFile=s=>s.isFile()&&!s.isSymbolicLink()&&s.nlink===1n&&s.size<=BigInt(MAX_XML_BYTES);
export async function readBoundedBuildFile(file){
 const before=await lstat(file,{bigint:true});
 if(!allowedFile(before)||await realpath(file)!==file)throw Error('BUILD_NOT_ALLOWED');
 const handle=await open(file,protectedReadFlags());
 try{
  const opened=await handle.stat({bigint:true});
  if(!allowedFile(opened)||!sameFileSnapshot(before,opened)||await realpath(file)!==file)throw Error('BUILD_CHANGED_DURING_READ');
  // Size conversion is safe only after the exact bounded check above.
  const buf=Buffer.alloc(Number(opened.size)+1);
  let total=0;
  while(total<buf.length){
   const {bytesRead}=await handle.read(buf,total,buf.length-total,null);
   if(!bytesRead)break;
   total+=bytesRead;
  }
  const after=await handle.stat({bigint:true}),named=await lstat(file,{bigint:true});
  if(BigInt(total)!==opened.size||!allowedFile(after)||!allowedFile(named)||!sameFileSnapshot(opened,after)||!sameFileSnapshot(after,named)||await realpath(file)!==file)throw Error('BUILD_CHANGED_DURING_READ');
  return buf.subarray(0,total);
 }finally{await handle.close();}
}
