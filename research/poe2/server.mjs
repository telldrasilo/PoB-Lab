// SPDX-License-Identifier: GPL-3.0-only
// Research-only local stdio MCP. No sockets, files, engine or upstream RPC.
import {TextDecoder} from 'node:util';
import {pathToFileURL} from 'node:url';

const VERSION='2025-03-26';
const MAX_LINE=16384, MAX_SESSION=1048576, MAX_MESSAGES=256;
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const only=(v,keys)=>object(v)&&Object.keys(v).every(k=>keys.includes(k));
const validId=v=>Number.isSafeInteger(v)||(typeof v==='string'&&v.length<=128);
const empty=v=>v===undefined||(object(v)&&Object.keys(v).length===0);
const tool={name:'pob2_status',description:'Report PoE 2 research server readiness. Does not calculate builds.',annotations:{readOnlyHint:true,destructiveHint:false},inputSchema:{type:'object',properties:{},additionalProperties:false}};
const status=()=>({game:'poe2',stage:'RESEARCH',engineReady:false,calculation:'UNAVAILABLE',reason:'ENGINE_NOT_QUALIFIED',supportedGamePatch:null});

export function createSession(){
 let phase='NEW';
 return msg=>{
  const id=object(msg)&&validId(msg.id)?msg.id:null;
  const error=(code,message)=>({jsonrpc:'2.0',id,error:{code,message}});
  const ok=result=>({jsonrpc:'2.0',id,result});
  if(!only(msg,['jsonrpc','id','method','params'])||msg.jsonrpc!=='2.0'||typeof msg.method!=='string'||(Object.hasOwn(msg,'id')&&!validId(msg.id)))return error(-32600,'Invalid Request');
  if(!Object.hasOwn(msg,'id')){
   if(msg.method==='notifications/initialized'&&phase==='INITIALIZING'&&empty(msg.params))phase='READY';
   return null;
  }
  if(msg.method==='initialize'){
   const p=msg.params;
   if(phase!=='NEW'||!only(p,['protocolVersion','capabilities','clientInfo'])||typeof p.protocolVersion!=='string'||!object(p.capabilities)||!object(p.clientInfo))return error(-32602,'Invalid params');
   phase='INITIALIZING';
   return ok({protocolVersion:VERSION,capabilities:{tools:{}},serverInfo:{name:'pob-lab-poe2-research',version:'0.0.1'}});
  }
  if(msg.method==='ping')return empty(msg.params)?ok({}):error(-32602,'Invalid params');
  if(phase!=='READY')return error(-32002,'Not initialized');
  if(msg.method==='tools/list')return empty(msg.params)?ok({tools:[tool]}):error(-32602,'Invalid params');
  if(msg.method==='tools/call'){
   if(!only(msg.params,['name','arguments'])||msg.params.name!==tool.name||!empty(msg.params.arguments))return error(-32602,'Invalid params');
   return ok({content:[{type:'text',text:JSON.stringify(status())}],isError:false});
  }
  return error(-32601,'Method not found');
 };
}

export async function serve(input,output){
 const dispatch=createSession(),decoder=new TextDecoder('utf-8',{fatal:true});
 let pending=Buffer.alloc(0),total=0,count=0;
 const send=async msg=>{if(msg!==null)await new Promise((resolve,reject)=>output.write(JSON.stringify(msg)+'\n',err=>err?reject(err):resolve()));};
 for await(const chunk of input){
  const bytes=Buffer.from(chunk);total+=bytes.length;
  if(total>MAX_SESSION)return;
  let offset=0;
  while(offset<bytes.length){
   const end=bytes.indexOf(10,offset),part=bytes.subarray(offset,end<0?bytes.length:end);
   if(pending.length+part.length>MAX_LINE)return;
   pending=Buffer.concat([pending,part]);
   if(end<0)break;
   offset=end+1;
   if(++count>MAX_MESSAGES)return;
   let msg;
   try{msg=JSON.parse(decoder.decode(pending));}catch{await send({jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}});pending=Buffer.alloc(0);continue;}
   pending=Buffer.alloc(0);
   await send(dispatch(msg));
  }
 }
 // Unterminated frames are not dispatched.
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{await serve(process.stdin,process.stdout);}catch{process.exitCode=1;}
}
