// SPDX-License-Identifier: GPL-3.0-only
// Explicit publication of authored drafts, not measured candidate storage.
import {createHash,randomUUID} from 'node:crypto';
import {lstat,realpath,mkdir,open,link,unlink} from 'node:fs/promises';
import {isAbsolute,join,dirname,resolve} from 'node:path';
import {deflateSync} from 'node:zlib';
import {safeBuildName} from './guards.mjs';
import {listBuildNames,readBoundedBuildFile} from './build-catalog.mjs';
import {KNIGHT} from '../research/poe2/knight-profile.mjs';
const games=['poe1','poe2'];
const maxBytes=5*1024*1024;
export function validDraftPublish(a){
 return a!==null&&typeof a==='object'&&!Array.isArray(a)&&
  Object.keys(a).length===4&&Object.keys(a).every(k=>['game','title','format','input'].includes(k))&&
  games.includes(a.game)&&typeof a.title==='string'&&/^[A-Za-z0-9][A-Za-z0-9 _-]{0,63}$/.test(a.title)&&
  a.title===a.title.trim()&&['xml','code'].includes(a.format)&&typeof a.input==='string'&&
  Buffer.byteLength(a.input,'utf8')>0&&Buffer.byteLength(a.input,'utf8')<=60000;
}
export const draftPublishTool={name:'pob_publish_draft',description:'Save an explicitly requested authored PoB draft to the owner-configured PoB-Lab subfolder. New filename per content revision, no overwrite, not a measured or verified build. No arbitrary path or URL.',annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true},inputSchema:{type:'object',properties:{game:{enum:games},title:{type:'string',pattern:'^[A-Za-z0-9][A-Za-z0-9 _-]{0,63}$'},format:{enum:['xml','code']},input:{type:'string',minLength:1,maxLength:60000}},required:['game','title','format','input'],additionalProperties:false}};
const fail=code=>{throw Error(code);};
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const samePath=(a,b)=>process.platform==='win32'?a.toLowerCase()===b.toLowerCase():a===b;
async function ordinaryDir(path){
 const parent=dirname(path);
 if(parent!==path)await ordinaryDir(parent);
 const stat=await lstat(path);
 if(!stat.isDirectory()||stat.isSymbolicLink()||!samePath(await realpath(path),path))fail('PUBLISH_UNSAFE_DIRECTORY');
}
async function sameFile(path,bytes){
 const before=await lstat(path);
 if(!before.isFile()||before.isSymbolicLink()||before.nlink!==1||before.size!==bytes.length)fail('PUBLISH_NAME_CONFLICT');
 const f=await open(path,'r');
 try{
  const actual=await f.stat();
  if(actual.dev!==before.dev||actual.ino!==before.ino||actual.nlink!==1||actual.size!==bytes.length)fail('PUBLISH_NAME_CONFLICT');
  const data=Buffer.alloc(bytes.length+1);
  const read=await f.read(data,0,data.length,0);
  const after=await lstat(path);
  if(read.bytesRead!==bytes.length||!data.subarray(0,bytes.length).equals(bytes)||after.dev!==actual.dev||after.ino!==actual.ino||after.nlink!==1)fail('PUBLISH_NAME_CONFLICT');
 }finally{await f.close();}
}
export function normalizeDraftPublishRoots(roots){
 if(!roots||typeof roots!=='object'||Array.isArray(roots)||Object.keys(roots).some(k=>!games.includes(k)))fail('PUBLISH_CONFIG_INVALID');
 const approved=new Map();
 for(const game of games){
  if(roots[game]===undefined)continue;
  if(typeof roots[game]!=='string'||!isAbsolute(roots[game]))fail('PUBLISH_CONFIG_INVALID');
  approved.set(game,resolve(roots[game]));
 }
 if(!approved.size||approved.size===2&&samePath(approved.get('poe1'),approved.get('poe2')))fail('PUBLISH_CONFIG_INVALID');
 return approved;
}
// Roots and decoder are injected by trusted local composition, never by RPC.
// Do not bind this operation to a production gateway until write scope is approved.
export function createDraftPublisher({roots,decode}){
 if(typeof decode!=='function')fail('PUBLISH_CONFIG_INVALID');
 const approved=normalizeDraftPublishRoots(roots);
 let busy=false;
 return async args=>{
  if(!validDraftPublish(args))fail('PUBLISH_INVALID_ARGUMENT');
  const root=approved.get(args.game);
  if(!root)fail('PUBLISH_GAME_UNCONFIGURED');
  if(busy)fail('PUBLISH_BUSY');
  busy=true;
  let tmp,handle,tempIdentity;
  try{
   const xml=await decode(args);
   if(typeof xml!=='string'||!xml.length||Buffer.byteLength(xml,'utf8')>maxBytes||Buffer.from(xml,'utf8').toString('utf8')!==xml)fail('PUBLISH_INVALID_XML');
   const bytes=Buffer.from(xml,'utf8'),sha256=hash(bytes);
   await ordinaryDir(root);
   const folder=join(root,'PoB-Lab');
   try{await mkdir(folder,{mode:0o700});}catch(e){if(e.code!=='EEXIST')throw e;}
   await ordinaryDir(folder);
   const filename=`${args.title} - DRAFT ${sha256.slice(0,16)}.xml`,dest=join(folder,filename);
   const result={game:args.game,filename,folder:'PoB-Lab',sha256,verification:'DRAFT_NOT_MEASURED'};
   try{await sameFile(dest,bytes);return {...result,status:'ALREADY_PRESENT'};}catch(e){if(e.code!=='ENOENT')throw e;}
   // Write and sync before atomic no-replace link on the same local volume.
   const pending=join(folder,`.publish-${randomUUID()}.tmp`);
   handle=await open(pending,'wx+',0o600);
   tmp=pending;tempIdentity=await handle.stat();
   await handle.writeFile(bytes);await handle.sync();
   const verify=Buffer.alloc(bytes.length+1);
   const read=await handle.read(verify,0,verify.length,0);
   if(read.bytesRead!==bytes.length||!verify.subarray(0,bytes.length).equals(bytes))fail('PUBLISH_WRITE_MISMATCH');
   await handle.close();handle=null;
   await ordinaryDir(folder);
   try{await link(tmp,dest);}catch(e){if(e.code==='EEXIST')fail('PUBLISH_NAME_CONFLICT');throw e;}
   await unlink(tmp);tmp=null;
   await sameFile(dest,bytes);
   return {...result,status:'PUBLISHED_DRAFT'};
  }catch(e){
   if(typeof e.message==='string'&&/^PUBLISH_[A-Z_]+$/.test(e.message))throw e;
   fail('PUBLISH_FAILED');
  }finally{
   try{
    if(handle)await handle.close();
    if(tmp){
     const current=await lstat(tmp);
     if(!tempIdentity||current.dev!==tempIdentity.dev||current.ino!==tempIdentity.ino||current.isSymbolicLink())fail('PUBLISH_CLEANUP_UNCONFIRMED');
     await unlink(tmp);
    }
   }catch{fail('PUBLISH_CLEANUP_UNCONFIRMED');}finally{busy=false;}
  }
 };
}

// Same configured desktop folder; no new storage or native calculation path.
export function createPoe2DesktopReader({root,importBuild,knightImport}){
 const folder=join(root,'PoB-Lab');
 async function checkedFolder(){
  await ordinaryDir(root);
  await ordinaryDir(folder);
  return realpath(folder);
 }
 return {
  async list(){
   await ordinaryDir(root);
   let dir;
   try{dir=await checkedFolder();}catch(e){if(e.code==='ENOENT')return [];throw e;}
   return listBuildNames(dir);
  },
  inspect(name,profileId,stageLevel){
   return this.withSource(name,code=>profileId===KNIGHT.id?knightImport(code,'code',stageLevel):importBuild(code,'code',stageLevel,profileId));
  },
  async withSource(name,operation,expected){
   const filename=safeBuildName(name);
   const read=async()=>readBoundedBuildFile(join(await checkedFolder(),filename));
   let original;
   try{original=await read();}catch(e){if(e.code==='ENOENT')fail('BUILD_NOT_FOUND');throw e;}
   // The existing native import performs the UTF-8, XML, game/profile and
   // input-size checks. No saved bytes go to a different game or to the caller.
   if(expected!==undefined&&hash(original)!==expected)fail('SOURCE_CHANGED_DURING_INSPECTION');
   const code=deflateSync(original).toString('base64url');
   let measured;
   try{
    measured=await operation(code);
   }finally{
    const current=await read();
    if(!current.equals(original))fail('SOURCE_CHANGED_DURING_INSPECTION');
   }
   return {...measured,build_name:filename,source_kind:'saved_build',source_file_sha256:hash(original),source_file_unchanged:true};
  }
 };
}
