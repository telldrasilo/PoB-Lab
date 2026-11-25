// Internal read-only verification for previously saved private XML variants.
// Never return XML, raw item strings or filesystem paths to callers.
import {createHash} from 'node:crypto';
import {lstat,open,readdir} from 'node:fs/promises';
import {constants} from 'node:fs';
import {join} from 'node:path';
import {TextDecoder} from 'node:util';
import {assertPobXml,MAX_XML_BYTES} from './guards.mjs';
import {existingVariantDirectory,DEFAULT_VARIANT_WORKSPACE} from './variant-store.mjs';

const ID=/^[a-f0-9]{32}$/;
const DIGEST=/^[a-f0-9]{64}$/;
const COMMIT=/^[a-f0-9]{40}$/;
const META_MAX=16384;
const fail=message=>{throw Error(message);};
const same=(a,b)=>a.dev===b.dev&&a.ino===b.ino&&a.size===b.size&&
  a.mtimeMs===b.mtimeMs&&a.ctimeMs===b.ctimeMs;
const allowed=(stat,max)=>stat.isFile()&&!stat.isSymbolicLink()&&stat.nlink===1&&
  stat.size>0&&stat.size<=max;
async function readSafe(file,max){
  let before;
  try{before=await lstat(file);}catch(e){if(e?.code==='ENOENT')fail('VARIANT_INCOMPLETE');throw e;}
  if(!allowed(before,max))fail('VARIANT_FILE_UNSAFE');
  const handle=await open(file,constants.O_RDONLY|(process.platform==='win32'?0:(constants.O_NOFOLLOW??0)));
  try{
    const opened=await handle.stat();
    if(!allowed(opened,max)||!same(before,opened))fail('VARIANT_FILE_CHANGED');
    // A one-byte overflow catches concurrent growth before it is trusted.
    const buf=Buffer.alloc(before.size+1);
    let count=0;
    while(count<buf.length){
      const {bytesRead}=await handle.read(buf,count,buf.length-count,count);
      if(!bytesRead)break;
      count+=bytesRead;
    }
    const after=await handle.stat(),named=await lstat(file);
    if(count!==before.size||!allowed(after,max)||!allowed(named,max)||
       !same(before,after)||!same(opened,after)||!same(after,named))fail('VARIANT_FILE_CHANGED');
    return buf.subarray(0,count);
  }finally{await handle.close();}
}
function finiteOrNull(value){
  if(value===null)return null;
  if(typeof value!=='number'||!Number.isFinite(value))fail('VARIANT_BAD_METADATA');
  return value;
}
export async function inspectVerifiedVariant(id,{workspaceDir=DEFAULT_VARIANT_WORKSPACE}={}){
  if(typeof id!=='string'||!ID.test(id))fail('VARIANT_INVALID_ID');
  const dir=await existingVariantDirectory(workspaceDir);
  try{await lstat(join(dir,'.write-lock'));fail('VARIANT_STORE_BUSY');}
  catch(e){if(e?.code!=='ENOENT')throw e;}
  const base=join(dir,'variant-'+id);
  const metadataBytes=await readSafe(base+'.json',META_MAX);
  let meta;
  try{meta=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(metadataBytes));}
  catch{fail('VARIANT_BAD_METADATA');}
  if(!meta||meta.schema!==1||meta.id!==id||
     !DIGEST.test(meta.xml_sha256??'')||!DIGEST.test(meta.source_sha256??'')||
     !Number.isInteger(meta.xml_bytes)||meta.xml_bytes<=0||meta.xml_bytes>MAX_XML_BYTES||
     meta.evidence!=='REIMPORT_VERIFIED_INDEPENDENT_HEADLESS'||meta.gui_parity!=='UNVERIFIED'||
     !['pob_engine','pob_mcp','luajit'].every(k=>COMMIT.test(meta.engine_pins?.[k]??''))||
     !meta.selection||typeof meta.selection!=='object'||Array.isArray(meta.selection)||
     !meta.stats||typeof meta.stats!=='object')fail('VARIANT_BAD_METADATA');
  const xml=await readSafe(base+'.xml',MAX_XML_BYTES);
  const digest=createHash('sha256').update(xml).digest('hex');
  if(xml.length!==meta.xml_bytes||digest!==meta.xml_sha256)fail('VARIANT_CHECKSUM_MISMATCH');
  let decoded;
  try{decoded=new TextDecoder('utf-8',{fatal:true}).decode(xml);}
  catch{fail('VARIANT_XML_INVALID');}
  assertPobXml(decoded,'VARIANT_XML_INVALID');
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
    change_count:Array.isArray(meta.changes)?meta.changes.length:null,
  };
}

export async function listStoredVariants({workspaceDir=DEFAULT_VARIANT_WORKSPACE,limit=20}={}){
  if(!Number.isInteger(limit)||limit<1||limit>50)fail('VARIANT_INVALID_LIMIT');
  const dir=await existingVariantDirectory(workspaceDir);
  try{await lstat(join(dir,'.write-lock'));fail('VARIANT_STORE_BUSY');}
  catch(e){if(e?.code!=='ENOENT')throw e;}
  const entries=await readdir(dir);
  const xmlIds=new Set(entries.filter(n=>/^variant-[a-f0-9]{32}\.xml$/.test(n)).map(n=>n.slice(8,40)));
  const metaIds=new Set(entries.filter(n=>/^variant-[a-f0-9]{32}\.json$/.test(n)).map(n=>n.slice(8,40)));
  if(xmlIds.size>50||metaIds.size>50)fail('VARIANT_CAPACITY_BREACH');
  if(xmlIds.size!==metaIds.size||[...xmlIds].some(id=>!metaIds.has(id)))fail('VARIANT_INCOMPLETE');
  const ids=[...xmlIds].sort().slice(0,limit);
  const variants=[];
  for(const id of ids)variants.push(await inspectVerifiedVariant(id,{workspaceDir}));
  return {status:'PRIVATE_VARIANT_LIST',count:xmlIds.size,limit,variants};
}
