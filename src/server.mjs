#!/usr/bin/env node
// Private loopback HTTP MCP endpoint for the owner's read-only Path of Building.
// Never accepts an arbitrary upstream MCP tool, filesystem path or mutations.
import http from 'node:http';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {Lab} from './lab.mjs';
import {querySchema,validateQuery} from './research.mjs';
import {authorized,safeBuildName} from './guards.mjs';

export const tools=[
  {name:'pob_status',description:'Read-only PoB Lab readiness and known limitations (no calculation).',
    annotations:{readOnlyHint:true,destructiveHint:false},
    inputSchema:{type:'object',properties:{},additionalProperties:false}},
  {name:'pob_list_builds',description:'List names of available saved Path of Building XML files in the owner-approved directory, not full paths.',
    annotations:{readOnlyHint:true,destructiveHint:false},
    inputSchema:{type:'object',properties:{},additionalProperties:false}},
  {name:'pob_inspect_build',description:'Read and calculate a saved PoB XML build with the pinned real headless PoB engine. Returns bounded skills, safe equipment attributes and partial whitelisted numeric affix signals (no raw mods), passive node IDs and mastery counts, combat scenario, expanded numerical stats and missing-field diagnostics; does not change or save the source.',
    annotations:{readOnlyHint:true,destructiveHint:false},
    inputSchema:{type:'object',properties:{build_name:{type:'string',minLength:5,maxLength:124},query:querySchema},
      required:['build_name'],additionalProperties:false}}
];
const experimentTool={name:'pob_simulate',description:'Compare a saved build with 1-8 bounded item, tree, flask, level or config changes in an isolated copy. Never save or export a build. Return engine stats, deltas, requirement checks and readback evidence.',annotations:{readOnlyHint:true,destructiveHint:false},inputSchema:{type:'object',properties:{build_name:{type:'string',minLength:5,maxLength:124},changes:{type:'array',minItems:1,maxItems:8,items:{oneOf:[{type:'object',properties:{type:{const:'equip_item'},slot:{type:'string'},item_text:{type:'string',maxLength:10240,description:'Max 10240 UTF-8 bytes; all changes together max 60000 bytes of JSON'}},required:['type','slot','item_text'],additionalProperties:false},{type:'object',properties:{type:{const:'set_level'},level:{type:'integer',minimum:1,maximum:100}},required:['type','level'],additionalProperties:false},{type:'object',properties:{type:{const:'set_flask_active'},index:{type:'integer',minimum:1,maximum:5},active:{type:'boolean'}},required:['type','index','active'],additionalProperties:false},{type:'object',properties:{type:{const:'set_config'},key:{type:'string'},value:{anyOf:[{type:'boolean'},{enum:['None','Boss','Pinnacle','Uber']},{type:'integer',minimum:0,maximum:100}]}},required:['type','key','value'],additionalProperties:false},{type:'object',properties:{type:{const:'set_gem_level'},groupIndex:{type:'integer',minimum:1,maximum:32},gemIndex:{type:'integer',minimum:1,maximum:12},level:{type:'integer',minimum:1,maximum:40}},required:['type','groupIndex','gemIndex','level'],additionalProperties:false},{type:'object',properties:{type:{const:'set_gem_quality'},groupIndex:{type:'integer',minimum:1,maximum:32},gemIndex:{type:'integer',minimum:1,maximum:12},quality:{type:'integer',minimum:0,maximum:23}},required:['type','groupIndex','gemIndex','quality'],additionalProperties:false},{type:'object',properties:{type:{const:'set_mastery_effect'},nodeId:{type:'integer',minimum:1,maximum:65535},effectId:{type:'integer',minimum:1,maximum:1000000}},required:['type','nodeId','effectId'],additionalProperties:false},{type:'object',properties:{type:{const:'select_spec'},index:{type:'integer',minimum:1,maximum:30}},required:['type','index'],additionalProperties:false},{type:'object',properties:{type:{const:'select_item_set'},id:{type:'integer',minimum:1,maximum:30}},required:['type','id'],additionalProperties:false},{type:'object',properties:{type:{const:'update_tree_delta'},addNodes:{type:'array',items:{type:'integer'},maxItems:40},removeNodes:{type:'array',items:{type:'integer'},maxItems:40}},required:['type','addNodes','removeNodes'],additionalProperties:false}]}}},required:['build_name','changes'],additionalProperties:false}};
const methodNames=new Set(['initialize','notifications/initialized','ping','tools/list','tools/call']);
const isObject=o=>o!==null&&typeof o==='object'&&!Array.isArray(o);
const noExtra=(obj,keys)=>isObject(obj)&&Object.keys(obj).every(k=>keys.includes(k));

export function createHandler({lab,token,allowedOrigin='',experimentsEnabled=false}) {
  const activeTools=experimentsEnabled?[...tools,experimentTool]:tools;
  return async(req,res)=>{
    const send=(status,body,headers={})=>{
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8',
        'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers});
      res.end(body===null?'':JSON.stringify(body));
    };
    try{
      if(req.method==='GET'&&req.url==='/health')
        return send(200,{status:'alive',engine:'not_probed',tool_mode:experimentsEnabled?'isolated_experiments':'read_only'});
      if(req.url!=='/mcp')return send(404,{error:'NOT_FOUND'});
      if(req.method!=='POST')return send(405,{error:'METHOD_NOT_ALLOWED'},{Allow:'POST'});
      if(!authorized(req.headers.authorization,token))return send(401,{error:'UNAUTHORIZED'});
      // HTTP Origin can be absent in server-to-server/tunnel traffic.
      // If present, it must equal the explicitly configured origin.
      if(req.headers.origin && req.headers.origin!==allowedOrigin)
        return send(403,{error:'ORIGIN_NOT_ALLOWED'});
      let bytes=0;
      const chunks=[];
      for await(const chunk of req){
        bytes+=chunk.length;
        if(bytes>65536)return send(413,{error:'BODY_TOO_LARGE'});
        chunks.push(chunk);
      }
      let msg;
      try{msg=JSON.parse(Buffer.concat(chunks).toString('utf8'));}
      catch{return send(400,{error:'INVALID_JSON'});}
      if(!isObject(msg)||msg.jsonrpc!=='2.0'||typeof msg.method!=='string'||
         !methodNames.has(msg.method))
        return send(400,{error:'INVALID_JSON_RPC'});
      if(msg.method==='notifications/initialized'&&msg.id===undefined)
        return send(202,null);
      if(msg.id===undefined||!(typeof msg.id==='string'||typeof msg.id==='number'))
        return send(400,{error:'INVALID_REQUEST_ID'});
      const rpcHeaders={'MCP-Protocol-Version':'2025-03-26'};
      const ok=result=>send(200,{jsonrpc:'2.0',id:msg.id,result},rpcHeaders);
      const err=(code,message)=>send(200,
        {jsonrpc:'2.0',id:msg.id,error:{code,message}},rpcHeaders);
      if(msg.method==='initialize')
        return ok({protocolVersion:'2025-03-26',capabilities:{tools:{}},
          serverInfo:{name:'pob-lab-readonly',version:'0.2.0'}});
      if(msg.method==='ping')return ok({});
      if(msg.method==='tools/list')return ok({tools:activeTools});
      if(msg.method!=='tools/call')return err(-32601,'METHOD_NOT_FOUND');
      // MCP clients may attach protocol-level _meta (e.g. progressToken)
      // to tools/call params. It is NOT a tool argument and is ignored.
      // Keep the tool input strict, including no arbitrary tool names/paths.
      if(!noExtra(msg.params,['name','arguments','_meta'])||
        typeof msg.params.name!=='string'||
        !isObject(msg.params.arguments??{})||
        (msg.params._meta!==undefined&&
          msg.params._meta!==null&&!isObject(msg.params._meta)))
        return err(-32602,'INVALID_TOOL_PARAMETERS_ENVELOPE');
      const {name}=msg.params, args=msg.params.arguments??{};
      if(!activeTools.some(t=>t.name===name))return err(-32602,'UNKNOWN_TOOL');
      if(name==='pob_status'||name==='pob_list_builds'){
        if(!noExtra(args,[]))return err(-32602,'INVALID_TOOL_PARAMETERS_ARGUMENTS');
      }else{
        if(!noExtra(args,name==='pob_simulate'?['build_name','changes']:['build_name','query'])||typeof args.build_name!=='string'||(name==='pob_simulate'&&!Array.isArray(args.changes)))
          return err(-32602,'INVALID_TOOL_PARAMETERS_ARGUMENTS');
        try{safeBuildName(args.build_name);}
        catch{return err(-32602,'INVALID_BUILD_NAME');}
      }
      try{
        let result;
        if(name==='pob_status')result=lab.status();
        else if(name==='pob_list_builds')result={builds:await lab.list()};
        else if(name==='pob_simulate')result=await lab.simulateCandidate(args.build_name,args.changes);
        else {validateQuery(args.query);result=await lab.inspect(args.build_name,args.query);}
        // MCP text content does not include internal paths/secrets/raw item mod
        // text from PoB; inspectPinnedXml already restricts returned fields.
        return ok({content:[{type:'text',text:JSON.stringify(result)}]});
      }catch(error){
        const raw=String(error?.message||'');
        const safe=/^[A-Z_]+$/.test(raw)?raw:'OPERATION_FAILED';
        return ok({isError:true,content:[{type:'text',text:safe}]});
      }
    }catch{
      if(!res.headersSent)return send(500,{error:'SERVER_ERROR'});
      res.end();
    }
  };
}
export function configFromEnv(env=process.env){
  if(env.POBLAB_READONLY_MODE!=='true')throw new Error('POBLAB_READONLY_MODE=true required');
  if(typeof env.POBLAB_API_TOKEN!=='string'||env.POBLAB_API_TOKEN.length<24)
    throw new Error('POBLAB_API_TOKEN must be 24+ characters');
  for(const key of ['POBLAB_BUILDS_DIR','POBLAB_UPSTREAM_ROOT','POB_PATH','POB_CMD','POBLAB_COMPAT_LOADER']){
    if(!env[key])throw new Error('MISSING_CONFIG_'+key);
  }
  if(env.POB_LUA_ENABLED!=='true')throw new Error('POB_LUA_ENABLED=true required for read-only calculations');
  return {
    buildsDir:env.POBLAB_BUILDS_DIR,
    upstreamRoot:env.POBLAB_UPSTREAM_ROOT,
    pobPath:env.POB_PATH,pobCmd:env.POB_CMD,
    compatLoader:env.POBLAB_COMPAT_LOADER,
    luaEnabled:true,approvedEngine:'',readOnlyBridge:true,experimentsEnabled:env.POBLAB_ENABLE_EXPERIMENTS==='true'
  };
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1])){
  const config=configFromEnv();
  const port=Number(process.env.POBLAB_PORT||8765);
  if(!Number.isInteger(port)||port<1024||port>65535)throw new Error('INVALID_LOCAL_PORT');
  const lab=new Lab(config);
  const server=http.createServer(createHandler({
    lab,token:process.env.POBLAB_API_TOKEN,allowedOrigin:process.env.POBLAB_ALLOWED_ORIGIN||'',experimentsEnabled:config.experimentsEnabled
  }));
  server.listen(port,'127.0.0.1',()=>{
    console.log('PoB Lab secure MCP on 127.0.0.1:'+port+'; isolated experiments '+(config.experimentsEnabled?'enabled':'disabled'));
  });
}
