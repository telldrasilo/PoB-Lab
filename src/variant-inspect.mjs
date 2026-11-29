// Internal read-only verification for previously saved private XML variants.
// Never return XML, raw item strings or filesystem paths to callers.
import {createHash} from 'node:crypto';
import {lstat,open} from 'node:fs/promises';
import {sameFileSnapshot,protectedReadFlags} from './file-identity.mjs';
import {assertPrivateFile} from './private-directory.mjs';
import {join} from 'node:path';
import {TextDecoder} from 'node:util';
import {assertPobXml,MAX_XML_BYTES} from './guards.mjs';
import {assertMeasurementProvenance} from './variant-provenance.mjs';
import {validateExperiment} from './simulation.mjs';
import {existingVariantDirectory,DEFAULT_VARIANT_WORKSPACE,boundedVariantEntries,MAX_VARIANTS,MAX_VARIANT_METADATA_BYTES,normalizeVariantStorageError} from './variant-store.mjs';

const ID=/^[a-f0-9]{32}$/;
const DIGEST=/^[a-f0-9]{64}$/;
const COMMIT=/^[a-f0-9]{40}$/;
const validHex=(value,pattern)=>typeof value==='string'&&pattern.test(value);
const plainObject=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const fail=message=>{throw Error(message);};
const allowed=(stat,max)=>stat.isFile()&&!stat.isSymbolicLink()&&stat.nlink===1n&&
  stat.size>0n&&stat.size<=BigInt(max);
async function readSafe(file,max){
  let before;
  try{before=await lstat(file,{bigint:true});}catch(e){if(e?.code==='ENOENT')fail('VARIANT_INCOMPLETE');throw e;}
  if(!allowed(before,max))fail('VARIANT_FILE_UNSAFE');
  await assertPrivateFile(file);
  const handle=await open(file,protectedReadFlags());
  try{
    const opened=await handle.stat({bigint:true});
    if(!allowed(opened,max)||!sameFileSnapshot(before,opened))fail('VARIANT_FILE_CHANGED');
    // A one-byte overflow catches concurrent growth before it is trusted.
    const buf=Buffer.alloc(Number(before.size)+1);
    let count=0;
    while(count<buf.length){
      const {bytesRead}=await handle.read(buf,count,buf.length-count,count);
      if(!bytesRead)break;
      count+=bytesRead;
    }
    const after=await handle.stat({bigint:true}),named=await lstat(file,{bigint:true});
    if(BigInt(count)!==before.size||!allowed(after,max)||!allowed(named,max)||
       !sameFileSnapshot(before,after)||!sameFileSnapshot(opened,after)||!sameFileSnapshot(after,named))fail('VARIANT_FILE_CHANGED');
    return buf.subarray(0,count);
  }finally{await handle.close();}
}
function finiteOrNull(value){
  if(value===null)return null;
  if(typeof value!=='number'||!Number.isFinite(value))fail('VARIANT_BAD_METADATA');
  return value;
}
async function assertNoWriter(dir){
 try{await lstat(join(dir,'.write-lock'));fail('VARIANT_STORE_BUSY');}
 catch(e){if(e?.code!=='ENOENT')throw e;}
}
export async function inspectVerifiedVariant(id,options){
  try{return await inspectVariant(id,options);}
  catch(e){throw normalizeVariantStorageError(e);}
}
async function inspectVariant(id,{workspaceDir=DEFAULT_VARIANT_WORKSPACE}={}){
  if(!validHex(id,ID))fail('VARIANT_INVALID_ID');
  const dir=await existingVariantDirectory(workspaceDir);
  await assertNoWriter(dir);
  const base=join(dir,'variant-'+id);
  const metadataBytes=await readSafe(base+'.json',MAX_VARIANT_METADATA_BYTES);
  let meta;
  try{meta=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(metadataBytes));}
  catch{fail('VARIANT_BAD_METADATA');}
  if(!meta||![1,2].includes(meta.schema)||meta.id!==id||
     !validHex(meta.xml_sha256,DIGEST)||!validHex(meta.source_sha256,DIGEST)||
     !Number.isInteger(meta.xml_bytes)||meta.xml_bytes<=0||meta.xml_bytes>MAX_XML_BYTES||
     meta.evidence!=='REIMPORT_VERIFIED_INDEPENDENT_HEADLESS'||meta.gui_parity!=='UNVERIFIED'||
     !plainObject(meta.engine_pins)||!['pob_engine','pob_mcp','luajit'].every(k=>validHex(meta.engine_pins[k],COMMIT))||
     !plainObject(meta.selection)||!plainObject(meta.stats)||
     !Array.isArray(meta.changes)||meta.changes.length<1||meta.changes.length>8)fail('VARIANT_BAD_METADATA');
  let provenance=null;
  if(meta.schema===2){
   try{
    // Validate redacted operations with the existing strict input contract,
    // substituting a harmless placeholder only for already hashed item text.
    const itemOperations=new Set(['equip_item','equip_cluster','equip_nested_cluster','replace_cluster']);
    const operations=meta.changes.map(op=>{
     if(!plainObject(op))fail('VARIANT_BAD_METADATA');
     if(!itemOperations.has(op.type))return op;
     if(Object.hasOwn(op,'item_text')||!validHex(op.item_sha256,DIGEST))fail('VARIANT_BAD_METADATA');
     // Preserve every other key: validateExperiment rejects extras and
     // validates the exact socket, graph token, refund IDs and ordering.
     const {item_sha256,...rest}=op;
     return {...rest,item_text:'Rarity: NORMAL\nSynthetic'};
    });
    validateExperiment(operations);
    provenance=assertMeasurementProvenance(meta);
   }catch{fail('VARIANT_BAD_METADATA');}
  }
  const xml=await readSafe(base+'.xml',MAX_XML_BYTES);
  const digest=createHash('sha256').update(xml).digest('hex');
  if(xml.length!==meta.xml_bytes||digest!==meta.xml_sha256)fail('VARIANT_CHECKSUM_MISMATCH');
  let decoded;
  try{decoded=new TextDecoder('utf-8',{fatal:true}).decode(xml);}
  catch{fail('VARIANT_XML_INVALID');}
  assertPobXml(decoded,'VARIANT_XML_INVALID');
  await assertNoWriter(dir);
  // Whitelist the response: do not echo arbitrary untrusted manifest fields.
  return {
    status:'PRIVATE_VARIANT_CHECKSUM_VERIFIED',id,sha256:digest,bytes:xml.length,
    source_sha256:meta.source_sha256,
    engine_pins:Object.fromEntries(['pob_engine','pob_mcp','luajit'].map(k=>[k,meta.engine_pins[k]])),
    verification:'REIMPORT_VERIFIED_INDEPENDENT_HEADLESS',gui_parity:'UNVERIFIED',
    selection:Object.fromEntries(
      ['active_spec_index','active_item_set_id','main_socket_group','main_active_skill',
       'skill_part','class_id','ascendancy_id','secondary_ascendancy_id']
      .map(k=>[k,Number.isInteger(meta.selection[k])&&meta.selection[k]>=0?meta.selection[k]:null])),
    stats:{life:finiteOrNull(meta.stats.life),dps:finiteOrNull(meta.stats.dps),ehp:finiteOrNull(meta.stats.ehp)},
    change_count:meta.changes.length,
    manifest_schema:meta.schema,provenance_status:meta.schema===2?'MEASUREMENT_PROVENANCE_CONSISTENT':'LEGACY_PROVENANCE_INCOMPLETE',
    ...(provenance?{measurement_runtime:provenance.measurement_runtime,baseline_context:provenance.baseline_context,candidate_context:provenance.candidate_context,baseline_measurements:provenance.baseline_measurements,candidate_measurements:provenance.candidate_measurements,scenario_before:provenance.scenario_before,scenario_after:provenance.scenario_after,changes_sha256:meta.changes_sha256}:{}),
  };
}

export async function listStoredVariants(options){
  try{return await listVariants(options);}
  catch(e){throw normalizeVariantStorageError(e);}
}
async function listVariants({workspaceDir=DEFAULT_VARIANT_WORKSPACE,limit=20}={}){
  if(!Number.isInteger(limit)||limit<1||limit>50)fail('VARIANT_INVALID_LIMIT');
  const dir=await existingVariantDirectory(workspaceDir);
  await assertNoWriter(dir);
  const entries=await boundedVariantEntries(dir);
  if(entries.includes('.write-lock'))fail('VARIANT_STORE_BUSY');
  const xmlIds=new Set(entries.filter(n=>/^variant-[a-f0-9]{32}\.xml$/.test(n)).map(n=>n.slice(8,40)));
  const metaIds=new Set(entries.filter(n=>/^variant-[a-f0-9]{32}\.json$/.test(n)).map(n=>n.slice(8,40)));
  if(xmlIds.size>MAX_VARIANTS||metaIds.size>MAX_VARIANTS)fail('VARIANT_CAPACITY_BREACH');
  if(xmlIds.size!==metaIds.size||[...xmlIds].some(id=>!metaIds.has(id)))fail('VARIANT_INCOMPLETE');
  const ids=[...xmlIds].sort().slice(0,limit);
  const variants=[];
  for(const id of ids)variants.push(await inspectVerifiedVariant(id,{workspaceDir}));
  // Recheck the bounded catalog after reading. An append-only cooperating
  // writer can complete between lock checks; do not return a mixed snapshot.
  await assertNoWriter(dir);
  const finalEntries=await boundedVariantEntries(dir);
  if(finalEntries.includes('.write-lock'))fail('VARIANT_STORE_BUSY');
  await assertNoWriter(dir);
  if(JSON.stringify(entries.sort())!==JSON.stringify(finalEntries.sort()))fail('VARIANT_CATALOG_CHANGED');
  return {status:'PRIVATE_VARIANT_LIST',count:xmlIds.size,limit,variants};
}
