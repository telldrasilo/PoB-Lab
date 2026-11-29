// Shared real gateway acceptance. Only a caller-supplied synthetic public
// fixture, a fixed loopback endpoint and the existing bearer token.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {deflateSync} from 'node:zlib';
import {assertComparableImportedMeasurements,gatewayMeasurementIdentity} from '../src/baseline-context.mjs';
import {numericFields} from '../src/read-engine.mjs';

export async function verifyImportRpc({port,token,bytes}){
 if(!Number.isInteger(port)||port<1024||port>65535||
    typeof token!=='string'||token.length<24||!Buffer.isBuffer(bytes))
  throw Error('IMPORT_SMOKE_INVALID_INPUT');
 const url='http://127.0.0.1:'+port+'/mcp';
 const expectedGateway=await gatewayMeasurementIdentity();
 const code=deflateSync(bytes).toString('base64url'),xml=bytes.toString('utf8');
 const sha=createHash('sha256').update(bytes).digest('hex');
 let id=0;
 async function rpc(method,params,{wrongToken=false,origin}={}){
  const reqId=++id;
  const response=await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(310000),
   headers:{Authorization:'Bearer '+(wrongToken?'invalid-fixture-token':token),'Content-Type':'application/json',...(origin?{Origin:origin}:{})},
   body:JSON.stringify({jsonrpc:'2.0',id:reqId,method,params})});
  const reader=response.body.getReader(),chunks=[];let size=0;
  try{
   for(;;){const {done,value}=await reader.read();if(done)break;
    size+=value.length;if(size>4*1024*1024)throw Error('IMPORT_SMOKE_RESPONSE_LIMIT');chunks.push(Buffer.from(value));}
  }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
  const raw=Buffer.concat(chunks).toString('utf8');
  // Do not echo any raw response (even on failure).
  if(raw.includes(code)||raw.includes(xml)||raw.includes(token))throw Error('IMPORT_SMOKE_UNEXPECTED_ECHO');
  let payload;try{payload=JSON.parse(raw);}catch{throw Error('IMPORT_SMOKE_INVALID_RESPONSE');}
  if(response.status===200&&(payload.id!==reqId||payload.jsonrpc!=='2.0'))throw Error('IMPORT_SMOKE_RPC_ID');
  return {status:response.status,payload};
 }
 const call=async(name,args,opts)=>rpc('tools/call',{name,arguments:args},opts);
 const measured=async(name,args)=>{
  const r=await call(name,args);
  if(r.status!==200||r.payload.error||r.payload.result?.isError||r.payload.result?.content?.length!==1||
    r.payload.result.content[0].type!=='text')throw Error('IMPORT_SMOKE_TOOL_FAILED');
  let result;try{result=JSON.parse(r.payload.result.content[0].text);}catch{throw Error('IMPORT_SMOKE_INVALID_TOOL_RESULT');}
  const containsInput=v=>typeof v==='string'?(v.includes(xml)||v.includes(code)||v.includes(token)):v!==null&&typeof v==='object'&&Object.values(v).some(containsInput);
  if(containsInput(result))throw Error('IMPORT_SMOKE_UNEXPECTED_ECHO');
  if(!result||typeof result!=='object'||Object.keys(result).some(k=>k.startsWith('_internal')||['xml','path','input'].includes(k)))
   throw Error('IMPORT_SMOKE_UNEXPECTED_RAW_OUTPUT');
  return result;
 };
 const initialized=await rpc('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'pob-import-smoke',version:'1'}});
 assert.equal(initialized.status,200);assert.equal(initialized.payload.result?.protocolVersion,'2025-03-26');
 const catalog=await rpc('tools/list');
 const tool=catalog.payload.result?.tools?.find(t=>t.name==='pob_import_build');
 if(!tool||!Object.hasOwn(tool.inputSchema?.properties??{},'changes'))throw Error('IMPORT_SMOKE_TOOL_NOT_ENABLED');
 const state=await measured('pob_status',{});
 if(state.can_import!==true||state.can_simulate!==true||state.adapter_revision!=='330-bounded-import-1')throw Error('IMPORT_SMOKE_REVISION_OR_GATE');
 assert.equal((await call('pob_import_build',{format:'code',input:code},{wrongToken:true})).status,401);
 assert.equal((await call('pob_import_build',{format:'code',input:code},{origin:'https://invalid.example'})).status,403);
 const before=await measured('pob_list_builds',{});
 const bad=await call('pob_import_build',{format:'xml',input:'<PathOfBuilding/>'});
 assert.equal(bad.status,200);assert.equal(bad.payload.result?.isError,true);
 assert.equal(bad.payload.result?.content?.[0]?.text,'INVALID_POB_IMPORT');
 const invalid=await call('pob_import_build',{format:'code',input:code,query:{},changes:[{type:'set_level',level:50}]});
 assert.equal(invalid.payload.error?.message,'INVALID_TOOL_PARAMETERS_ARGUMENTS');
 const imported=await measured('pob_import_build',{format:'code',input:code,query:{stat_fields:['Life']}});
 assert.equal(imported.status,'MEASURED_READ_ONLY');assert.equal(imported.source,'real_pinned_headless');
 assert.equal(imported.research.stats.Life,imported.stats.Life);
 assert.ok(Number.isFinite(imported.stats.Life)&&imported.stats.Life>0);
 assert.deepEqual(imported.measurement_runtime.declared_pins,expectedGateway.declared_pins);
 assert.equal(imported.measurement_runtime.gateway_measurement_sha256,expectedGateway.gateway_measurement_sha256);
 const trial=await measured('pob_import_build',{format:'code',input:code,changes:[{type:'set_level',level:50}]});
 assert.equal(trial.status,'MEASURED_PRIVATE_COPY');assert.equal(trial.evidence[0].level,50);
 assertComparableImportedMeasurements(imported,trial,numericFields);
 assert.deepEqual(imported.baseline_context,trial.baseline_context);
 const again=await measured('pob_import_build',{format:'xml',input:xml});
 assert.equal(again.status,'MEASURED_READ_ONLY');
 assertComparableImportedMeasurements(imported,again,numericFields);
 assert.deepEqual(imported.baseline_context,again.baseline_context);
 for(const r of [imported,trial,again]){
  assert.equal(r.source_kind,'supplied_import');assert.equal(r.source_sha256,sha);
  assert.equal(r.source_payload_unchanged,true);assert.equal(r.source_saved,false);
  assert.deepEqual(r.measurement_runtime,imported.measurement_runtime);
 }
 const after=await measured('pob_list_builds',{});
 // Owner filenames never appear in diagnostics, including failure.
 if(!Array.isArray(before.builds)||!Array.isArray(after.builds)||
    JSON.stringify([...before.builds].sort())!==JSON.stringify([...after.builds].sort()))
  throw Error('IMPORT_SMOKE_CATALOG_CHANGED');
 assert.deepEqual(await gatewayMeasurementIdentity(),expectedGateway);
 return {imported,trial,again,adapter_revision:state.adapter_revision};
}
