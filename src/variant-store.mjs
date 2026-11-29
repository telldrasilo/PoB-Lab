// Private verified-variant artifacts. No public MCP tool or caller-provided path.
// The owner Builds directory is never a storage destination.
import {randomBytes, createHash} from 'node:crypto';
import {mkdir, rmdir, lstat, realpath, opendir, open, unlink} from 'node:fs/promises';
import {join, resolve, dirname, basename, relative, isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {assertPobXml, MAX_XML_BYTES} from './guards.mjs';
import {sameFileIdentity,sameFileSnapshot,protectedReadFlags} from './file-identity.mjs';
import {ensurePrivateDirectory,assertPrivateDirectory,assertPrivateFile} from './private-directory.mjs';
import {validateExperiment} from './simulation.mjs';
import {digestObject,privateChanges,measurementProvenance} from './variant-provenance.mjs';

export const DEFAULT_VARIANT_WORKSPACE=fileURLToPath(new URL('../workspace/',import.meta.url));
const VALID_ID=/^[a-f0-9]{32}$/;
const VALID_SHA=/^[a-f0-9]{64}$/;
const VALID_COMMIT_SHA=/^[a-f0-9]{40}$/;
export const MAX_VARIANTS=50;
export const MAX_VARIANT_METADATA_BYTES=16384;
// Count every entry, including unrelated names, before building an in-memory list.
export const MAX_VARIANT_DIRECTORY_ENTRIES=128;
export async function boundedVariantEntries(directory){
  const entries=[];
  const dir=await opendir(directory,{bufferSize:16});
  for await(const entry of dir){
    if(entries.length>=MAX_VARIANT_DIRECTORY_ENTRIES)fail('VARIANT_DIRECTORY_LIMIT');
    entries.push(entry.name);
  }
  return entries;
}
const validHex=(value,pattern)=>typeof value==='string'&&pattern.test(value);
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
const fail=code=>{throw Error(code);};
const abortIfRequested=signal=>{if(signal?.aborted)fail('VARIANT_CANCELLED');};
export function normalizeVariantStorageError(e){
  if(typeof e?.message==='string'&&/^VARIANT_[A-Z_]+$/.test(e.message))return e;
  if(e?.message==='PRIVATE_ACL_UNSAFE')return Error('VARIANT_ACL_UNSAFE',{cause:e.cause});
  if(e?.code==='ENOSPC'||e?.code==='EDQUOT')return Error('VARIANT_STORAGE_FULL');
  if(e?.code==='EACCES'||e?.code==='EPERM')return Error('VARIANT_ACCESS_DENIED');
  if(e?.code==='ABORT_ERR'||e?.name==='AbortError')return Error('VARIANT_CANCELLED');
  return Error('VARIANT_IO_ERROR');
}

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
// Resolve a not-yet-created path via its nearest existing parent; refuse
// every existing linked component BEFORE creating anything beneath it.
async function canonicalFutureDirectory(location){
  let cursor=resolve(location);
  const tail=[];
  while(true){
    try{await lstat(cursor);break;}catch(e){
      if(e.code!=='ENOENT')throw e;
      const parent=dirname(cursor);
      if(parent===cursor)throw e;
      tail.unshift(basename(cursor));cursor=parent;
    }
  }
  await ordinaryDirectory(cursor);
  return join(await realpath(cursor),...tail);
}
const contains=(parent,child)=>{
  const r=relative(parent,child);
  return r===''||(!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+(process.platform==='win32'?'\\':'/')));
};
export async function assertSeparateVariantWorkspace(buildsDir,workspaceDir=DEFAULT_VARIANT_WORKSPACE){
  const builds=await realpath(buildsDir);
  const workspace=await canonicalFutureDirectory(workspaceDir);
  const variants=await canonicalFutureDirectory(join(workspaceDir,'variants'));
  // Never write anywhere in Builds, even with a trusted misconfiguration.
  if(contains(builds,workspace)||contains(workspace,builds)||contains(builds,variants)||contains(variants,builds))
    fail('VARIANT_BUILDS_OVERLAP');
}
// Read-only inspection must never create a workspace or follow linked parents.
export async function existingVariantDirectory(workspaceDir=DEFAULT_VARIANT_WORKSPACE){
  const root=resolve(workspaceDir);
  await ordinaryDirectory(root);
  const variants=join(root,'variants');
  await ordinaryDirectory(variants);
  await assertPrivateDirectory(variants);
  return variants;
}
async function folder(root){
  // Verify existing ancestors before mkdir: recursive mkdir would otherwise
  // follow a linked parent and leave directories in an unrelated location.
  await canonicalFutureDirectory(root);
  await mkdir(root,{recursive:true,mode:0o700});
  await ordinaryDirectory(root);
  const variants=join(root,'variants');
  await canonicalFutureDirectory(variants);
  await ensurePrivateDirectory(variants);
  await ordinaryDirectory(variants);
  return variants;
}
// Rollback only a file whose identity was captured from our exclusive handle.
// This reduces accidental deletion on path replacement, but is not an atomic
// unlink-by-handle primitive against a hostile process on Windows.
async function removeOwnedFile(file,identity){
  try{
    const named=await lstat(file,{bigint:true}).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
    if(!named)return;
    if(!identity||!named.isFile()||named.isSymbolicLink()||named.nlink!==1n||
       !sameFileIdentity(named,identity))fail('VARIANT_ROLLBACK_FAILED');
    await unlink(file);
  }catch{fail('VARIANT_ROLLBACK_FAILED');}
}
async function writeExclusive(file,content,signal){
  abortIfRequested(signal);
  const handle=await open(file,'wx+',0o600);
  let identity;
  try{
    identity=await handle.stat({bigint:true});
    if(!identity.isFile()||identity.nlink!==1n)fail('VARIANT_WRITE_MISMATCH');
    await assertPrivateFile(file); // verify inherited DACL before writing bytes
    await handle.writeFile(content,{signal});
    abortIfRequested(signal);
    await handle.sync();
    abortIfRequested(signal);
    const before=await handle.stat({bigint:true});
    if(!before.isFile()||before.nlink!==1n||before.size!==BigInt(content.length)||!sameFileIdentity(identity,before))fail('VARIANT_WRITE_MISMATCH');
    const data=Buffer.alloc(content.length+1);
    let offset=0;
    while(offset<data.length){
      const {bytesRead}=await handle.read(data,offset,data.length-offset,offset);
      if(!bytesRead)break;
      offset+=bytesRead;
    }
    const after=await handle.stat({bigint:true}),named=await lstat(file,{bigint:true});
    if(offset!==content.length||!data.subarray(0,offset).equals(content)||
       !after.isFile()||after.nlink!==1n||!named.isFile()||named.isSymbolicLink()||named.nlink!==1n||
       !sameFileSnapshot(before,after)||!sameFileSnapshot(after,named))fail('VARIANT_WRITE_MISMATCH');
    abortIfRequested(signal);
    await handle.close();
    return after;
  }catch(e){
    await handle.close().catch(()=>{});
    await removeOwnedFile(file,identity);
    throw e;
  }
}
// Reopen the completed artifact under the cooperative writer lock. Its
// identity and bytes must still match the snapshot from exclusive creation.
// This is a sequential integrity check, not atomic two-file publication
// against a hostile process with write access to the private workspace.
async function verifyCompletedFile(file,content,expected,signal){
  abortIfRequested(signal);
  const safe=st=>st.isFile()&&!st.isSymbolicLink()&&st.nlink===1n&&
    st.size===BigInt(content.length)&&sameFileSnapshot(st,expected);
  if(!safe(await lstat(file,{bigint:true})))fail('VARIANT_WRITE_MISMATCH');
  await assertPrivateFile(file);
  const handle=await open(file,protectedReadFlags());
  try{
    if(!safe(await handle.stat({bigint:true})))fail('VARIANT_WRITE_MISMATCH');
    const data=Buffer.alloc(content.length+1);
    let offset=0;
    while(offset<data.length){
      const {bytesRead}=await handle.read(data,offset,data.length-offset,offset);
      if(!bytesRead)break;
      offset+=bytesRead;
    }
    if(offset!==content.length||!data.subarray(0,offset).equals(content)||
       !safe(await handle.stat({bigint:true}))||!safe(await lstat(file,{bigint:true})))
      fail('VARIANT_WRITE_MISMATCH');
    abortIfRequested(signal);
  }finally{await handle.close();}
}
const scalar=v=>typeof v==='number'&&Number.isFinite(v)?v:null;
const safeMetrics=stats=>({
  life:scalar(stats?.Life),dps:scalar(stats?.TotalDPS),ehp:scalar(stats?.TotalEHP)
});
export async function saveVerifiedVariant(args){
  try{return await persistVerifiedVariant(args);}
  catch(e){throw normalizeVariantStorageError(e);}
}
async function persistVerifiedVariant({verified,sourceSha256,changes,enginePins,workspaceDir=DEFAULT_VARIANT_WORKSPACE,idFactory=()=>randomBytes(16).toString('hex'),signal}){
  if(signal!==undefined&&signal!==null&&!(signal instanceof AbortSignal))fail('VARIANT_INVALID_SIGNAL');
  abortIfRequested(signal);
  // Invoked only from the private Lab path after an independent, fresh-engine verification.
  if(verified?.status!=='MEASURED_PRIVATE_COPY'||
     verified?.export_verification?.status!=='REIMPORT_VERIFIED_INDEPENDENT_HEADLESS'||
     verified?.export_verification?.gui_parity!=='UNVERIFIED'||
     verified?.source_file_unchanged!==true||
     !verified?._internal_variant_context||
     typeof verified?._internal_export_xml!=='string')fail('VARIANT_NOT_VERIFIED');
  if(!validHex(sourceSha256,VALID_SHA)||!Array.isArray(changes)||changes.length<1||changes.length>8)fail('VARIANT_INVALID_PROVENANCE');
  for(const k of ['pob_engine','pob_mcp','luajit'])if(!validHex(enginePins?.[k],VALID_COMMIT_SHA))fail('VARIANT_UNPINNED_ENGINE');
  // Do not persist or return arbitrary additional pin properties.
  enginePins=Object.fromEntries(['pob_engine','pob_mcp','luajit'].map(k=>[k,enginePins[k]]));
  if(verified.source_sha256!==sourceSha256||verified._internal_source_sha256!==sourceSha256)fail('VARIANT_INVALID_PROVENANCE');
  try{validateExperiment(changes);}catch{fail('VARIANT_INVALID_PROVENANCE');}
  const recordedChanges=structuredClone(privateChanges(changes));
  const changesSha=digestObject(recordedChanges);
  if(verified._internal_changes_sha256!==changesSha)fail('VARIANT_INVALID_PROVENANCE');
  const provenance=measurementProvenance(verified,enginePins);
  const xml=assertPobXml(verified._internal_export_xml,'VARIANT_XML_INVALID');
  const bytes=Buffer.from(xml,'utf8');
  if(bytes.length===0||bytes.length>MAX_XML_BYTES)fail('VARIANT_XML_INVALID');
  const id=idFactory();
  if(typeof id!=='string'||!VALID_ID.test(id))fail('VARIANT_INVALID_ID');
  const metadata={
    schema:2,id,xml_sha256:sha256(bytes),xml_bytes:bytes.length,source_sha256:sourceSha256,
    engine_pins:{...enginePins},
    evidence:'REIMPORT_VERIFIED_INDEPENDENT_HEADLESS',gui_parity:'UNVERIFIED',
    tree_version:provenance.candidate_context.tree_version,
    ...provenance,
    scenario:provenance.scenario_after,
    changes:recordedChanges,changes_sha256:changesSha,
    stats:safeMetrics(provenance.candidate_measurements),
    baseline_stats:safeMetrics(provenance.baseline_measurements),
    candidate_stats:safeMetrics(provenance.candidate_measurements),
    observed_numeric_change:verified.observed_numeric_change===true,
    warnings:['GUI_PARITY_UNVERIFIED'],
  };
  metadata.manifest_sha256=digestObject(metadata);
  const metadataBytes=Buffer.from(JSON.stringify(metadata)+'\n','utf8');
  if(metadataBytes.length>MAX_VARIANT_METADATA_BYTES)fail('VARIANT_METADATA_TOO_LARGE');
  const root=resolve(workspaceDir),directory=await folder(root);
  // Cooperative cross-process lock: bound the quota check plus both writes.
  // Do not spin, wait indefinitely, or remove a lock left by another process.
  const lock=join(directory,'.write-lock');
  await ordinaryDirectory(directory);
  try{await mkdir(lock,{mode:0o700});}catch(e){
    if(e?.code==='EEXIST')fail('VARIANT_STORE_BUSY');
    throw e;
  }
  let quarantine=false;
  try{
    abortIfRequested(signal);
    return await persistUnderLock({directory,id,bytes,sourceSha256,enginePins,metadata,metadataBytes,signal});
  }catch(e){
    quarantine=e?.message==='VARIANT_ROLLBACK_FAILED';
    throw e;
  }finally{
    // Keep the store blocked after uncertain cleanup; manual recovery only.
    // Non-recursive removal; never remove a nonempty lock.
    if(!quarantine){
      try{await rmdir(lock);}catch{fail('VARIANT_LOCK_RELEASE_FAILED');}
    }
  }
}
async function persistUnderLock({directory,id,bytes,sourceSha256,enginePins,metadata,metadataBytes,signal}){
  abortIfRequested(signal);
  const existing=await boundedVariantEntries(directory);
  const xmlIds=new Set(existing.filter(n=>/^variant-[a-f0-9]{32}\.xml$/.test(n)).map(n=>n.slice(8,40)));
  const metaIds=new Set(existing.filter(n=>/^variant-[a-f0-9]{32}\.json$/.test(n)).map(n=>n.slice(8,40)));
  // Check both namespaces under the writer lock. Do not extend a damaged
  // catalog after interrupted writes or incomplete offline recovery.
  if(xmlIds.size>=MAX_VARIANTS||metaIds.size>=MAX_VARIANTS)fail('VARIANT_CAPACITY_REACHED');
  if(xmlIds.has(id)||metaIds.has(id))fail('VARIANT_COLLISION');
  if(xmlIds.size!==metaIds.size||[...xmlIds].some(existingId=>!metaIds.has(existingId)))fail('VARIANT_INCOMPLETE');
  const stem='variant-'+id;
  const xmlFile=join(directory,stem+'.xml'),metaFile=join(directory,stem+'.json');
  // The lock is already present in existing; reserve room for both new entries.
  if(existing.length+2>MAX_VARIANT_DIRECTORY_ENTRIES)fail('VARIANT_DIRECTORY_LIMIT');
  let xmlIdentity,metadataIdentity;
  try{
    await ordinaryDirectory(directory);
    await assertPrivateDirectory(directory);
    xmlIdentity=await writeExclusive(xmlFile,bytes,signal);
    abortIfRequested(signal);
    await ordinaryDirectory(directory);
    await assertPrivateDirectory(directory);
    metadataIdentity=await writeExclusive(metaFile,metadataBytes,signal);
    // The XML could have changed during the manifest write. Do not report
    // storage success until both finished artifacts pass bounded readback.
    await ordinaryDirectory(directory);
    await verifyCompletedFile(xmlFile,bytes,xmlIdentity,signal);
    await verifyCompletedFile(metaFile,metadataBytes,metadataIdentity,signal);
    if(!sameFileSnapshot(xmlIdentity,await lstat(xmlFile,{bigint:true})))fail('VARIANT_WRITE_MISMATCH');
    abortIfRequested(signal);
    return {status:'PRIVATE_VARIANT_STORED',id,sha256:metadata.xml_sha256,bytes:bytes.length,
      verification:metadata.evidence,gui_parity:'UNVERIFIED',
      source_sha256:sourceSha256,engine_pins:{...enginePins},summary:metadata.stats};
  }catch(e){
    // Attempt both cleanups even when one fails. Never unlink a collision.
    let rollbackFailed=e?.message==='VARIANT_ROLLBACK_FAILED';
    for(const [file,identity] of [[metaFile,metadataIdentity],[xmlFile,xmlIdentity]]){
      if(identity)try{await removeOwnedFile(file,identity);}catch{rollbackFailed=true;}
    }
    if(rollbackFailed)fail('VARIANT_ROLLBACK_FAILED');
    if(e?.code==='EEXIST')fail('VARIANT_COLLISION');
    throw e;
  }
}
