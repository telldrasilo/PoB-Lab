#!/usr/bin/env node
// Private loopback HTTP MCP endpoint for the owner's read-only Path of Building.
// Never accepts an arbitrary upstream MCP tool or filesystem path. Draft publication is a separate, locally bound candidate.
import http from 'node:http';
import {fileURLToPath} from 'node:url';
import {resolve,join,isAbsolute} from 'node:path';
import {lstatSync} from 'node:fs';
import {Lab} from './lab.mjs';
import {MAX_IMPORT_INPUT_BYTES,decodeBuildImport} from './import-build.mjs';
import {createDraftPublisher,draftPublishTool,validDraftPublish,normalizeDraftPublishRoots,createPoe2DesktopReader} from './build-publish.mjs';
import {decodePob2ImportForIdentity} from '../research/poe2/import-build.mjs';
import {deflateSync} from 'node:zlib';
import {importPreviewOnRefusal,readPublicImport,selectPublicImport} from '../research/poe2/public-import-preview.mjs';
import {querySchema,validateQuery} from './research.mjs';
import {authorized,safeBuildName,decodeRpcBody,validRpcId} from './guards.mjs';
import {validRevision,validJobId} from './local-ci.mjs';
import {CI_RECIPES,createCiService} from './local-ci-queue.mjs';
import {PUBLIC_CAMPAIGN_RECIPE} from './public-ci-receipt.mjs';
import {PUBLIC_ENDGAME_RECIPE} from './public-endgame-ci-receipt.mjs';
import {createSshExecutor} from './local-ci-ssh.mjs';
import {withCiDiagnostics,withVmCiDiagnostics} from './local-ci-diagnostics.mjs';
import {bindLifecycleAdmission,bindProductAdmission} from './local-ci-admission.mjs';
import {createRequestDrain} from './request-drain.mjs';
import {createManagedStatus} from './managed-status.mjs';
import {primaryTools,validPrimaryCall} from '../research/poe2/primary-lab.mjs';
import {PROFILE} from '../research/poe2/build-lab-plan.mjs';
import {PRIMARY,KNIGHT,knightStages} from '../research/poe2/knight-profile.mjs';
import {lookupKnight} from '../research/poe2/knight-lookup.mjs';
import {readDraftPublishStartupConfiguration,createPrimaryStartup,createPoe2BuildLabStartup,createPoe2ExperimentStartup,createPoe2MigrationStartup,createPoe2ReadonlyStartup} from './poe2-readonly-startup.mjs';
import {buildLabTools, LOOKUP, DESIGN, validBuildLabArguments} from '../research/poe2/build-lab-service.mjs';
import {EXPERIMENT,experimentTool as poe2ExperimentTool,migrationDesignSchema,migrationExperimentTool,
  validExperimentArguments,validMigrationDesignArguments,validMigrationExperimentArguments} from '../research/poe2/build-experiment-contract.mjs';
import {MIGRATION_1_0_PROFILE,decodeMigrationDeclarations,publicMigrationFailure} from '../research/poe2/migration-1_0-profile.mjs';
import {lookupTechniques,validTechniqueLookup} from '../research/poe2/build-techniques.mjs';

const ciTools=[
  {name:'get_ci_status',description:'Read PoB CI status. When VM CI is enrolled, includes only PoB workflow attempts and source synchronization; otherwise shows legacy fixed CI. Does not fetch sources or start a VM.',annotations:{readOnlyHint:true,destructiveHint:false},inputSchema:{type:'object',properties:{},additionalProperties:false}},
  {name:'get_ci_result',description:'Read an exact PoB CI job or enrolled VM workflow run UUID. Historical legacy metadata stays available. Never starts a VM or changes job history.',annotations:{readOnlyHint:true,destructiveHint:false},inputSchema:{type:'object',properties:{job_id:{type:'string',pattern:'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'}},required:['job_id'],additionalProperties:false}},
  {name:'submit_ci_job',description:'Legacy fixed recipe submission or confirmed-failure retry. Refused when VM CI is enrolled: published research revisions are watched automatically; manual reruns use the existing VM CI menu. Never deploys or reads owner builds.',annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true},inputSchema:{type:'object',properties:{recipe:{type:'string',enum:CI_RECIPES},revision:{type:'string',pattern:'^[a-f0-9]{40}$'},retry_job_id:{type:'string',pattern:'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'}},required:['recipe','revision'],additionalProperties:false}}
];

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
const experimentTool={name:'pob_simulate',description:'Compare a saved build with 1-8 bounded item, tree, flask, level or config changes in an isolated copy. Complete replace_tree, equip_item and one replace_gem_group can share a request; replace_gem_group must be last. Never save or export a build. Return engine stats, deltas, requirement checks and readback evidence.',annotations:{readOnlyHint:true,destructiveHint:false},inputSchema:{type:'object',properties:{build_name:{type:'string',minLength:5,maxLength:124},changes:{type:'array',minItems:1,maxItems:8,items:{oneOf:[{type:'object',properties:{type:{const:'equip_item'},slot:{type:'string'},item_text:{type:'string',maxLength:10240,description:'Max 10240 UTF-8 bytes; all changes together max 60000 bytes of JSON'}},required:['type','slot','item_text'],additionalProperties:false},{type:'object',properties:{type:{const:'unequip_item'},slot:{enum:['Weapon 1','Weapon 2','Helmet','Body Armour','Gloves','Boots','Amulet','Ring 1','Ring 2','Belt']}},required:['type','slot'],additionalProperties:false},{type:'object',properties:{type:{const:'equip_cluster'},socketNodeId:{type:'integer',minimum:1,maximum:65535},item_text:{type:'string',maxLength:10240}},required:['type','socketNodeId','item_text'],additionalProperties:false},{type:'object',properties:{type:{const:'equip_nested_cluster'},parentSocketNodeId:{type:'integer',minimum:1,maximum:131071},socketNodeId:{type:'integer',minimum:1,maximum:131071},graph_sha256:{type:'string',pattern:'^[a-f0-9]{64}$'},item_text:{type:'string',maxLength:10240}},required:['type','parentSocketNodeId','socketNodeId','graph_sha256','item_text'],additionalProperties:false},{type:'object',properties:{type:{const:'replace_cluster'},socketNodeId:{type:'integer',minimum:1,maximum:131071},graph_sha256:{type:'string',pattern:'^[a-f0-9]{64}$'},refundNodeIds:{type:'array',maxItems:12,uniqueItems:true,items:{type:'integer',minimum:1,maximum:131071}},item_text:{type:'string',maxLength:10240}},required:['type','socketNodeId','graph_sha256','refundNodeIds','item_text'],additionalProperties:false},{type:'object',properties:{type:{const:'remove_cluster'},socketNodeId:{type:'integer',minimum:1,maximum:131071},graph_sha256:{type:'string',pattern:'^[a-f0-9]{64}$'}},required:['type','socketNodeId','graph_sha256'],additionalProperties:false},{type:'object',properties:{type:{const:'allocate_cluster'},socketNodeId:{type:'integer',minimum:1,maximum:131071},graph_sha256:{type:'string',pattern:'^[a-f0-9]{64}$'},nodeIds:{type:'array',minItems:1,maxItems:12,uniqueItems:true,items:{type:'integer',minimum:1,maximum:131071}}},required:['type','socketNodeId','graph_sha256','nodeIds'],additionalProperties:false},{type:'object',properties:{type:{const:'refund_cluster'},socketNodeId:{type:'integer',minimum:1,maximum:131071},graph_sha256:{type:'string',pattern:'^[a-f0-9]{64}$'},nodeIds:{type:'array',minItems:1,maxItems:12,uniqueItems:true,items:{type:'integer',minimum:1,maximum:131071}}},required:['type','socketNodeId','graph_sha256','nodeIds'],additionalProperties:false},{type:'object',properties:{type:{const:'set_level'},level:{type:'integer',minimum:1,maximum:100}},required:['type','level'],additionalProperties:false},{type:'object',properties:{type:{const:'set_flask_active'},index:{type:'integer',minimum:1,maximum:5},active:{type:'boolean'}},required:['type','index','active'],additionalProperties:false},{type:'object',properties:{type:{const:'set_config'},key:{type:'string'},value:{anyOf:[{type:'boolean'},{enum:['None','Boss','Pinnacle','Uber']},{type:'integer',minimum:0,maximum:100}]}},required:['type','key','value'],additionalProperties:false},{type:'object',properties:{type:{const:'select_main_skill'},groupIndex:{type:'integer',minimum:1,maximum:32},skillIndex:{type:'integer',minimum:1,maximum:12},expectedName:{type:'string',minLength:1,maxLength:100},skillPart:{type:'integer',minimum:0,maximum:32}},required:['type','groupIndex','skillIndex','expectedName','skillPart'],additionalProperties:false},{type:'object',properties:{type:{const:'replace_gem_group'},groupIndex:{type:'integer',minimum:1,maximum:32},gems:{type:'array',minItems:1,maxItems:6,items:{type:'object',properties:{name:{type:'string',minLength:1,maxLength:100},level:{type:'integer',minimum:1,maximum:40},quality:{type:'integer',minimum:0,maximum:23},enabled:{type:'boolean'}},required:['name','level','quality','enabled'],additionalProperties:false}}},required:['type','groupIndex','gems'],additionalProperties:false},{type:'object',properties:{type:{const:'edit_aux_gem_group'},mode:{const:'create'},slot:{enum:['Weapon 1','Weapon 2','Helmet','Body Armour','Gloves','Boots']},groupIndex:{type:'integer',minimum:1,maximum:32},gems:{type:'array',minItems:1,maxItems:6,items:{type:'object',properties:{name:{type:'string',minLength:1,maxLength:100},level:{type:'integer',minimum:1,maximum:40},quality:{type:'integer',minimum:0,maximum:23},enabled:{type:'boolean'}},required:['name','level','quality','enabled'],additionalProperties:false}}},required:['type','mode','groupIndex','slot','gems'],additionalProperties:false},{type:'object',properties:{type:{const:'edit_aux_gem_group'},mode:{const:'replace'},groupIndex:{type:'integer',minimum:1,maximum:32},gems:{type:'array',minItems:1,maxItems:6,items:{type:'object',properties:{name:{type:'string',minLength:1,maxLength:100},level:{type:'integer',minimum:1,maximum:40},quality:{type:'integer',minimum:0,maximum:23},enabled:{type:'boolean'}},required:['name','level','quality','enabled'],additionalProperties:false}}},required:['type','mode','groupIndex','gems'],additionalProperties:false},{type:'object',properties:{type:{const:'edit_aux_gem_group'},mode:{const:'remove'},groupIndex:{type:'integer',minimum:1,maximum:32}},required:['type','mode','groupIndex'],additionalProperties:false},{type:'object',properties:{type:{const:'set_gem_level'},groupIndex:{type:'integer',minimum:1,maximum:32},gemIndex:{type:'integer',minimum:1,maximum:12},level:{type:'integer',minimum:1,maximum:40}},required:['type','groupIndex','gemIndex','level'],additionalProperties:false},{type:'object',properties:{type:{const:'set_gem_quality'},groupIndex:{type:'integer',minimum:1,maximum:32},gemIndex:{type:'integer',minimum:1,maximum:12},quality:{type:'integer',minimum:0,maximum:23}},required:['type','groupIndex','gemIndex','quality'],additionalProperties:false},{type:'object',properties:{type:{const:'set_mastery_effect'},nodeId:{type:'integer',minimum:1,maximum:65535},effectId:{type:'integer',minimum:1,maximum:1000000}},required:['type','nodeId','effectId'],additionalProperties:false},{type:'object',properties:{type:{const:'select_spec'},index:{type:'integer',minimum:1,maximum:30}},required:['type','index'],additionalProperties:false},{type:'object',properties:{type:{const:'select_item_set'},id:{type:'integer',minimum:1,maximum:30}},required:['type','id'],additionalProperties:false},{type:'object',properties:{type:{const:'replace_tree'},treeVersion:{const:'3_30'},nodes:{type:'array',minItems:1,maxItems:160,uniqueItems:true,items:{type:'integer',minimum:1,maximum:65535}},masteries:{type:'array',maxItems:30,items:{type:'object',properties:{nodeId:{type:'integer',minimum:1,maximum:65535},effectId:{type:'integer',minimum:1,maximum:65535}},required:['nodeId','effectId'],additionalProperties:false}}},required:['type','treeVersion','nodes','masteries'],additionalProperties:false},{type:'object',properties:{type:{const:'update_tree_delta'},addNodes:{type:'array',items:{type:'integer'},maxItems:40},removeNodes:{type:'array',items:{type:'integer'},maxItems:40}},required:['type','addNodes','removeNodes'],additionalProperties:false}]}}},required:['build_name','changes'],additionalProperties:false}};
const methodNames=new Set(['initialize','notifications/initialized','ping','tools/list','tools/call']);
const isObject=o=>o!==null&&typeof o==='object'&&!Array.isArray(o);
const noExtra=(obj,keys)=>isObject(obj)&&Object.keys(obj).every(k=>keys.includes(k));

export const MAX_RPC_BYTES=65536;
export const MAX_ACTIVE_RPC=8;
export const RPC_BODY_DEADLINE_MS=15000;

export function createHandler({lab,token,allowedOrigin='',experimentsEnabled=false,
  importsEnabled=false,localCi=null,localCiDiagnostics=null,lifecycleAdmission=null,maxActiveRpc=MAX_ACTIVE_RPC,
  bodyDeadlineMs=RPC_BODY_DEADLINE_MS,poe2Primary,primaryExperiments=experimentsEnabled,poe2Archive=null,poe2Import=null,poe2BuildLab=null,poe2Experiment=null,poe2Migration=null,poe2Knight=null,managedStatus=null,draftPublishRoots=null}) {
  // Trusted local composition only. No RPC can select or modify the approved roots.
  const publishDraft=(!importsEnabled||draftPublishRoots===null)?null:createDraftPublisher({roots:draftPublishRoots,decode:a=>
    (a.game==='poe1'?decodeBuildImport(a.input,a.format):decodePob2ImportForIdentity(a.input,a.format,KNIGHT)).xml});
  if(poe2Import!==null&&typeof poe2Import!=='function')throw Error('INVALID_POE2_ADAPTER');
  if(poe2BuildLab!==null&&typeof poe2BuildLab?.call!=='function')throw Error('INVALID_POE2_BUILD_LAB');
  // Trusted composition for an isolated candidate. Installed startup does
  // not supply a binding or activate the candidate tool schema.
  if(poe2Experiment!==null&&typeof poe2Experiment!=='function')throw Error('INVALID_POE2_EXPERIMENT');
  if(poe2Migration!==null&&(typeof poe2Migration!=='function'||!poe2BuildLab||!poe2Experiment||
    !experimentsEnabled||!importsEnabled||!poe2Import))throw Error('INVALID_POE2_MIGRATION_BINDING');
  if(poe2Knight!==null&&(!poe2Migration&&!poe2Primary||typeof poe2Knight!=='function'))throw Error('INVALID_KNIGHT_BINDING');
  // Undefined is reserved for the archived standalone qualification harness.
  // Installed startup always supplies a lab or explicit null, never an automatic archive.
  const current=importsEnabled&&poe2Primary;
  const currentExperiments=experimentsEnabled&&primaryExperiments;
  const product=poe2Primary!==undefined;
  const dualImport=importsEnabled&&Boolean(poe2Import||current||poe2Archive);
  const availableIds=[...(current?[PRIMARY.id]:[]),...(poe2Knight?[KNIGHT.id]:[]),
    ...(product&&poe2Migration?[MIGRATION_1_0_PROFILE.id]:[]),...(poe2Archive?[PROFILE.id]:[])];
  const profileFields=availableIds.length?{profileId:{enum:availableIds},...(current?{stageLevel:{type:'integer',minimum:1,maximum:100}}:poe2Knight?{stageLevel:{enum:[...knightStages]}}:{})}:{};
  const selectionRules=availableIds.length?[
    {if:{required:['profileId']},then:{required:['game'],properties:{game:{const:'poe2'}}}},
    {if:{required:['stageLevel']},then:{required:current?['game']:['game','profileId'],properties:{game:{const:'poe2'},profileId:{enum:current?[PRIMARY.id,KNIGHT.id]:[KNIGHT.id]}}}}
  ]:[];
  function invalidSelection(args){
    if('profileId' in args&&(args.game!=='poe2'||!availableIds.includes(args.profileId)))return true;
    if('stageLevel' in args)return args.game!=='poe2'||(args.profileId===KNIGHT.id?!knightStages.includes(args.stageLevel):
      !current||(args.profileId!==undefined&&args.profileId!==PRIMARY.id)||!Number.isInteger(args.stageLevel)||args.stageLevel<1||args.stageLevel>100);
    return false;
  }
  const publicImport=Boolean(current);
  async function readSuppliedPoE2(args){
    const {input,format,stageLevel,profileId,mode,selection}=args;
    if(!publicImport||stageLevel!==undefined||(profileId!==undefined&&profileId!==PRIMARY.id))
      return readPoE2(input,format,stageLevel,profileId);
    if(mode==='structure')return {...readPublicImport(input,format).preview,status:'IMPORTED_NOT_CALCULATED',
      calculation:{status:'NOT_REQUESTED',metrics:null},nativeReimport:'NOT_RUN',sourceSaved:false};
    const copy=selection&&selectPublicImport(input,format,selection);
    const source=copy?deflateSync(copy.candidate).toString('base64url'):input;
    const kind=copy?'code':format;
    try{
      const result=await readPoE2(source,kind);
      return copy?{...result,explicitSelection:{...selection,originalSha256:copy.originalSha256}}:result;
    }catch(error){
      const preview=importPreviewOnRefusal(input,format,error?.message);
      if(!preview)throw error;
      return copy?{...preview,explicitSelection:{...selection,originalSha256:copy.originalSha256}}:preview;
    }
  }
  function readPoE2(input,format,level,id){
    if(id===KNIGHT.id)return poe2Knight(input,format,level);
    if(id===PROFILE.id)return poe2Archive(input,format);
    if(!product)return poe2Import(input,format);
    if(id===MIGRATION_1_0_PROFILE.id){
      decodeMigrationDeclarations(input,format);
      return poe2Import(input,format);
    }
    if(!current)throw Error('POB2_PRIMARY_UNAVAILABLE');
    return current.inspect(input,format,level);
  }
  const poe2Desktop=dualImport&&draftPublishRoots?.poe2?createPoe2DesktopReader({
    root:normalizeDraftPublishRoots(draftPublishRoots).get('poe2'),importBuild:readPoE2,knightImport:poe2Knight}):null;
  const desktopTools=poe2Desktop?tools.map(t=>{
    if(!['pob_list_builds','pob_inspect_build'].includes(t.name))return t;
    const inspect=t.name==='pob_inspect_build';
    const properties={...t.inputSchema.properties,game:{enum:['poe1','poe2'],description:'Omitted selects PoE1. PoE2 reads the configured PoB-Lab folder.'},
      ...(inspect?profileFields:{})};
    const inputSchema={...t.inputSchema,properties,...(inspect?{allOf:[
      {if:{required:['game'],properties:{game:{const:'poe2'}}},then:{not:{required:['query']}}},
      ...selectionRules]}:{})};
    return {...t,description:t.description+' Explicit game poe2 uses the configured desktop PoB-Lab folder and existing import engine.',inputSchema};
  }):tools;
  if(!Number.isSafeInteger(maxActiveRpc)||maxActiveRpc<1||maxActiveRpc>MAX_ACTIVE_RPC||
     !Number.isSafeInteger(bodyDeadlineMs)||bodyDeadlineMs<1||bodyDeadlineMs>RPC_BODY_DEADLINE_MS)
    throw Error('INVALID_RPC_LIMITS');
  const importTool={name:'pob_import_build',description:'Calculate caller-supplied PoB XML or native compressed share code offline in a disposable isolated engine. No URL fetch, file save or raw payload echo. Use format code for long XML compressed locally. Repeat the same payload to compare experiments.',
    annotations:{readOnlyHint:true,destructiveHint:false},inputSchema:{type:'object',properties:{
      input:{type:'string',minLength:1,maxLength:MAX_IMPORT_INPUT_BYTES},format:{enum:['xml','code']},query:querySchema,
      ...(dualImport||publicImport?{game:{enum:['poe1','poe2'],description:'Omitted selects PoE1; PoE2 read-only.'}}:{}),
      ...(publicImport?{mode:{const:'structure',description:'Read source structure only; never run PoB.'},
        selection:{type:'object',properties:{group:{type:'integer',minimum:1,maximum:128},weaponSet:{type:'integer',minimum:1,maximum:3}},
         required:['group','weaponSet'],additionalProperties:false}}:{}),
      ...(experimentsEnabled?{changes:experimentTool.inputSchema.properties.changes}:{})
    },required:['input','format'],additionalProperties:false,...(experimentsEnabled?{not:{required:['query','changes']}}:{}),...(dualImport?{allOf:[{if:{required:['game'],properties:{game:{const:'poe2'}}},then:{not:{anyOf:[{required:['query']},{required:['changes']}]}}}]}:{})}};
  if(dualImport&&availableIds.length){
    importTool.description+=' Use game poe2 for the current engine. Optional stageLevel selects a linked Level N.';
    Object.assign(importTool.inputSchema.properties,profileFields);
    importTool.inputSchema.allOf.push(...selectionRules);
  }
  if(publicImport){
    importTool.description+=' PoE2 can return a structure-only receipt without metrics. Use mode structure to skip calculation; select group and weaponSet explicitly for a disposable calculation.';
    importTool.inputSchema.allOf??=[];
    importTool.inputSchema.allOf.push({if:{anyOf:[{required:['mode']},{required:['selection']}]},then:{
      required:['game'],properties:{game:{const:'poe2'},profileId:{const:PRIMARY.id}},
      not:{anyOf:[{required:['stageLevel']},{required:['query']},{required:['changes']},{required:['mode','selection']}]}
    }});
  }
  const candidateLookup=tool=>{
    if(poe2Migration&&tool.name===DESIGN)return {...tool,
      description:'Compare fixed campaign Witch (0.24.0) or Lightning Arrow Ranger (0.25.0) variants. An empty availability list previews the required components.',
      inputSchema:{type:'object',oneOf:[tool.inputSchema,migrationDesignSchema]}};
    if(!poe2Experiment||tool.name!==LOOKUP)return tool;
    const legacy=tool.inputSchema;
    const inputSchema={...legacy,properties:{...legacy.properties,kind:{const:'techniques'},
      ...(poe2Knight?{profileId:{enum:[...legacy.properties.profileId.enum,KNIGHT.id]}}:{})},
      allOf:[{if:{required:['kind']},then:{not:{required:['relation']},
        properties:{profileId:poe2ExperimentTool.inputSchema.properties.profileId}}}]};
    return {...tool,description:tool.description+' Use kind=techniques to search the pinned research corpus.',inputSchema};
  };
  const archives=[...(poe2BuildLab?buildLabTools.map(candidateLookup):[]),...(poe2Experiment?[poe2Migration?migrationExperimentTool:poe2ExperimentTool]:[])];
  const activeTools=[...desktopTools,...(experimentsEnabled?[experimentTool]:[]),...(importsEnabled?[importTool]:[]),...(localCi?ciTools:[]),
    ...(current?primaryTools({experiments:currentExperiments,desktop:poe2Desktop,archives}):archives),...(publishDraft?[draftPublishTool]:[])];
  const drain=createRequestDrain({admissionOpen:lifecycleAdmission??(()=>true),maxActive:maxActiveRpc});
  return async(req,res)=>{
    let release=null;
    const send=(status,body,headers={})=>{
      if(res.destroyed||res.writableEnded)return;
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8',
        'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers});
      res.end(body===null?'':JSON.stringify(body));
    };
    try{
      if(req.method==='GET'&&req.url==='/health')
        return send(200,{status:'alive',engine:'not_probed',tool_mode:experimentsEnabled?'isolated_experiments':'read_only',
          ...(lifecycleAdmission&&authorized(req.headers.authorization,token)?{maintenance:drain.status()}:{})});
      if(req.url!=='/mcp')return send(404,{error:'NOT_FOUND'});
      if(req.method!=='POST')return send(405,{error:'METHOD_NOT_ALLOWED'},{Allow:'POST'});
      if(!authorized(req.headers.authorization,token))return send(401,{error:'UNAUTHORIZED'});
      // HTTP Origin can be absent in server-to-server/tunnel traffic.
      // If present, it must equal the explicitly configured origin.
      if(req.headers.origin && req.headers.origin!==allowedOrigin)
        return send(403,{error:'ORIGIN_NOT_ALLOWED'});
      // Bound the number of accepted bodies and in-flight operations together.
      // A disconnected client does not release admission until its work ends.
      const entry=drain.enter();
      if(entry.error)return send(503,{error:entry.error},{Connection:'close'});
      release=entry.release;
      if(Number(req.headers['content-length'])>MAX_RPC_BYTES)
        return send(413,{error:'BODY_TOO_LARGE'},{Connection:'close'});
      let bytes=0;
      const chunks=[];
      // Absolute body deadline, not a resettable inactivity timeout. Close a
      // stalled connection rather than leaving a request/engine slot occupied.
      const bodyTimer=setTimeout(()=>req.destroy(),bodyDeadlineMs);
      try{
        for await(const chunk of req.iterator({destroyOnReturn:false})){
          bytes+=chunk.length;
          if(bytes>MAX_RPC_BYTES)return send(413,{error:'BODY_TOO_LARGE'},{Connection:'close'});
          chunks.push(chunk);
        }
      }finally{clearTimeout(bodyTimer);}
      if(!req.complete||req.aborted||res.destroyed)return;
      let msg;
      try{msg=decodeRpcBody(Buffer.concat(chunks));}
      catch{return send(400,{error:'INVALID_JSON'});}
      if(!isObject(msg)||msg.jsonrpc!=='2.0'||typeof msg.method!=='string'||
         !methodNames.has(msg.method))
        return send(400,{error:'INVALID_JSON_RPC'});
      if(msg.method==='notifications/initialized'&&msg.id===undefined)
        return send(202,null);
      if(!validRpcId(msg.id))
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
        (msg.params.arguments!==undefined&&!isObject(msg.params.arguments))||
        (msg.params._meta!==undefined&&
          msg.params._meta!==null&&!isObject(msg.params._meta)))
        return err(-32602,'INVALID_TOOL_PARAMETERS_ENVELOPE');
      const {name}=msg.params, args=msg.params.arguments??{};
      if(!activeTools.some(t=>t.name===name))return err(-32602,'UNKNOWN_TOOL');
      const buildLabCall=name===LOOKUP||name===DESIGN;
      const migrationCall=(name===EXPERIMENT||name===DESIGN)&&args.profileId===MIGRATION_1_0_PROFILE.id;
      const techniqueCall=Boolean(poe2Experiment&&name===LOOKUP&&args.kind==='techniques');
      const knightLookup=name===LOOKUP&&poe2Knight&&args.profileId===KNIGHT.id;
      const primaryCall=current&&(buildLabCall||name===EXPERIMENT)&&(args.profileId===undefined||args.profileId===PRIMARY.id);
      if(primaryCall){
        if(!validPrimaryCall(name,args,poe2Desktop))return err(-32602,'INVALID_TOOL_PARAMETERS_ARGUMENTS');
      }else if(knightLookup){
        if(!validBuildLabArguments(name,{...args,profileId:MIGRATION_1_0_PROFILE.id}))return err(-32602,'INVALID_TOOL_PARAMETERS_ARGUMENTS');
      }else if(techniqueCall){
        if(!validTechniqueLookup(args))return err(-32602,'INVALID_TOOL_PARAMETERS_ARGUMENTS');
      }else if(migrationCall){
        if(!poe2Migration||!(name===DESIGN?validMigrationDesignArguments(args):validMigrationExperimentArguments(args)))
          return err(-32602,'INVALID_TOOL_PARAMETERS_ARGUMENTS');
      }else if(buildLabCall){
        if(!poe2BuildLab||!validBuildLabArguments(name,args))return err(-32602,'INVALID_TOOL_PARAMETERS_ARGUMENTS');
      }else if(name===EXPERIMENT){
        if(!poe2Experiment||!validExperimentArguments(args))return err(-32602,'INVALID_TOOL_PARAMETERS_ARGUMENTS');
      }else if(name==='submit_ci_job'){
        if(!noExtra(args,['recipe','revision','retry_job_id'])||!CI_RECIPES.includes(args.recipe)||!validRevision(args.revision)||(Object.hasOwn(args,'retry_job_id')&&!validJobId(args.retry_job_id)))return err(-32602,'INVALID_TOOL_PARAMETERS_ARGUMENTS');
      }else if(name==='get_ci_result'){
        if(!noExtra(args,['job_id'])||!validJobId(args.job_id))return err(-32602,'INVALID_TOOL_PARAMETERS_ARGUMENTS');
      }else if(name==='pob_status'||name==='pob_list_builds'||name==='get_ci_status'){
        if(!noExtra(args,name==='pob_list_builds'&&poe2Desktop?['game']:[])||
          (Object.hasOwn(args,'game')&&!['poe1','poe2'].includes(args.game)))return err(-32602,'INVALID_TOOL_PARAMETERS_ARGUMENTS');
      }else if(name==='pob_publish_draft'){
        if(!validDraftPublish(args))return err(-32602,'INVALID_TOOL_PARAMETERS_ARGUMENTS');
      }else if(name==='pob_import_build'){
        if(!noExtra(args,['input','format','query',...(experimentsEnabled?['changes']:[]),...(dualImport||publicImport?['game']:[]),...(publicImport?['mode','selection']:[]),...Object.keys(profileFields)])||typeof args.input!=='string'||!['xml','code'].includes(args.format)||
          invalidSelection(args)||
          (('mode' in args||'selection' in args)&&(args.game!=='poe2'||('profileId' in args&&args.profileId!==PRIMARY.id)||
            'stageLevel' in args||('mode' in args&&(args.mode!=='structure'||'selection' in args))||
            ('selection' in args&&(!noExtra(args.selection,['group','weaponSet'])||
              !Number.isInteger(args.selection.group)||args.selection.group<1||args.selection.group>128||
              ![1,2,3].includes(args.selection.weaponSet)))))||
          (Object.hasOwn(args,'game')&&!['poe1','poe2'].includes(args.game))||
          (args.game==='poe2'&&(Object.hasOwn(args,'query')||Object.hasOwn(args,'changes')))||
          (args.changes!==undefined&&(!Array.isArray(args.changes)||args.query!==undefined)))return err(-32602,'INVALID_TOOL_PARAMETERS_ARGUMENTS');
      }else{
        if((!poe2Desktop&&('profileId' in args||'stageLevel' in args))||!noExtra(args,name==='pob_simulate'?['build_name','changes']:['build_name','query',...(poe2Desktop?['game']:[]),...Object.keys(profileFields)])||
          typeof args.build_name!=='string'||(name==='pob_simulate'&&!Array.isArray(args.changes))||
          (Object.hasOwn(args,'game')&&!['poe1','poe2'].includes(args.game))||
          (args.game==='poe2'&&Object.hasOwn(args,'query'))||
          invalidSelection(args))
          return err(-32602,'INVALID_TOOL_PARAMETERS_ARGUMENTS');
        try{safeBuildName(args.build_name);}
        catch{return err(-32602,'INVALID_BUILD_NAME');}
      }
      try{
        let result;
        if(name==='pob_publish_draft')result=await publishDraft(args);
        else if(primaryCall)result=await current.call(name,args,poe2Desktop);
        else if(knightLookup)result=lookupKnight(args);
        else if(name==='pob_import_build'&&args.profileId===KNIGHT.id)result=await poe2Knight(args.input,args.format,args.stageLevel);
        else if(techniqueCall)result=lookupTechniques(args);
        else if(migrationCall)result=await poe2Migration(name,args);
        else if(buildLabCall)result=await poe2BuildLab.call(name,args);
        else if(name===EXPERIMENT)result=await poe2Experiment(args);
        else if(name==='submit_ci_job')result=localCi.submit(args);
        else if(name==='get_ci_status')result=localCi.status();
        else if(name==='get_ci_result'){
          const stored=localCi.result(args.job_id);
          if(stored.backend==='vm-ci'){
            result=await withVmCiDiagnostics(stored,{readDiagnostics:localCiDiagnostics,
              readStatus:()=>localCi.status()});
          }else{
            result=await withCiDiagnostics(stored,{readDiagnostics:localCiDiagnostics,
              isCurrent:()=>localCi.isLatestAttempt(stored.job)});
          }
        }
        else if(name==='pob_status'){
          result=lab.status();
          if(product)result={...result,poe2_primary:current?{id:PRIMARY.id,engine:PRIMARY.pins.pob,tree:PRIMARY.treeVersion,experiments:currentExperiments,admission:'BOUND_NOT_PROBED'}:null};
          if(managedStatus)result={...result,managed:managedStatus(),poe2_import:dualImport?'CANDIDATE_BOUND':'NOT_BOUND'};
        }
        else if(name==='pob_list_builds')result={builds:await (args.game==='poe2'?poe2Desktop.list():lab.list())};
        else if(name==='pob_inspect_build'&&args.game==='poe2')result=await poe2Desktop.inspect(args.build_name,args.profileId,args.stageLevel);
        else if(name==='pob_simulate')result=await lab.simulateCandidate(args.build_name,args.changes);
        else if(name==='pob_import_build')result=args.game==='poe2'?await readSuppliedPoE2(args):await lab.importBuild(args.input,args.format,{query:args.query,changes:args.changes});
        else {validateQuery(args.query);result=await lab.inspect(args.build_name,args.query);}
        // MCP text content does not include internal paths/secrets/raw item mod
        // text from PoB; inspectPinnedXml already restricts returned fields.
        return ok({content:[{type:'text',text:JSON.stringify(result)}]});
      }catch(error){
        const raw=String(error?.message||'');
        const safe=primaryCall&&['SOURCE_CHANGED_DURING_INSPECTION','BUILD_NOT_FOUND','BUILD_NOT_ALLOWED','POB2_ARCHIVE_PROFILE_REQUIRED'].includes(raw)?raw:(primaryCall||migrationCall||(['pob_import_build','pob_inspect_build'].includes(name)&&args.game==='poe2'))&&publicMigrationFailure(raw)?raw:name===EXPERIMENT?
          (/^POE2_EXPERIMENT_[A-Z_]{1,50}$/.test(raw)?raw:'OPERATION_FAILED'):
          ['pob_import_build','pob_inspect_build'].includes(name)&&args.game==='poe2'?
          (['POB2_ARCHIVE_PROFILE_REQUIRED','POB2_PRIMARY_UNAVAILABLE','INVALID_POB2_IMPORT','POB2_NATIVE_STRUCTURE_UNSUPPORTED','POB2_ENGINE_BUSY','POB2_ENGINE_QUARANTINED','POB2_IMPORT_FAILED','BUILD_NOT_ALLOWED','BUILD_CHANGED_DURING_READ','BUILD_OUTSIDE_ROOT','SOURCE_CHANGED_DURING_INSPECTION','PUBLISH_UNSAFE_DIRECTORY','BUILD_NOT_FOUND'].includes(raw)?raw:'OPERATION_FAILED'):
          (/^[A-Z_]+$/.test(raw)?raw:'OPERATION_FAILED');
        return ok({isError:true,content:[{type:'text',text:safe}]});
      }
    }catch{
      if(res.destroyed||req.aborted)return;
      if(!res.headersSent)return send(500,{error:'SERVER_ERROR'});
      res.end();
    }finally{release?.();}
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
    luaEnabled:true,approvedEngine:'',readOnlyBridge:true,experimentsEnabled:env.POBLAB_ENABLE_EXPERIMENTS==='true',importsEnabled:env.POBLAB_ENABLE_IMPORTS==='true'
  };
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1])){
  const config=configFromEnv();
  const port=Number(process.env.POBLAB_PORT||8765);
  if(!Number.isInteger(port)||port<1024||port>65535)throw new Error('INVALID_LOCAL_PORT');
  const lab=new Lab(config);
  let localCi=null,localCiDiagnostics=null,lifecycleAdmission=null,managedStatus=null,vmCiStartup=null;
  const productManaged=process.env.POBLAB_ENABLE_LOCAL_CI!=='true'&&process.env.POBLAB_LIFECYCLE_EPOCH!==undefined;
  if(process.env.POBLAB_ENABLE_LOCAL_CI==='true'){
    if(!process.env.LOCALAPPDATA||!isAbsolute(process.env.LOCALAPPDATA))throw Error('CI_STATE_DIR_REQUIRED');
    const dir=join(process.env.LOCALAPPDATA,'PoB-CI-Host');
    const state=lstatSync(dir);
    if(!state.isDirectory()||state.isSymbolicLink())throw Error('CI_STATE_DIR_REVIEW');
    const path=join(dir,'ci.sqlite');
    for(const suffix of ['','-journal','-wal','-shm']){
      try{const f=lstatSync(path+suffix);if(!f.isFile()||f.isSymbolicLink())throw Error('CI_STATE_FILE_REVIEW');}
      catch(e){if(e.code!=='ENOENT')throw e;}
    }
    lifecycleAdmission=bindLifecycleAdmission(dir,process.env.POBLAB_LIFECYCLE_EPOCH);
    if(process.platform==='win32'&&process.env.POBLAB_LIFECYCLE_EPOCH){
      try{managedStatus=createManagedStatus({repo:fileURLToPath(new URL('../',import.meta.url)),stateRoot:dir,epoch:process.env.POBLAB_LIFECYCLE_EPOCH});}
      catch{/* Status metadata must not block the existing gateway. */}
    }
    const {createVmCiStartup}=await import('./vm-ci-startup.mjs');
    vmCiStartup=await createVmCiStartup({stateRoot:dir,runtimeRoot:fileURLToPath(new URL('../',import.meta.url)),admissionOpen:lifecycleAdmission});
    if(vmCiStartup.mode==='VM_CI'){
      localCi=vmCiStartup.service;
      try{
        const execute=createSshExecutor();
        if(execute.readDiagnosticsEnabled)localCiDiagnostics=execute.diagnostics;
      }catch{/* Optional guest diagnostics must not disable receipt reads. */}
    }else{
      const execute=createSshExecutor();
      if(execute.readDiagnosticsEnabled)localCiDiagnostics=execute.diagnostics;
      const {DatabaseSync}=await import('node:sqlite');
      localCi=createCiService({db:new DatabaseSync(path),admissionOpen:lifecycleAdmission,adapters:{
        'linux-offline':revision=>execute(revision,'linux-offline'),
        'linux-poe2-engine':revision=>execute(revision,'linux-poe2-engine'),
        ...(execute.publicCampaignEnabled?{[PUBLIC_CAMPAIGN_RECIPE]:revision=>execute(revision,PUBLIC_CAMPAIGN_RECIPE)}:{}),
        ...(execute.publicEndgameEnabled?{[PUBLIC_ENDGAME_RECIPE]:revision=>execute(revision,PUBLIC_ENDGAME_RECIPE)}:{})
      }});
    }
  }else if(productManaged){
    if(process.platform!=='win32'||!process.env.LOCALAPPDATA||!isAbsolute(process.env.LOCALAPPDATA))
      throw Error('MCP_LIFECYCLE_STATE_REVIEW');
    const dir=join(process.env.LOCALAPPDATA,'PoB-CI-Host');
    lifecycleAdmission=bindProductAdmission(dir,process.env.POBLAB_LIFECYCLE_EPOCH);
    if(!lifecycleAdmission())throw Error('MCP_LIFECYCLE_STATE_REVIEW');
    try{managedStatus=createManagedStatus({repo:fileURLToPath(new URL('../',import.meta.url)),stateRoot:dir,epoch:process.env.POBLAB_LIFECYCLE_EPOCH});}
    catch{/* Optional status metadata must not block the product. */}
  }else if(process.platform==='win32'&&process.env.LOCALAPPDATA&&isAbsolute(process.env.LOCALAPPDATA)){
    // A new read-only profile must not reopen an already enrolled managed
    // gateway. First-time enrollment still requires all legacy workers stopped.
    const dir=join(process.env.LOCALAPPDATA,'PoB-CI-Host');
    try{lstatSync(dir);lifecycleAdmission=bindLifecycleAdmission(dir);}
    catch(e){if(e.code!=='ENOENT')throw Error('CI_LIFECYCLE_STATE_REVIEW');}
  }
  // Bound incomplete headers and bodies at the actual loopback server too.
  // requestTimeout covers reception, not the duration of a PoB calculation.
  const poe2Requested=process.env.POBLAB_ENABLE_POE2_IMPORTS==='true'||(
    process.platform==='win32'&&(productManaged||localCi!==null)&&process.env.POBLAB_LIFECYCLE_EPOCH!==undefined&&
    process.env.POBLAB_ENABLE_POE2_IMPORTS!=='false'
  );
  const poe2Startup=await createPoe2ReadonlyStartup({enabled:poe2Requested,importsEnabled:config.importsEnabled});
  if(poe2Requested)console.log('PoE2 read-only binding '+poe2Startup.state+(poe2Startup.reason?': '+poe2Startup.reason:''));
  const buildLabRequested=process.platform==='win32'&&config.experimentsEnabled&&config.importsEnabled&&
    (productManaged||localCi!==null)&&process.env.POBLAB_ENABLE_POE2_BUILD_LAB!=='false';
  const buildLabStartup=await createPoe2BuildLabStartup({enabled:buildLabRequested});
  if(buildLabRequested&&buildLabStartup.reason!=='POB2_HOST_CONFIG_MISSING')
    console.log('PoE2 Build Lab binding '+buildLabStartup.state+(buildLabStartup.reason?': '+buildLabStartup.reason:''));
  const experimentRequested=buildLabStartup.state==='CANDIDATE_BOUND'&&
    process.env.POBLAB_ENABLE_POE2_EXPERIMENT!=='false';
  const experimentStartup=await createPoe2ExperimentStartup({enabled:experimentRequested});
  if(experimentRequested&&experimentStartup.reason!=='POB2_HOST_CONFIG_MISSING')
    console.log('PoE2 experiment binding '+experimentStartup.state+(experimentStartup.reason?': '+experimentStartup.reason:''));
  const migrationStartup=await createPoe2MigrationStartup({
    enabled:Boolean(poe2Startup.poe2Import&&buildLabStartup.poe2BuildLab&&experimentStartup.poe2Experiment),
    historicalImport:poe2Startup.poe2Import
  });
  if(migrationStartup.state!=='DISABLED')
    console.log('PoE2 1.0 binding '+migrationStartup.state+(migrationStartup.reason?': '+migrationStartup.reason:''));
  const primary=await createPrimaryStartup(Boolean(productManaged&&poe2Requested&&config.importsEnabled));
  let draftPublishRoots=null;
  if(productManaged&&process.platform==='win32'&&config.importsEnabled){
    try{
      const candidate=await readDraftPublishStartupConfiguration(join(process.env.LOCALAPPDATA,'PoB-CI-Host'));
      normalizeDraftPublishRoots(candidate);
      draftPublishRoots=candidate;
      console.log('Draft publication binding CANDIDATE_BOUND');
    }catch(error){
      if(error?.message!=='POB2_HOST_CONFIG_MISSING')console.log('Draft publication binding UNAVAILABLE');
    }
  }
  const server=http.createServer({headersTimeout:10000,requestTimeout:30000,
    connectionsCheckingInterval:1000},createHandler({
    lab,token:process.env.POBLAB_API_TOKEN,allowedOrigin:process.env.POBLAB_ALLOWED_ORIGIN||'',experimentsEnabled:config.experimentsEnabled,importsEnabled:config.importsEnabled,localCi,localCiDiagnostics,lifecycleAdmission,managedStatus,
    draftPublishRoots,primaryExperiments:buildLabRequested&&process.env.POBLAB_ENABLE_POE2_EXPERIMENT!=='false',poe2Primary:primary?.lab??null,poe2Knight:primary?.replay??null,poe2Archive:poe2Startup.poe2Import,poe2Import:migrationStartup.poe2Import,poe2BuildLab:buildLabStartup.poe2BuildLab,poe2Experiment:experimentStartup.poe2Experiment,poe2Migration:migrationStartup.poe2Migration
  }));
  server.listen(port,'127.0.0.1',()=>{
    console.log('PoB Lab secure MCP on 127.0.0.1:'+port+'; isolated experiments '+(config.experimentsEnabled?'enabled':'disabled'));
    vmCiStartup?.start();
  });
  server.once('close',()=>vmCiStartup?.stop());
}
