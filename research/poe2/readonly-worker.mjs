// SPDX-License-Identifier: GPL-3.0-only
// Internal one-request PoE2 calculation boundary. No socket, command dispatcher,
// runtime installation, request-selected files or CI capability. The caller is
// a trusted local supervisor, responsible for OS isolation and lifecycle.
import {decodeRpcBody} from '../../src/guards.mjs';
import {createPoe2ImportAdapter} from './import-adapter.mjs';
import {MAX_IMPORT_INPUT_BYTES} from './import-build.mjs';
export const MAX_WORKER_REQUEST=65536;
export const MAX_WORKER_REPLY=1024*1024;
const exact=(v,keys)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&
 Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const fail=()=>{throw Error('POB2_WORKER_PROTOCOL_INVALID');};
const errors=new Set(['INVALID_POB2_IMPORT','POB2_NATIVE_STRUCTURE_UNSUPPORTED',
 'POB2_ENGINE_BUSY','POB2_ENGINE_QUARANTINED','POB2_IMPORT_FAILED']);
function read(bytes,max){
 if(!Buffer.isBuffer(bytes)||bytes.length<1||bytes.length>max)fail();
 try{return decodeRpcBody(bytes);}catch{fail();}
}
function write(value,max){
 const bytes=Buffer.from(JSON.stringify(value),'utf8');
 if(bytes.length>max)fail();
 return bytes;
}
function validateRequest(r){
 if(!exact(r,['version','game','operation','input','format'])||
    r.version!==1||r.game!=='poe2'||r.operation!=='inspect'||
    typeof r.input!=='string'||!r.input.length||
    Buffer.byteLength(r.input,'utf8')>MAX_IMPORT_INPUT_BYTES||
    !['code','xml'].includes(r.format))fail();
 return r;
}
export function decodeWorkerRequest(bytes){return validateRequest(read(bytes,MAX_WORKER_REQUEST));}
export function encodeWorkerRequest(input,format){
 return write(validateRequest({version:1,game:'poe2',operation:'inspect',input,format}),MAX_WORKER_REQUEST);
}
// One prepared snapshot, one request. No replay or automatic retries, even
// on failure. The actual native input/source/runtime invariants are owned by
// the existing inspector and outer supervisor, not claimed by this protocol.
export function createReadonlyWorker({inspect}={}){
 const importBuild=createPoe2ImportAdapter({inspect});
 let used=false;
 return async bytes=>{
  if(used)fail();
  used=true;
  const r=decodeWorkerRequest(bytes);
  try{
   const result=await importBuild(r.input,r.format);
   return write({version:1,game:'poe2',status:'OK',result},MAX_WORKER_REPLY);
  }catch(e){
   return write({version:1,game:'poe2',status:'ERROR',
    error:errors.has(e?.message)?e.message:'POB2_IMPORT_FAILED'},MAX_WORKER_REPLY);
  }
 };
}
// Host-side adapter: exchange is injected by a trusted supervisor, not a
// request parameter. Independently revalidate the bounded result against the
// original supplied build. Unknown transport completion is conservative.
export function createReadonlyWorkerClient({exchange}={}){
 if(typeof exchange!=='function')fail();
 return createPoe2ImportAdapter({inspect:async(input,format)=>{
  const request=encodeWorkerRequest(input,format);
  let reply;
  try{reply=read(await exchange(request),MAX_WORKER_REPLY);}
  catch{throw Error('INSPECT_CLOSE_UNCONFIRMED');}
  if(reply?.version!==1||reply.game!=='poe2')throw Error('INSPECT_CLOSE_UNCONFIRMED');
  if(exact(reply,['version','game','status','error'])&&reply.status==='ERROR'&&errors.has(reply.error)){
   if(reply.error==='POB2_ENGINE_QUARANTINED')throw Error('INSPECT_CLOSE_UNCONFIRMED');
   throw Error(reply.error);
  }
  if(!exact(reply,['version','game','status','result'])||reply.status!=='OK')throw Error('INSPECT_CLOSE_UNCONFIRMED');
  return reply.result;
 }});
}
