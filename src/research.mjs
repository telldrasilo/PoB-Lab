// Explicit bounded research queries. No arbitrary upstream RPC or file access.
import {digestObject} from './variant-provenance.mjs';
import {carriers,probeIds,upstreamWeights} from './stat-weights.mjs';
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const keys=(x,allowed)=>obj(x)&&Object.keys(x).every(k=>allowed.includes(k));
const nodeTypes=['normal','notable','keystone','jewel','mastery','ascendancy'];
export const querySchema={type:'object',properties:{
 stat_fields:{type:'array',maxItems:100,items:{type:'string',pattern:'^[A-Za-z][A-Za-z0-9_]{0,79}$'}},
 node_search:{type:'object',properties:{keyword:{type:'string',minLength:1,maxLength:100},node_type:{enum:nodeTypes},limit:{type:'integer',minimum:1,maximum:50},include_allocated:{type:'boolean'}},required:['keyword'],additionalProperties:false},
 tree_paths:{type:'array',minItems:1,maxItems:12,uniqueItems:true,items:{type:'integer',minimum:1,maximum:65535}},
 cluster_graphs:{type:'boolean'},ailments:{type:'boolean'},timeless_jewels:{type:'boolean'},stat_weights:{type:'object',properties:{slot:{enum:carriers},probes:{type:'array',minItems:1,maxItems:8,items:{enum:probeIds}}},required:['probes'],additionalProperties:false}
},additionalProperties:false};
export function validateQuery(q={}){
 if(!keys(q,['stat_fields','node_search','tree_paths','cluster_graphs','ailments','timeless_jewels','stat_weights']))throw Error('INVALID_RESEARCH_QUERY');
 if(q.stat_fields!==undefined&&(!Array.isArray(q.stat_fields)||q.stat_fields.length>100||new Set(q.stat_fields).size!==q.stat_fields.length||q.stat_fields.some(k=>typeof k!=='string'||!/^[A-Za-z][A-Za-z0-9_]{0,79}$/.test(k))))throw Error('INVALID_STAT_FIELDS');
 if(q.node_search!==undefined){const s=q.node_search;if(!keys(s,['keyword','node_type','limit','include_allocated'])||typeof s.keyword!=='string'||s.keyword.trim().length<1||s.keyword.length>100||s.node_type!==undefined&&!nodeTypes.includes(s.node_type)||s.limit!==undefined&&(!Number.isInteger(s.limit)||s.limit<1||s.limit>50)||s.include_allocated!==undefined&&typeof s.include_allocated!=='boolean')throw Error('INVALID_NODE_SEARCH');}
 if(q.tree_paths!==undefined&&(!Array.isArray(q.tree_paths)||q.tree_paths.length<1||q.tree_paths.length>12||new Set(q.tree_paths).size!==q.tree_paths.length||Array.from(q.tree_paths).some(id=>!Number.isInteger(id)||id<1||id>65535)))throw Error('INVALID_TREE_PATH_QUERY');
 for(const k of ['cluster_graphs','ailments','timeless_jewels'])if(q[k]!==undefined&&typeof q[k]!=='boolean')throw Error('INVALID_RESEARCH_QUERY');
 if(q.stat_weights!==undefined){const w=q.stat_weights;if(!keys(w,['slot','probes'])||w.slot!==undefined&&!carriers.includes(w.slot)||!Array.isArray(w.probes)||w.probes.length<1||w.probes.length>8||new Set(w.probes).size!==w.probes.length||w.probes.some(p=>!probeIds.includes(p)))throw Error('INVALID_WEIGHT_QUERY');}
 return q;
}
const short=(x,n=160)=>String(x??'').slice(0,n);
const arr=x=>Array.isArray(x)?x:[];
const finite=x=>typeof x==='number'&&Number.isFinite(x)?x:null;
// Empty Lua tables may be serialized as {} by dkjson. Nonempty results
// must be exact arrays. Never let a malformed bridge reply invent a path.
function emptyOrArray(v){return Array.isArray(v)?v:obj(v)&&Object.keys(v).length===0?[]:null;}
function projectTreePaths(raw,ids){
 const fail=()=>{throw Error('INVALID_TREE_PATH_RESULT');};
 if(!Array.isArray(raw)||raw.length!==ids.length)fail();
 const unavailable=['UNKNOWN_NODE','UNSUPPORTED_NODE','NO_ENGINE_PATH','UNSUPPORTED_PATH'];
 const validIds=a=>Array.isArray(a)&&a.length<=160&&Array.from(a).every(n=>Number.isInteger(n)&&n>=1&&n<=65535)&&new Set(a).size===a.length;
 return ids.map((nodeId,i)=>{
  const row=raw[i];
  if(!obj(row)||row.nodeId!==nodeId)fail();
  if(unavailable.includes(row.status))return {nodeId,status:row.status,requires_mastery_selection:typeof row.requiresMasterySelection==='boolean'?row.requiresMasterySelection:null,path_node_ids:null,required_node_ids:null,point_cost:null};
  const path=emptyOrArray(row.pathIds),required=emptyOrArray(row.requiredIds);
  if(!validIds(path)||!validIds(required)||!Number.isInteger(row.cost)||row.cost!==required.length||typeof row.requiresMasterySelection!=='boolean'||required.some(n=>!path.includes(n)))fail();
  if(row.status==='ALREADY_ALLOCATED'){if(path.length||required.length)fail();}
  else if(row.status==='ENGINE_PATH_OBSERVED'){if(path[0]!==nodeId||!required.includes(nodeId))fail();}
  else fail();
  return {nodeId,status:row.status,requires_mastery_selection:row.requiresMasterySelection,path_node_ids:path,required_node_ids:required,point_cost:row.cost};
 });
}
// Cluster identities are local to the current generated graph, not portable IDs.
export function projectClusterGraphs(raw){
 const fail=()=>{throw Error('INVALID_CLUSTER_GRAPH_RESULT');};
 const ids=x=>Number.isInteger(x)&&x>=1&&x<=0x1ffff;
 const graphs=emptyOrArray(raw);
 if(!graphs||graphs.length>32)fail();
 const sockets=new Set(),nodes=new Set();
 return graphs.map(g=>{
  const list=emptyOrArray(g?.nodes);
  if(!obj(g)||!ids(g.socketNodeId)||sockets.has(g.socketNodeId)||!['Small','Medium','Large'].includes(g.size)||g.baseName!==g.size+' Cluster Jewel'||!list||list.length<1||list.length>13)fail();
  sockets.add(g.socketNodeId);
  return {socketNodeId:g.socketNodeId,baseName:g.baseName,size:g.size,nodes:list.map(n=>{
   const stats=emptyOrArray(n?.stats),links=emptyOrArray(n?.links);
   if(!obj(n)||!ids(n.id)||nodes.has(n.id)||typeof n.name!=='string'||typeof n.type!=='string'||typeof n.allocated!=='boolean'||!stats||stats.length>24||stats.some(s=>typeof s!=='string')||!links||links.length>12||links.some(id=>!ids(id))||new Set(links).size!==links.length)fail();
   nodes.add(n.id);
   return {id:n.id,name:short(n.name),type:short(n.type,24),allocated:n.allocated,stats:stats.map(s=>short(s,300)),links};
  })};
 });
}
export function clusterGraphToken(graph,items){
 const matches=Array.isArray(items)?items.filter(i=>i.slot==='Jewel '+graph.socketNodeId&&Number(i.id)>0):[];
 if(matches.length!==1||typeof matches[0].canonicalRaw!=='string'||!matches[0].canonicalRaw.length||matches[0].baseName!==graph.baseName)throw Error('LAB_CLUSTER_ITEM_READBACK');
 return digestObject({graph,canonicalItem:matches[0].canonicalRaw});
}
export function projectClusterResearch(raw,items){
 const sockets=emptyOrArray(raw?.outerSockets);
 if(!sockets||sockets.length>32||new Set(sockets.map(s=>s?.nodeId)).size!==sockets.length||sockets.some(s=>!obj(s)||!Number.isInteger(s.nodeId)||s.nodeId<1||s.nodeId>65535||typeof s.allocated!=='boolean'||typeof s.occupied!=='boolean'))throw Error('INVALID_CLUSTER_GRAPH_RESULT');
 const graphs=projectClusterGraphs(raw.graphs);
 return {outer_sockets:sockets.map(s=>({nodeId:s.nodeId,allocated:s.allocated,occupied:s.occupied})),graphs,graph_tokens:items===undefined?undefined:Object.fromEntries(graphs.map(g=>[g.socketNodeId,clusterGraphToken(g,items)])),note:'Generated IDs belong to this exact loaded socket/jewel graph; do not transfer them between different jewels.'};
}
// Distinguish unset config, actual enemy flag, and computed magnitude.
const enemyAilmentNames=['Ignite','Chill','Freeze','Shock','Scorch','Brittle','Sap'];
export function projectEnemyAilmentState(raw){
 const fail=()=>{throw Error('INVALID_ENEMY_AILMENT_STATE');};
 if(!Array.isArray(raw)||raw.length!==enemyAilmentNames.length)fail();
 const bool=x=>x===undefined?null:typeof x==='boolean'?x:fail();
 const magnitude=x=>x===undefined?null:typeof x==='number'&&Number.isFinite(x)&&x>=0?x:fail();
 return enemyAilmentNames.map((name,i)=>{
  const row=raw[i];
  if(!obj(row)||row.name!==name)fail();
  const hasMagnitude=!['Ignite','Freeze'].includes(name);
  if(!hasMagnitude&&(row.configuredMagnitude!==undefined||row.appliedMagnitude!==undefined))fail();
  return {name,configured:bool(row.configured),effective:bool(row.effective),
   configured_magnitude:magnitude(row.configuredMagnitude),applied_magnitude:magnitude(row.appliedMagnitude)};
 });
}
// Separate per-pass application chance from an assumed/effective enemy state.
export function projectIgniteApplication(raw){
 const fail=()=>{throw Error('INVALID_IGNITE_APPLICATION');};
 if(raw===undefined)return {scope:null,status:'UNOBSERVED',passes:[]};
 if(!obj(raw)||!['attack','skill'].includes(raw.scope))fail();
 const passes=[];
 const append=(source,p)=>{
  if(!obj(p)||typeof p.outputPresent!=='boolean'||!p.outputPresent&&(p.chanceOnHit!==undefined||p.chanceOnCrit!==undefined))fail();
  const chance=v=>v===undefined?null:typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=100?v:fail();
  passes.push({source,chance_on_hit:chance(p.chanceOnHit),chance_on_crit:chance(p.chanceOnCrit)});
 };
 if(raw.scope==='attack'){
  for(const [active,key,label] of [['mainHandActive','mainHand','main_hand'],['offHandActive','offHand','off_hand']]){
   if(typeof raw[active]!=='boolean')fail();
   if(raw[active])append(label,raw[key]);else if(raw[key]!==undefined)fail();
  }
  if(raw.skill!==undefined)fail();
 }else{
  if(['mainHandActive','offHandActive','mainHand','offHand'].some(k=>raw[k]!==undefined))fail();
  append('skill',raw.skill);
 }
 const complete=passes.length>0&&passes.every(p=>p.chance_on_hit!==null&&p.chance_on_crit!==null);
 return {scope:raw.scope,status:complete?'OBSERVED':'UNOBSERVED',passes};
}
// Exact Ignite readback, not a request echo or an application/uptime estimate.
export async function readIgniteObservation(client,config){
 const state=projectEnemyAilmentState((await client.getAilments()).enemyAilmentState)[0];
 const configured=config?.conditionEnemyIgnited;
 if(state.configured!==(configured===undefined?null:configured)||typeof state.effective!=='boolean')throw Error('IGNITE_OBSERVATION_UNVERIFIED');
 return {configured:state.configured,effective:state.effective};
}
export function igniteChangeEvidence(before,after,requested){
 if(typeof requested!=='boolean'||after?.configured!==requested||typeof after.effective!=='boolean'||
    !before||!(before.configured===null||typeof before.configured==='boolean')||typeof before.effective!=='boolean')
  throw Error('IGNITE_OBSERVATION_UNVERIFIED');
 if(requested&&!after.effective)throw Error('IGNITE_EFFECTIVE_READBACK_MISMATCH');
 return {before,after,status:after.effective===requested?'REQUESTED_EFFECTIVE_STATE_OBSERVED':'CONFIG_OFF_EFFECTIVE_ON',
  effective_changed:before.effective!==after.effective,configured_changed:before.configured!==after.configured,
  uptime:'UNVERIFIED'};
}
export async function research(client,full,query,upstreamRoot){
 const q=validateQuery(query),out={};
 if(q.stat_fields)out.stats=Object.fromEntries(q.stat_fields.map(k=>[k,finite(Object.hasOwn(full,k)?full[k]:null)]));
 if(q.node_search){const s=q.node_search;const raw=await client.searchNodes({keyword:s.keyword,nodeType:s.node_type,maxResults:s.limit??25,includeAllocated:s.include_allocated??true});
 // The bridge returns the node result array (or a named collection in compatible adapters).
 const nodes=Array.isArray(raw)?raw:raw?.nodes??raw?.results;
 if(!Array.isArray(nodes)&&!(nodes&&typeof nodes==='object'&&Object.keys(nodes).length===0))throw Error('INVALID_NODE_SEARCH_RESULT');
 out.nodes=arr(nodes).slice(0,s.limit??25).map(n=>({id:n.id,name:short(n.name),type:short(n.type,24),stats:arr(n.stats).slice(0,12).map(x=>short(x,300)),allocated:n.allocated===true,isBlighted:n.isBlighted===true,ascendancyName:typeof n.ascendancyName==='string'?short(n.ascendancyName):null}));}
 if(q.tree_paths)out.tree_paths={paths:projectTreePaths(await client.treePaths(q.tree_paths),q.tree_paths),note:'Engine paths from the currently allocated tree, not a legality or optimal complete-tree guarantee. Costs for multiple targets may overlap; masteries need explicit effects.'};
 if(q.cluster_graphs)out.cluster_graphs=projectClusterResearch(await client.clusterGraphs(),await client.getItems());
 if(q.ailments){const result=await client.getAilments();out.enemy_ailment_state=projectEnemyAilmentState(result.enemyAilmentState);out.ignite_application=projectIgniteApplication(result.igniteApplication);out.ailment_state_note='MAIN engine flags and magnitudes; config off does not force absence, and observed or configured state is not application chance or uptime.';out.ailments=arr(result.ailments).slice(0,12).map(a=>({name:short(a.name),chanceOnHit:finite(a.chanceOnHit),chanceOnCrit:finite(a.chanceOnCrit),calculatedEffect:finite(a.calculatedEffect),appliedEffect:finite(a.appliedEffect),minimumEffect:finite(a.minimumEffect),maximumEffect:finite(a.maximumEffect),duration:finite(a.duration),creditedInCalc:a.creditedInCalc===true,landsOnConfiguredEnemy:typeof a.landsOnConfiguredEnemy==='boolean'?a.landsOnConfiguredEnemy:null,effectConfigVar:short(a.effectConfigVar,80),enabledConfigVar:short(a.enabledConfigVar,80)}));}
 if(q.timeless_jewels){const r=await client.getTimelessJewels();out.timeless={zlib:r.zlib,jewels:arr(r.jewels).slice(0,12).map(j=>({name:short(j.name),socketNodeId:j.socketNodeId,socketAllocated:j.socketAllocated===true,seed:j.seed,lutLoaded:j.lutLoaded===true,conqueredCount:j.conqueredCount,conquered:arr(j.conquered).slice(0,150).map(n=>({nodeId:n.nodeId,name:short(n.name),originalName:short(n.originalName),allocated:n.allocated===true,stats:arr(n.stats).slice(0,12).map(x=>short(x,300))}))}))};}
 if(q.stat_weights)out.stat_weights=await upstreamWeights(client,upstreamRoot,q.stat_weights);
 return out;
}
