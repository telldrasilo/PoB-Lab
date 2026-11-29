// Explicit bounded research queries. No arbitrary upstream RPC or file access.
import {carriers,probeIds,upstreamWeights} from './stat-weights.mjs';
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const keys=(x,allowed)=>obj(x)&&Object.keys(x).every(k=>allowed.includes(k));
const nodeTypes=['normal','notable','keystone','jewel','mastery','ascendancy'];
export const querySchema={type:'object',properties:{
 stat_fields:{type:'array',maxItems:100,items:{type:'string',pattern:'^[A-Za-z][A-Za-z0-9_]{0,79}$'}},
 node_search:{type:'object',properties:{keyword:{type:'string',minLength:1,maxLength:100},node_type:{enum:nodeTypes},limit:{type:'integer',minimum:1,maximum:50},include_allocated:{type:'boolean'}},required:['keyword'],additionalProperties:false},
 tree_paths:{type:'array',minItems:1,maxItems:12,uniqueItems:true,items:{type:'integer',minimum:1,maximum:65535}},
 ailments:{type:'boolean'},timeless_jewels:{type:'boolean'},stat_weights:{type:'object',properties:{slot:{enum:carriers},probes:{type:'array',minItems:1,maxItems:8,items:{enum:probeIds}}},required:['probes'],additionalProperties:false}
},additionalProperties:false};
export function validateQuery(q={}){
 if(!keys(q,['stat_fields','node_search','tree_paths','ailments','timeless_jewels','stat_weights']))throw Error('INVALID_RESEARCH_QUERY');
 if(q.stat_fields!==undefined&&(!Array.isArray(q.stat_fields)||q.stat_fields.length>100||new Set(q.stat_fields).size!==q.stat_fields.length||q.stat_fields.some(k=>typeof k!=='string'||!/^[A-Za-z][A-Za-z0-9_]{0,79}$/.test(k))))throw Error('INVALID_STAT_FIELDS');
 if(q.node_search!==undefined){const s=q.node_search;if(!keys(s,['keyword','node_type','limit','include_allocated'])||typeof s.keyword!=='string'||s.keyword.trim().length<1||s.keyword.length>100||s.node_type!==undefined&&!nodeTypes.includes(s.node_type)||s.limit!==undefined&&(!Number.isInteger(s.limit)||s.limit<1||s.limit>50)||s.include_allocated!==undefined&&typeof s.include_allocated!=='boolean')throw Error('INVALID_NODE_SEARCH');}
 if(q.tree_paths!==undefined&&(!Array.isArray(q.tree_paths)||q.tree_paths.length<1||q.tree_paths.length>12||new Set(q.tree_paths).size!==q.tree_paths.length||Array.from(q.tree_paths).some(id=>!Number.isInteger(id)||id<1||id>65535)))throw Error('INVALID_TREE_PATH_QUERY');
 for(const k of ['ailments','timeless_jewels'])if(q[k]!==undefined&&typeof q[k]!=='boolean')throw Error('INVALID_RESEARCH_QUERY');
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
export async function research(client,full,query,upstreamRoot){
 const q=validateQuery(query),out={};
 if(q.stat_fields)out.stats=Object.fromEntries(q.stat_fields.map(k=>[k,finite(Object.hasOwn(full,k)?full[k]:null)]));
 if(q.node_search){const s=q.node_search;const raw=await client.searchNodes({keyword:s.keyword,nodeType:s.node_type,maxResults:s.limit??25,includeAllocated:s.include_allocated??true});
 // The bridge returns the node result array (or a named collection in compatible adapters).
 const nodes=Array.isArray(raw)?raw:raw?.nodes??raw?.results;
 if(!Array.isArray(nodes)&&!(nodes&&typeof nodes==='object'&&Object.keys(nodes).length===0))throw Error('INVALID_NODE_SEARCH_RESULT');
 out.nodes=arr(nodes).slice(0,s.limit??25).map(n=>({id:n.id,name:short(n.name),type:short(n.type,24),stats:arr(n.stats).slice(0,12).map(x=>short(x,300)),allocated:n.allocated===true,isBlighted:n.isBlighted===true,ascendancyName:typeof n.ascendancyName==='string'?short(n.ascendancyName):null}));}
 if(q.tree_paths)out.tree_paths={paths:projectTreePaths(await client.treePaths(q.tree_paths),q.tree_paths),note:'Engine paths from the currently allocated tree, not a legality or optimal complete-tree guarantee. Costs for multiple targets may overlap; masteries need explicit effects.'};
 if(q.ailments){const result=await client.getAilments();out.ailments=arr(result.ailments).slice(0,12).map(a=>({name:short(a.name),chanceOnHit:finite(a.chanceOnHit),chanceOnCrit:finite(a.chanceOnCrit),calculatedEffect:finite(a.calculatedEffect),appliedEffect:finite(a.appliedEffect),minimumEffect:finite(a.minimumEffect),maximumEffect:finite(a.maximumEffect),duration:finite(a.duration),creditedInCalc:a.creditedInCalc===true,landsOnConfiguredEnemy:typeof a.landsOnConfiguredEnemy==='boolean'?a.landsOnConfiguredEnemy:null,effectConfigVar:short(a.effectConfigVar,80),enabledConfigVar:short(a.enabledConfigVar,80)}));}
 if(q.timeless_jewels){const r=await client.getTimelessJewels();out.timeless={zlib:r.zlib,jewels:arr(r.jewels).slice(0,12).map(j=>({name:short(j.name),socketNodeId:j.socketNodeId,socketAllocated:j.socketAllocated===true,seed:j.seed,lutLoaded:j.lutLoaded===true,conqueredCount:j.conqueredCount,conquered:arr(j.conquered).slice(0,150).map(n=>({nodeId:n.nodeId,name:short(n.name),originalName:short(n.originalName),allocated:n.allocated===true,stats:arr(n.stats).slice(0,12).map(x=>short(x,300))}))}))};}
 if(q.stat_weights)out.stat_weights=await upstreamWeights(client,upstreamRoot,q.stat_weights);
 return out;
}
