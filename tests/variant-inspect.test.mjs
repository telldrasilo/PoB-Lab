import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile,readdir,mkdir,unlink,symlink,link,open} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {saveVerifiedVariant} from '../src/variant-store.mjs';
import {inspectVerifiedVariant,listStoredVariants} from '../src/variant-inspect.mjs';
import {withProvenance} from './variant-fixture.mjs';
import {digestObject} from '../src/variant-provenance.mjs';

const id='a'.repeat(32), sha='b'.repeat(64),pin='c'.repeat(40);
const xml='<PathOfBuilding><Build /></PathOfBuilding>';
const pins={pob_engine:pin,pob_mcp:pin,luajit:pin};
const itemChanges=[{type:'equip_item',slot:'Helmet',item_text:'Rarity: RARE\nSECRET-SYNTHETIC-GEAR'}];
const verified=(changes=itemChanges)=>withProvenance({
 status:'MEASURED_PRIVATE_COPY',source_file_unchanged:true,
 export_verification:{status:'REIMPORT_VERIFIED_INDEPENDENT_HEADLESS',gui_parity:'UNVERIFIED'},
 _internal_export_xml:xml,_internal_variant_context:{
 active_spec_index:1,active_item_set_id:2,main_socket_group:3,main_active_skill:1,
 class_id:3,ascendancy_id:1,secondary_ascendancy_id:0},
 candidate:{Life:4999,TotalDPS:1e7,TotalEHP:33000},
},sha,pins,changes);
async function create(root){
 return saveVerifiedVariant({workspaceDir:root,idFactory:()=>id,verified:verified(),
  sourceSha256:sha,enginePins:{pob_engine:pin,pob_mcp:pin,luajit:pin},
  changes:itemChanges});
}
const file=(root,ext)=>join(root,'variants','variant-'+id+'.'+ext);

test('readback verifies XML digest and returns only allowlisted metadata',async()=>{
 const root=await mkdtemp(join(tmpdir(),'variant-lookup-'));
 try{
  const saved=await create(root),result=await inspectVerifiedVariant(id,{workspaceDir:root});
  assert.equal(result.status,'PRIVATE_VARIANT_CHECKSUM_VERIFIED');
  assert.equal(result.sha256,saved.sha256);
  assert.equal(result.bytes,Buffer.byteLength(xml));
  assert.equal(result.stats.life,4999);
  assert.equal(result.selection.active_item_set_id,2);
  assert.equal(result.change_count,1);
  assert.equal(result.manifest_schema,2);assert.equal(result.provenance_status,'MEASUREMENT_PROVENANCE_CONSISTENT');
  assert.equal(result.baseline_measurements.Life,3900);assert.equal(result.candidate_measurements.Life,4999);
  assert.equal(result.gui_parity,'UNVERIFIED');
  assert.equal(result.engine_pins.pob_engine,pin);
  const serialized=JSON.stringify(result);
  for(const secret of ['PathOfBuilding','SECRET-SYNTHETIC-GEAR','variants/','variant-'+id+'.xml'])
   assert.ok(!serialized.includes(secret),'No raw XML, item text or file paths in result');
 }finally{await rm(root,{recursive:true,force:true});}
});

test('bad ids, missing variants and incomplete pairs fail closed',async()=>{
 const root=await mkdtemp(join(tmpdir(),'variant-missing-'));
 try{
  for(const bad of ['../Builds','A'.repeat(32),'a'.repeat(31),'a'.repeat(33),'a.xml',null])
   await assert.rejects(inspectVerifiedVariant(bad,{workspaceDir:root}),/VARIANT_INVALID_ID/);
  await assert.rejects(inspectVerifiedVariant(id,{workspaceDir:root}));
  assert.deepEqual(await readdir(root),[],'Read-only inspect must not create workspace');
  await create(root);
  await unlink(file(root,'json'));
  await assert.rejects(inspectVerifiedVariant(id,{workspaceDir:root}),/VARIANT_INCOMPLETE/);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('XML tamper, metadata tamper and oversized metadata are rejected',async()=>{
 const root=await mkdtemp(join(tmpdir(),'variant-tamper-'));
 try{
  await create(root);
  await writeFile(file(root,'xml'),xml.replace('Build','Builx'),'utf8');
  await assert.rejects(inspectVerifiedVariant(id,{workspaceDir:root}),/VARIANT_CHECKSUM_MISMATCH/);
  await writeFile(file(root,'xml'),xml,'utf8');
  let meta=JSON.parse(await readFile(file(root,'json'),'utf8'));
  meta.source_sha256='INVALID';await writeFile(file(root,'json'),JSON.stringify(meta));
  await assert.rejects(inspectVerifiedVariant(id,{workspaceDir:root}),/VARIANT_BAD_METADATA/);
  await writeFile(file(root,'json'),'{not-json');
  await assert.rejects(inspectVerifiedVariant(id,{workspaceDir:root}),/VARIANT_BAD_METADATA/);
  await writeFile(file(root,'json'),'x'.repeat(16385));
  await assert.rejects(inspectVerifiedVariant(id,{workspaceDir:root}),/VARIANT_FILE_UNSAFE/);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('XML symlink/hardlink and active/stale writer lock rejected without modification',async()=>{
 const root=await mkdtemp(join(tmpdir(),'variant-linked-'));
 try{
  await create(root);
  const dest=file(root,'xml'),alias=join(root,'alias.xml');
  await link(dest,alias);
  await assert.rejects(inspectVerifiedVariant(id,{workspaceDir:root}),/VARIANT_FILE_UNSAFE/);
  await unlink(alias);
  await unlink(dest);await symlink(join(root,'untrusted.xml'),dest,'file');
  await assert.rejects(inspectVerifiedVariant(id,{workspaceDir:root}),/VARIANT_FILE_UNSAFE/);
  await unlink(dest);await writeFile(dest,xml,'utf8');
  const lock=join(root,'variants','.write-lock');await mkdir(lock);
  await assert.rejects(inspectVerifiedVariant(id,{workspaceDir:root}),/VARIANT_STORE_BUSY/);
  assert.ok((await readdir(join(root,'variants'))).includes('.write-lock'));
 }finally{await rm(root,{recursive:true,force:true});}
});

test('read-only retrieval refuses linked ancestor and does not traverse it',async()=>{
 const root=await mkdtemp(join(tmpdir(),'variant-lookup-links-'));
 try{
  const target=join(root,'target');await create(target);
  const alias=join(root,'alias');await symlink(target,alias,'dir');
  await assert.rejects(inspectVerifiedVariant(id,{workspaceDir:alias}),/VARIANT_WORKSPACE_UNSAFE/);
  assert.ok((await readdir(join(target,'variants'))).includes('variant-'+id+'.xml'));
 }finally{await rm(root,{recursive:true,force:true});}
});

test('private list returns bounded checksum-checked summaries and rejects orphan pairs',async()=>{
 const root=await mkdtemp(join(tmpdir(),'variant-list-'));
 try{
  for(const bad of [0,51,1.5,'20',null])
   await assert.rejects(listStoredVariants({workspaceDir:root,limit:bad}),/VARIANT_INVALID_LIMIT/);
  await create(root);
  const listed=await listStoredVariants({workspaceDir:root,limit:1});
  assert.equal(listed.status,'PRIVATE_VARIANT_LIST');
  assert.equal(listed.count,1);
  assert.deepEqual(listed.variants.map(v=>v.id),[id]);
  assert.equal(listed.variants[0].status,'PRIVATE_VARIANT_CHECKSUM_VERIFIED');
  assert.ok(!JSON.stringify(listed).includes(xml));
  await writeFile(join(root,'variants','variant-'+ 'd'.repeat(32) +'.xml'),xml);
  await assert.rejects(listStoredVariants({workspaceDir:root}),/VARIANT_INCOMPLETE/);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('private listing refuses tampered XML even though metadata exists',async()=>{
 const root=await mkdtemp(join(tmpdir(),'variant-list-tamper-'));
 try{
  await create(root);
  await writeFile(file(root,'xml'),xml.replace('Build','Builx'));
  await assert.rejects(listStoredVariants({workspaceDir:root}),/VARIANT_CHECKSUM_MISMATCH/);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('manifest provenance must be scalar hex and bounded operation count',async()=>{
 const root=await mkdtemp(join(tmpdir(),'variant-metadata-types-'));
 try{
  await create(root);
  const original=JSON.parse(await readFile(file(root,'json'),'utf8'));
  for(const mutate of [
   m=>{m.source_sha256=[sha];},
   m=>{m.xml_sha256=[m.xml_sha256];},
   m=>{m.engine_pins.pob_engine=[pin];},
   m=>{m.changes=[];},
   m=>{m.changes=Array(9).fill({type:'set_level'});},
   m=>{m.stats=[];}
  ]){
   const m=structuredClone(original);mutate(m);
   await writeFile(file(root,'json'),JSON.stringify(m));
   await assert.rejects(inspectVerifiedVariant(id,{workspaceDir:root}),e=>e.message==='VARIANT_BAD_METADATA');
  }
  await writeFile(file(root,'json'),JSON.stringify(original));
  assert.equal((await inspectVerifiedVariant(id,{workspaceDir:root})).source_sha256,sha);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('writer and listing stop at directory entry budget even for unrelated names',async()=>{
 const root=await mkdtemp(join(tmpdir(),'variant-dir-limit-'));
 try{
  await create(root);
  const dir=join(root,'variants');
  const names=Array.from({length:127},(_,n)=>'unrelated-'+n);
  for(const n of names)await writeFile(join(dir,n),'keep',{flag:'wx'});
  const before=(await readdir(dir)).sort();
  await assert.rejects(listStoredVariants({workspaceDir:root,limit:1}),/VARIANT_DIRECTORY_LIMIT/);
  await assert.rejects(create(root),/VARIANT_DIRECTORY_LIMIT/);
  assert.deepEqual((await readdir(dir)).sort(),before);
  assert.equal((await inspectVerifiedVariant(id,{workspaceDir:root})).status,'PRIVATE_VARIANT_CHECKSUM_VERIFIED');
 }finally{await rm(root,{recursive:true,force:true});}
});

test('writer rejects coercible provenance and excludes unexpected engine pin properties',async()=>{
 const root=await mkdtemp(join(tmpdir(),'variant-pin-types-'));
 try{
  const args={workspaceDir:root,idFactory:()=>id,verified:verified([{type:'set_level',level:90}]),sourceSha256:sha,
   enginePins:{pob_engine:pin,pob_mcp:pin,luajit:pin},changes:[{type:'set_level',level:90}]};
  await assert.rejects(saveVerifiedVariant({...args,sourceSha256:[sha]}),/VARIANT_INVALID_PROVENANCE/);
  await assert.rejects(saveVerifiedVariant({...args,enginePins:{...args.enginePins,pob_engine:[pin]}}),/VARIANT_UNPINNED_ENGINE/);
  assert.deepEqual(await readdir(root),[]);
  const result=await saveVerifiedVariant({...args,enginePins:{...args.enginePins,extra:'PRIVATE-EXTRA'}});
  const metadata=JSON.parse(await readFile(file(root,'json'),'utf8'));
  assert.deepEqual(result.engine_pins,args.enginePins);
  assert.deepEqual(metadata.engine_pins,args.enginePins);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('schema 2 rejects inconsistent/tampered provenance; legacy explicitly incomplete',async()=>{
 const root=await mkdtemp(join(tmpdir(),'pob-manifest-v2-'));
 try{
  await create(root);
  const original=JSON.parse(await readFile(file(root,'json'),'utf8'));
  for(const mutate of [
    m=>{m.stats.life+=1;},m=>{m.baseline_measurements.Life+=1;},
    m=>{m.scenario_after.conditionLeeching=true;},m=>{m.changes[0].slot='Belt';},
    m=>{m.candidate_context.skill_part=2;},m=>{m.measurement_runtime.declared_pins.luajit='f'.repeat(40);},
    m=>{m.candidate_context.config_sha256='f'.repeat(64);}
  ]){
   const m=structuredClone(original);mutate(m);
   await writeFile(file(root,'json'),JSON.stringify(m));
   await assert.rejects(inspectVerifiedVariant(id,{workspaceDir:root}),/VARIANT_BAD_METADATA/);
  }
  const inconsistent=structuredClone(original);inconsistent.stats.life++;
  delete inconsistent.manifest_sha256;inconsistent.manifest_sha256=digestObject(inconsistent);
  await writeFile(file(root,'json'),JSON.stringify(inconsistent));
  await assert.rejects(inspectVerifiedVariant(id,{workspaceDir:root}),/VARIANT_BAD_METADATA/);
  const invalid=structuredClone(original);
  invalid.changes=[{type:'save_build',path:'private'}];
  invalid.changes_sha256=digestObject(invalid.changes);delete invalid.manifest_sha256;
  invalid.manifest_sha256=digestObject(invalid);
  await writeFile(file(root,'json'),JSON.stringify(invalid));
  await assert.rejects(inspectVerifiedVariant(id,{workspaceDir:root}),/VARIANT_BAD_METADATA/);
  const legacy=structuredClone(original);legacy.schema=1;
  for(const k of ['measurement_runtime','baseline_context','candidate_context','baseline_measurements','candidate_measurements','changes_sha256','manifest_sha256'])delete legacy[k];
  await writeFile(file(root,'json'),JSON.stringify(legacy));
  const result=await inspectVerifiedVariant(id,{workspaceDir:root});
  assert.equal(result.manifest_schema,1);assert.equal(result.provenance_status,'LEGACY_PROVENANCE_INCOMPLETE');
  assert.equal(result.stats.life,4999);assert.equal(Object.hasOwn(result,'measurement_runtime'),false);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('reader rejects a writer lock that appears during a bounded read',async()=>{
 const root=await mkdtemp(join(tmpdir(),'variant-reader-race-'));
 try{
  await create(root);
  const handle=await open(file(root,'xml'),'r'),proto=Object.getPrototypeOf(handle);
  await handle.close();
  const original=proto.read,lock=join(root,'variants','.write-lock');
  try{
   let armed=true;
   proto.read=async function(...args){
    if(armed){armed=false;await mkdir(lock);}
    return original.apply(this,args);
   };
   await assert.rejects(inspectVerifiedVariant(id,{workspaceDir:root}),/^Error: VARIANT_STORE_BUSY$/);
   assert.equal(armed,false);
  }finally{proto.read=original;}
  assert.ok((await readdir(join(root,'variants'))).includes('.write-lock'));
  assert.equal(await readFile(file(root,'xml'),'utf8'),xml);
 }finally{await rm(root,{recursive:true,force:true});}
});
test('list rejects a completed cooperating writer during enumeration, then accepts a fresh coherent catalog',async()=>{
 const root=await mkdtemp(join(tmpdir(),'variant-catalog-race-')),nextId='d'.repeat(32);
 try{
  await create(root);
  const handle=await open(file(root,'xml'),'r'),proto=Object.getPrototypeOf(handle);
  await handle.close();
  const original=proto.read;
  try{
   let armed=true;
   proto.read=async function(...args){
    if(armed){
     armed=false;
     await saveVerifiedVariant({workspaceDir:root,idFactory:()=>nextId,verified:verified(),sourceSha256:sha,enginePins:pins,changes:itemChanges});
    }
    return original.apply(this,args);
   };
   await assert.rejects(listStoredVariants({workspaceDir:root}),/^Error: VARIANT_CATALOG_CHANGED$/);
   assert.equal(armed,false);
  }finally{proto.read=original;}
  const fresh=await listStoredVariants({workspaceDir:root});
  assert.equal(fresh.count,2);
  assert.deepEqual(fresh.variants.map(v=>v.id),[id,nextId]);
  assert.equal(await readFile(file(root,'xml'),'utf8'),xml);
  assert.ok(!(await readdir(join(root,'variants'))).includes('.write-lock'));
 }finally{await rm(root,{recursive:true,force:true});}
});


test('schema 2 reads every redacted cluster item operation and rejects malformed manifests',async()=>{
 const root=await mkdtemp(join(tmpdir(),'variant-cluster-'));
 const item_text='Rarity: RARE\nSECRET-SYNTHETIC-CLUSTER';
 const graph_sha256='d'.repeat(64);
 const cases=[
  [{type:'equip_cluster',socketNodeId:123,item_text}],
  [{type:'equip_nested_cluster',parentSocketNodeId:123,socketNodeId:65536,graph_sha256,item_text}],
  [{type:'replace_cluster',socketNodeId:123,graph_sha256,refundNodeIds:[65536,65537],item_text}],
  [...itemChanges,{type:'equip_cluster',socketNodeId:123,item_text}]
 ];
 try{
  for(let i=0;i<cases.length;i++){
   const changes=cases[i],variantId=String(i+1).repeat(32);
   const saved=await saveVerifiedVariant({workspaceDir:root,idFactory:()=>variantId,verified:verified(changes),sourceSha256:sha,enginePins:pins,changes});
   const manifest=join(root,'variants','variant-'+variantId+'.json');
   const raw=await readFile(manifest,'utf8'),original=JSON.parse(raw),op=original.changes.at(-1);
   assert.match(op.item_sha256,/^[a-f0-9]{64}$/);
   assert.ok(!raw.includes('SECRET-SYNTHETIC')&&!Object.hasOwn(op,'item_text'));
   const result=await inspectVerifiedVariant(variantId,{workspaceDir:root});
   assert.equal(result.sha256,saved.sha256);
   assert.equal(result.change_count,changes.length);
   assert.equal(result.provenance_status,'MEASUREMENT_PROVENANCE_CONSISTENT');
   for(const mutate of [
    o=>{delete o.item_sha256;},o=>{o.item_sha256='bad';},
    o=>{o.item_text='Rarity: NORMAL\\nSynthetic';},o=>{o.extra='unexpected';},
    o=>{o.socketNodeId=0;},
    ...(op.graph_sha256?[o=>{o.graph_sha256='bad';}]:[]),
    ...(op.refundNodeIds?[o=>{o.refundNodeIds=[65536,65536];}]:[])
   ]){
    const invalid=structuredClone(original);mutate(invalid.changes.at(-1));
    invalid.changes_sha256=digestObject(invalid.changes);delete invalid.manifest_sha256;
    invalid.manifest_sha256=digestObject(invalid);
    await writeFile(manifest,JSON.stringify(invalid));
    await assert.rejects(inspectVerifiedVariant(variantId,{workspaceDir:root}),/VARIANT_BAD_METADATA/);
   }
   await writeFile(manifest,raw);
  }
  const listed=await listStoredVariants({workspaceDir:root});
  assert.equal(listed.count,cases.length);
  assert.equal(listed.variants.length,cases.length);
 }finally{await rm(root,{recursive:true,force:true});}
});
