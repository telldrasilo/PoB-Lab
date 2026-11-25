// Private verified-variant artifacts. No public MCP tool or caller-provided path.
// The owner Builds directory is never a storage destination.
import {randomBytes, createHash} from 'node:crypto';
import {mkdir, lstat, readdir, open, readFile, unlink} from 'node:fs/promises';
import {join, resolve, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {assertPobXml, MAX_XML_BYTES} from './guards.mjs';

export const DEFAULT_VARIANT_WORKSPACE=fileURLToPath(new URL('../workspace/',import.meta.url));
const VALID_ID=/^[a-f0-9]{32}$/;
const VALID_SHA=/^[a-f0-9]{64}$/;
const VALID_COMMIT_SHA=/^[a-f0-9]{40}$/;
const MAX_VARIANTS=50;
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
const fail=code=>{throw Error(code);};
const ordinaryDirectory=async location=>{
  const info=await lstat(location);
  if(!info.isDirectory()||info.isSymbolicLink())fail('VARIANT_WORKSPACE_UNSAFE');
  // Inspect every existing ancestor for symlinks/junctions. Windows realpath
  // may canonicalize casing or 8.3 aliases, so string equality is not proof.
  let part=resolve(location);
  while(true){
    const st=await lstat(part);
    if(st.isSymbolicLink())fail('VARIANT_WORKSPACE_UNSAFE');
    const parent=dirname(part);
    if(parent===part)break;
    part=parent;
  }
};
async function folder(root){
  // root is a trusted, application-controlled setting, never an MCP argument.
  await mkdir(root,{recursive:true,mode:0o700});
  await ordinaryDirectory(root);
  const variants=join(root,'variants');
  await mkdir(variants,{mode:0o700}).catch(e=>{if(e.code!=='EEXIST')throw e;});
  await ordinaryDirectory(variants);
  return variants;
}
async function writeExclusive(file,content){
  const handle=await open(file,'wx',0o600);
  let completed=false;
  try{await handle.writeFile(content);await handle.sync();completed=true;}
  finally{
    await handle.close();
    if(!completed)await unlink(file).catch(()=>{});
  }
}
function changeDigest(changes){
  return changes.map(op=>{
    if(op.type==='equip_item')return {type:op.type,slot:op.slot,item_sha256:sha256(Buffer.from(op.item_text,'utf8'))};
    // Strictly allowlisted fields: do not place arbitrary item/modifier text into metadata.
    const fields=['type','slot','index','id','level','active','key','value','groupIndex','gemIndex','quality','nodeId','effectId','addNodes','removeNodes'];
    return Object.fromEntries(fields.filter(k=>Object.hasOwn(op,k)).map(k=>[k,op[k]]));
  });
}
export async function saveVerifiedVariant({verified,sourceSha256,changes,enginePins,workspaceDir=DEFAULT_VARIANT_WORKSPACE,idFactory=()=>randomBytes(16).toString('hex')}){
  // Invoked only from the private Lab path after an independent, fresh-engine verification.
  if(verified?.status!=='MEASURED_PRIVATE_COPY'||
     verified?.export_verification?.status!=='REIMPORT_VERIFIED_INDEPENDENT_HEADLESS'||
     verified?.export_verification?.gui_parity!=='UNVERIFIED'||
     verified?.source_file_unchanged!==true||
     !verified?._internal_variant_context||
     typeof verified?._internal_export_xml!=='string')fail('VARIANT_NOT_VERIFIED');
  if(!VALID_SHA.test(sourceSha256??'')||!Array.isArray(changes)||changes.length<1||changes.length>8)fail('VARIANT_INVALID_PROVENANCE');
  for(const k of ['pob_engine','pob_mcp','luajit'])if(!VALID_COMMIT_SHA.test(enginePins?.[k]??''))fail('VARIANT_UNPINNED_ENGINE');
  const xml=assertPobXml(verified._internal_export_xml,'VARIANT_XML_INVALID');
  const bytes=Buffer.from(xml,'utf8');
  if(bytes.length===0||bytes.length>MAX_XML_BYTES)fail('VARIANT_XML_INVALID');
  const id=idFactory();
  if(typeof id!=='string'||!VALID_ID.test(id))fail('VARIANT_INVALID_ID');
  const root=resolve(workspaceDir),directory=await folder(root);
  const existing=await readdir(directory);
  if(existing.filter(n=>/^variant-[a-f0-9]{32}\.xml$/.test(n)).length>=MAX_VARIANTS)fail('VARIANT_CAPACITY_REACHED');
  const stem='variant-'+id;
  const xmlFile=join(directory,stem+'.xml'),metaFile=join(directory,stem+'.json');
  const metadata={
    schema:1,id,xml_sha256:sha256(bytes),xml_bytes:bytes.length,source_sha256:sourceSha256,
    engine_pins:{...enginePins},
    evidence:'REIMPORT_VERIFIED_INDEPENDENT_HEADLESS',gui_parity:'UNVERIFIED',
    tree_version:verified.tree_version??null,
    scenario:verified.scenario_after??null,
    selection:Object.fromEntries(
      ['active_spec_index','active_item_set_id','main_socket_group','main_active_skill',
       'skill_part','class_id','ascendancy_id','secondary_ascendancy_id']
       .map(k=>[k,Number.isInteger(verified._internal_variant_context[k])&&
          verified._internal_variant_context[k]>=0?verified._internal_variant_context[k]:null])),
    changes:changeDigest(changes),
    stats:{life:verified.candidate?.Life??null,dps:verified.candidate?.TotalDPS??null,ehp:verified.candidate?.TotalEHP??null},
  };
  let xmlCreated=false,metadataCreated=false;
  try{
    await ordinaryDirectory(directory);
    await writeExclusive(xmlFile,bytes);xmlCreated=true;
    const info=await lstat(xmlFile);
    if(!info.isFile()||info.isSymbolicLink()||info.nlink!==1||info.size!==bytes.length||
       sha256(await readFile(xmlFile))!==metadata.xml_sha256)fail('VARIANT_WRITE_MISMATCH');
    await ordinaryDirectory(directory);
    await writeExclusive(metaFile,Buffer.from(JSON.stringify(metadata)+'\n','utf8'));metadataCreated=true;
    return {status:'PRIVATE_VARIANT_STORED',id,sha256:metadata.xml_sha256,bytes:bytes.length,
      verification:metadata.evidence,gui_parity:'UNVERIFIED'};
  }catch(e){
    // Do not leave half-created variants; never unlink an existing collision.
    if(metadataCreated)await unlink(metaFile).catch(()=>{});
    if(xmlCreated)await unlink(xmlFile).catch(()=>{});
    if(e?.code==='EEXIST')fail('VARIANT_COLLISION');
    throw e;
  }
}
