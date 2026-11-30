// Internal transport for the pinned vanilla-stdio-v2 Lua protocol.
// No arbitrary action/path, save_build, import code, Trade or upstream MCP forwarding.
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {TextDecoder} from 'node:util';
import {join,dirname} from 'node:path';
import {homedir} from 'node:os';
import {isolatedPinnedEnvironment} from './child-env.mjs';

const MIB=1024*1024;
const MAX_LINE=32*MIB,MAX_OUTPUT=128*MIB,MAX_REQUEST=32*MIB;
const err=code=>Error(code);
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const array=x=>Array.isArray(x)?x:[];
const limit=(x,max)=>Number.isSafeInteger(x)&&x>0&&x<=max?x:(()=>{throw err('INVALID_BRIDGE_LIMIT');})();
const searchPath=a=>a.join(';')+';;';

// Pinned pobLayout.ts checkoutLayout, not macOS app detection. Both production
// launchers supply the explicit checked-out PoB src directory.
export function bridgeEnvironment(config,scratchDir,parent=process.env){
 const runtime=join(dirname(config.pobPath),'runtime');
 const native=process.platform==='win32'?'dll':'so';
 const rocks=join(homedir(),'.luarocks','lib','lua','5.1');
 return isolatedPinnedEnvironment({scratchDir,compatLoader:config.compatLoader,
  luaPath:searchPath([join(runtime,'lua','?.lua'),join(runtime,'lua','?','init.lua')]),
  luaCPath:searchPath([join(runtime,'?.'+native),join(rocks,'?.'+native)])},parent);
}

function actionError(action,message){
 // Map only existing semantic batch errors, never propagate raw engine text.
 // runExperiment's existing public error codes are preserved.
 if(action==='batch_modify'&&typeof message==='string'){
  if(/nodes could not be allocated/i.test(message))return err('nodes could not be allocated');
  if(/config rejected/i.test(message))return err('config rejected');
  if(/flask slot empty/i.test(message))return err('flask slot empty');
  if(/batch item slot incompatible/i.test(message))return err('batch item slot incompatible');
 }
 if(action==='set_tree'&&['LAB_TREE_VERSION_MISMATCH','LAB_TREE_SPECIAL_UNSUPPORTED','LAB_TREE_INVALID_REQUEST','LAB_TREE_NODE_INVALID','LAB_TREE_ASCENDANCY_CHANGE','LAB_TREE_MASTERY_INVALID','LAB_TREE_NODE_READBACK','LAB_TREE_DISCONNECTED','LAB_TREE_BUDGET_UNKNOWN','LAB_TREE_OVER_BUDGET','LAB_CLUSTER_VERSION_UNSUPPORTED','LAB_CLUSTER_ALLOCATION_INVALID','LAB_CLUSTER_DISCONNECTED','LAB_CLUSTER_ALLOCATION_READBACK','LAB_CLUSTER_REFUND_DEPENDENCY','LAB_CLUSTER_REMOVE_REQUIRES_EMPTY_GRAPH','LAB_UNEQUIP_SLOT_INVALID','LAB_UNEQUIP_SLOT_EMPTY','LAB_UNEQUIP_CALC_FAILED'].includes(message))return err(message);
 if(action==='set_gem_level'&&['LAB_GEM_GROUP_INVALID','LAB_GEM_NAME_AMBIGUOUS','LAB_GEM_NOT_AVAILABLE','LAB_GEM_READBACK_MISMATCH','LAB_GEM_MAIN_SKILL_MISMATCH','LAB_GEM_AUX_SELECTED','LAB_SKILL_SELECTION_INVALID','LAB_SKILL_PART_INVALID','LAB_SKILL_SELECTION_READBACK'].includes(message))return err(message);
 return err('BRIDGE_ACTION_FAILED');
}

export class PinnedTransport {
 #config;#adapter;#scratch;#requestMs;#sessionMs;#lineMax;#outputMax;
 #child;#closed=false;#closing=false;#ready=false;#fault=null;#faultObserved=false;#pending=null;
 #closePromise;#stopPromise;#sessionTimer;#parts=[];#lineBytes=0;#outputBytes=0;
 constructor({config,adapterPath,scratchDir,timeoutMs=90000,sessionMs=300000,lineMax=MAX_LINE,outputMax=MAX_OUTPUT}){
  this.#config=config;this.#adapter=adapterPath;this.#scratch=scratchDir;
  this.#requestMs=limit(timeoutMs,90000);this.#sessionMs=limit(sessionMs,300000);
  this.#lineMax=limit(lineMax,MAX_LINE);this.#outputMax=limit(outputMax,MAX_OUTPUT);
 }
 #settle(error,value){
  const p=this.#pending;if(!p)return;
  this.#pending=null;clearTimeout(p.timer);
  if(error){this.#faultObserved=true;p.reject(err(error));}else p.resolve(value);
 }
 #terminate(code){
  this.#fault??=code;this.#ready=false;
  this.#settle(this.#fault);this.#parts=[];this.#lineBytes=0;
  if(this.#child&&!this.#closed)try{this.#child.kill('SIGKILL');}catch{}
 }
 #wait(kind,ms,requestId=null){
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>this.#terminate('BRIDGE_TIMEOUT'),ms);
   this.#pending={kind,resolve,reject,timer,diagnostics:0,requestId};
  });
 }
 #onLine(bytes){
  let line;
  try{line=new TextDecoder('utf-8',{fatal:true}).decode(bytes).trim();}
  catch{return this.#terminate('BRIDGE_INVALID_UTF8');}
  const p=this.#pending;
  // Ordinary startup/calc diagnostics are ignored, never printed. Count all
  // bytes and bound per-request diagnostic lines without resetting deadlines.
  if(!line.startsWith('{')){
   if(p&&++p.diagnostics>(p.kind==='ready'?50:1024))this.#terminate('BRIDGE_DIAGNOSTIC_LIMIT');
   return;
  }
  if(!p)return this.#terminate('BRIDGE_UNSOLICITED_RESPONSE');
  let message;
  try{message=JSON.parse(line);}catch{return this.#terminate('BRIDGE_INVALID_RESPONSE');}
  if(!object(message)||typeof message.ok!=='boolean')return this.#terminate('BRIDGE_INVALID_RESPONSE');
  if(p.kind==='ready'){
   if(message.ok!==true||message.ready!==true||message.version?.adapter!=='vanilla-stdio-v2'||message.version.pobLabRequestIdEcho!==true)
    return this.#terminate('BRIDGE_INVALID_READY');
   this.#ready=true;
  }else{
   if(Object.hasOwn(message,'ready'))return this.#terminate('BRIDGE_INVALID_RESPONSE');
   if(message.pobLabRequestId!==p.requestId)return this.#terminate('BRIDGE_RESPONSE_ID_MISMATCH');
  }
  this.#settle(null,message);
 }
 #onOutput(chunk,stdout){
  if(this.#fault||this.#closed)return;
  this.#outputBytes+=chunk.length;
  if(this.#outputBytes>this.#outputMax)return this.#terminate('BRIDGE_OUTPUT_LIMIT');
  if(!stdout)return; // stderr drained without exposing raw data
  let offset=0;
  while(offset<chunk.length&&!this.#fault){
   const newline=chunk.indexOf(10,offset),end=newline<0?chunk.length:newline;
   const part=chunk.subarray(offset,end);this.#lineBytes+=part.length;
   if(this.#lineBytes>this.#lineMax)return this.#terminate('BRIDGE_LINE_LIMIT');
   if(part.length)this.#parts.push(part);
   if(newline<0)break;
   const line=Buffer.concat(this.#parts,this.#lineBytes);
   this.#parts=[];this.#lineBytes=0;this.#onLine(line);offset=end+1;
  }
 }
 async start(){
  if(this.#child||this.#closed||this.#closing)throw err('BRIDGE_UNAVAILABLE');
  let child;
  try{child=spawn(this.#config.pobCmd,[this.#adapter],{cwd:this.#config.pobPath,
   env:bridgeEnvironment(this.#config,this.#scratch),shell:false,windowsHide:true,stdio:['pipe','pipe','pipe']});}
  catch{throw err('BRIDGE_SPAWN_FAILED');}
  this.#child=child;
  this.#closePromise=new Promise(resolve=>child.once('close',()=>{
   this.#closed=true;this.#ready=false;clearTimeout(this.#sessionTimer);
   this.#parts=[];this.#lineBytes=0;
   if(!this.#closing)this.#fault??='BRIDGE_EXITED';
   this.#settle(this.#fault??'BRIDGE_EXITED');resolve();
  }));
  child.on('error',()=>this.#terminate('BRIDGE_SPAWN_FAILED'));
  child.stdin.on('error',()=>{if(!this.#closing)this.#terminate('BRIDGE_WRITE_FAILED');});
  child.stdout.on('data',chunk=>this.#onOutput(chunk,true));
  child.stderr.on('data',chunk=>this.#onOutput(chunk,false));
  this.#sessionTimer=setTimeout(()=>this.#terminate('BRIDGE_SESSION_TIMEOUT'),this.#sessionMs);
  await this.#wait('ready',this.#requestMs);
  if(this.#fault||this.#closed){this.#faultObserved=true;throw err(this.#fault??'BRIDGE_EXITED');}
 }
 async #call(action,params,ms=this.#requestMs){
  if(this.#fault||this.#closed||!this.#ready||!this.#child?.stdin.writable||this.#closing&&action!=='quit')
   {if(this.#fault)this.#faultObserved=true;throw err(this.#fault??'BRIDGE_UNAVAILABLE');}
  if(this.#pending)throw err('BRIDGE_BUSY');
  const requestId=randomUUID();
  const request=JSON.stringify({action,params,pobLabRequestId:requestId})+'\n';
  if(Buffer.byteLength(request)>MAX_REQUEST)throw err('BRIDGE_REQUEST_LIMIT');
  const response=this.#wait('response',ms,requestId);
  try{this.#child.stdin.write(request,e=>{if(e&&!this.#closing)this.#terminate('BRIDGE_WRITE_FAILED');});}
  catch{this.#terminate('BRIDGE_WRITE_FAILED');}
  const result=await response;
  if(this.#fault){this.#faultObserved=true;throw err(this.#fault);}
  if(!result.ok)throw actionError(action,result.error);
  return result;
 }
 async #value(action,params,key){
  const result=await this.#call(action,params);
  if(!Object.hasOwn(result,key)){this.#terminate('BRIDGE_INVALID_RESPONSE');this.#faultObserved=true;throw err('BRIDGE_INVALID_RESPONSE');}
  return result[key];
 }
 async loadBuildXml(xml,name){
  // Same normalization as the pinned TS client.
  const r=await this.#call('load_build_xml',{xml:xml.replace(/\r+\n/g,'\n').replace(/\r/g,'\n'),name});
  return {ok:true,converted:r.converted===true};
 }
 getBuildInfo(){return this.#value('get_build_info',undefined,'info');}
 getStats(fields){return this.#value('get_stats',{fields},'stats');}
 exportFullStats(){return this.#value('export_full_stats',undefined,'stats');}
 getTree(){return this.#value('get_tree',undefined,'tree');}
 getItems(){return this.#value('get_items',undefined,'items');}
 async getSkills(){
  const result=await this.#value('get_skills',undefined,'skills');
  if(!object(result))throw err('BRIDGE_INVALID_RESPONSE');
  if(result.selectionOptions===undefined)return result;
  const luaArray=x=>Array.isArray(x)?x:object(x)&&Object.keys(x).length===0?[]:(()=>{throw err('BRIDGE_INVALID_RESPONSE');})();
  return {...result,selectionOptions:luaArray(result.selectionOptions).map(o=>{
   if(!object(o))throw err('BRIDGE_INVALID_RESPONSE');
   return {...o,parts:luaArray(o.parts)};
  })};
 }
 getConfig(){return this.#value('get_config',undefined,'config');}
 listSpecs(){return this.#value('list_specs',undefined,'result');}
 listItemSets(){return this.#value('list_item_sets',undefined,'result');}
 getMasteryOptions(){return this.#value('get_mastery_options',undefined,'result');}
 searchNodes(params){return this.#value('search_nodes',params,'results');}
 treePaths(ids){return this.#value('search_nodes',{pobLabPathIds:ids},'results');}
 clusterGraphs(){return this.#value('search_nodes',{pobLabClusterGraphs:true},'results');}
 parseItem(text){return this.#value('parse_item',{text},'item');}
 batchModify(changes){return this.#value('batch_modify',{changes},'result');}
 async setGemLevel(params){await this.#call('set_gem_level',params);}
 async selectMainSkill({groupIndex,skillIndex,expectedName,skillPart}){await this.#call('set_gem_level',{pobLabSelectMainSkill:true,groupIndex,skillIndex,expectedName,skillPart});}
 async editAuxGemGroup({mode,groupIndex,gems,slot}){await this.#call('set_gem_level',{pobLabAuxGroup:true,mode,groupIndex,gems,slot});}
 async replaceGemGroup({groupIndex,gems}){await this.#call('set_gem_level',{pobLabReplaceGroup:true,groupIndex,gems});}
 async setGemQuality(params){await this.#call('set_gem_quality',params);}
 selectSpec(index){return this.#value('select_spec',{index},'result');}
 selectItemSet(id){return this.#value('select_item_set',{id},'result');}
 unequipItem({slot}){return this.#value('set_tree',{pobLabUnequipItem:true,slot},'tree');}
 removeCluster({socketNodeId}){return this.#value('set_tree',{pobLabRemoveCluster:true,socketNodeId},'tree');}
 refundCluster({socketNodeId,nodeIds}){return this.#value('set_tree',{pobLabRefundCluster:true,socketNodeId,nodeIds},'tree');}
 allocateCluster({socketNodeId,nodeIds}){return this.#value('set_tree',{pobLabAllocateCluster:true,socketNodeId,nodeIds},'tree');}
 replaceTree({treeVersion,nodes,masteries}){
  return this.#value('set_tree',{pobLabReplace:true,treeVersion,nodes,masteryEffects:Object.fromEntries(masteries.map(m=>[m.nodeId,m.effectId]))},'tree');
 }
 async updateTreeDelta(params){
  const r=await this.#call('update_tree_delta',params);
  if(!object(r.tree))throw err('BRIDGE_INVALID_RESPONSE');
  return {tree:r.tree,droppedNodes:r.droppedNodes};
 }
 exportBuildXml(){return this.#value('export_build_xml',undefined,'xml');}
 async calcWith(params){
  const r=await this.#call('calc_with',params);
  return {output:r.output,base:r.base,unrecognisedLines:Array.isArray(r.unrecognisedLines)?r.unrecognisedLines:undefined};
 }
 async getAilments(){
  const r=await this.#value('get_ailments',undefined,'result');
  if(!object(r)||(!Array.isArray(r.ailments)&&!(object(r.ailments)&&Object.keys(r.ailments).length===0))||!Array.isArray(r.enemyAilmentState))throw err('BRIDGE_INVALID_RESPONSE');
  return {...r,ailments:Array.isArray(r.ailments)?r.ailments:[]};
 }
 async getTimelessJewels(){
  const r=await this.#value('get_timeless_jewels',undefined,'result');
  if(!object(r)||typeof r.zlib!=='boolean')throw err('BRIDGE_INVALID_RESPONSE');
  return {zlib:r.zlib,jewels:array(r.jewels).map(j=>({...j,conquered:array(j.conquered).map(n=>({...n,stats:array(n.stats)}))}))};
 }
 async #shutdown(){
  this.#closing=true;
  let unobserved=this.#fault&&!this.#faultObserved?this.#fault:null;
  if(!this.#child||this.#closed){if(unobserved)throw err(unobserved);return;}
  if(this.#ready&&!this.#pending&&!this.#fault){
   try{
    const quit=await this.#call('quit',undefined,Math.min(1000,this.#requestMs));
    if(quit.quit!==true)unobserved='BRIDGE_INVALID_RESPONSE';
   }catch(e){
    // A non-responsive quit can fall back to kill; a protocol violation
    // after a successful last measurement must not be silently accepted.
    // The pinned quit handler explicitly acknowledges then exits. Only a
    // non-responsive quit may fall back to confirmed direct-child kill.
    // All other errors (including explicit rejection/session expiry) fail.
    if(e?.message!=='BRIDGE_TIMEOUT')unobserved=e?.message??'BRIDGE_SHUTDOWN_FAILED';
   }
  }
  unobserved??=this.#fault&&!this.#faultObserved?this.#fault:null;
  // Direct child only. No arbitrary process-tree or system-wide kill.
  if(!this.#closed)this.#terminate('BRIDGE_CLOSED');
  let timer;
  try{await Promise.race([this.#closePromise,new Promise((_,reject)=>{
   timer=setTimeout(()=>reject(err('BRIDGE_CLOSE_TIMEOUT')),5000);
  })]);}finally{clearTimeout(timer);}
  if(unobserved)throw err(unobserved);
 }
 stop(){return this.#stopPromise??=this.#shutdown();}
}
