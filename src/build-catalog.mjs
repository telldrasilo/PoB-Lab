import {opendir,lstat,realpath} from 'node:fs/promises';
import {join} from 'node:path';
import {safeBuildName,MAX_XML_BYTES} from './guards.mjs';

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
