#!/usr/bin/env node
import http from 'node:http';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {Lab} from './lab.mjs';
import {authorized,safeBuildName} from './guards.mjs';

const inputSchemas={
  pob_status:{type:'object',properties:{},additionalProperties:false},
  pob_list_builds:{type:'object',properties:{},additionalProperties:false},
  pob_inspect_build:{type:'object',properties:{build_name:{type:'string'}},required:['build_name'],additionalProperties:false},
  pob_simulate:{type:'object',properties:{build_name:{type:'string'},changes:{type:'array',minItems:1,maxItems:8,items:{type:'object'}}},required:['build_name','changes'],additionalProperties:false}
};
const descriptions={pob_status:'Check server configuration and readiness (not engine parity)',pob_list_builds:'List allowed local XML builds, no arbitrary paths',pob_inspect_build:'Analyze a read-only copy of a named PoB XML, optionally with Lua',pob_simulate:'Evaluate a bounded set of safe changes on a temporary copy; requires approved engine'};
const tools=Object.keys(inputSchemas).map(name=>({name,description:descriptions[name],inputSchema:inputSchemas[name]}));
export function createHandler({lab,token,allowedOrigin=''}) {
  return async(req,res)=>{
    const send=(status,body,headers={})=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...headers});res.end(JSON.stringify(body));};
    if(req.method==='GET' && req.url==='/health')return send(200,{status:'ok',bridge:'not_checked'});
    if(req.url!=='/mcp' || req.method!=='POST')return send(404,{error:'NOT_FOUND'});
    if(!authorized(req.headers.authorization,token))return send(401,{error:'UNAUTHORIZED'});
    if(req.headers.origin && req.headers.origin!==allowedOrigin)return send(403,{error:'ORIGIN_NOT_ALLOWED'});
    let body='';for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>65536)return send(413,{error:'BODY_TOO_LARGE'});}
    let msg;try{msg=JSON.parse(body);}catch{return send(400,{error:'INVALID_JSON'});}
    if(msg?.jsonrpc!=='2.0'||typeof msg.method!=='string')return send(400,{error:'INVALID_JSON_RPC'});
    if(msg.method==='notifications/initialized')return send(202,{});
    const ok=result=>send(200,{jsonrpc:'2.0',id:msg.id,result},{'MCP-Protocol-Version':'2025-03-26'});
    const err=(code,message)=>send(200,{jsonrpc:'2.0',id:msg.id,error:{code,message}},{'MCP-Protocol-Version':'2025-03-26'});
    if(msg.id===undefined)return send(202,{});
    if(msg.method==='initialize')return ok({protocolVersion:'2025-03-26',capabilities:{tools:{}},serverInfo:{name:'pob-lab',version:'0.1.0'}});
    if(msg.method==='ping')return ok({});
    if(msg.method==='tools/list')return ok({tools});
    if(msg.method!=='tools/call')return err(-32601,'METHOD_NOT_FOUND');
    const name=msg.params?.name,args=msg.params?.arguments||{};
    if(!Object.hasOwn(inputSchemas,name))return err(-32602,'UNKNOWN_TOOL');
    try {
      let result;
      if(name==='pob_status')result=lab.status();
      if(name==='pob_list_builds')result={builds:await lab.list()};
      if(name==='pob_inspect_build')result=await lab.inspect(safeBuildName(args.build_name));
      if(name==='pob_simulate')result=await lab.simulate(safeBuildName(args.build_name),args.changes);
      return ok({content:[{type:'text',text:JSON.stringify(result)}]});
    } catch(e) {
      const message=String(e.message||'INTERNAL_ERROR');
      const safe=/^[A-Z_]+(?::[a-z_]+)?$/.test(message)?message:'OPERATION_FAILED';
      return ok({isError:true,content:[{type:'text',text:safe}]});
    }
  };
}
export function configFromEnv(env=process.env) {
  if(!env.POBLAB_API_TOKEN || env.POBLAB_API_TOKEN.length<24)throw new Error('POBLAB_API_TOKEN must be at least 24 characters');
  if(!env.POBLAB_BUILDS_DIR)throw new Error('POBLAB_BUILDS_DIR required');
  return {buildsDir:env.POBLAB_BUILDS_DIR,upstreamEntry:env.POBLAB_UPSTREAM_ENTRY||'',luaEnabled:env.POB_LUA_ENABLED==='true',pobPath:env.POB_PATH||'',pobCmd:env.POB_CMD||'',approvedEngine:env.POBLAB_APPROVED_ENGINE||''};
}
if(process.argv[1] && fileURLToPath(import.meta.url)===resolve(process.argv[1])){
  const config=configFromEnv();const lab=new Lab(config);
  const server=http.createServer(createHandler({lab,token:process.env.POBLAB_API_TOKEN,allowedOrigin:process.env.POBLAB_ALLOWED_ORIGIN||''}));
  const port=Number(process.env.POBLAB_PORT||8765);
  server.listen(port,'127.0.0.1',()=>console.log('PoB Lab listening on 127.0.0.1:'+port+'; engine '+(config.approvedEngine||'UNVERIFIED')));
}
