import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,readdir,writeFile,mkdir,symlink,stat,open,rmdir} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {inspectVerifiedVariant,listStoredVariants} from '../src/variant-inspect.mjs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {saveVerifiedVariant,assertSeparateVariantWorkspace,normalizeVariantStorageError} from '../src/variant-store.mjs';
import {Lab} from '../src/lab.mjs';
import {ensurePrivateDirectory} from '../src/private-directory.mjs';
import {withProvenance} from './variant-fixture.mjs';

const enginePins=Object.fromEntries(['pob_engine','pob_mcp','luajit'].map(k=>[k,'a'.repeat(40)]));
const sourceSha256='b'.repeat(64),id='c'.repeat(32);
const verified=()=>withProvenance({status:'MEASURED_PRIVATE_COPY',export_verification:{status:'REIMPORT_VERIFIED_INDEPENDENT_HEADLESS',gui_parity:'UNVERIFIED'},source_file_unchanged:true,_internal_export_xml:'<PathOfBuilding><Build /></PathOfBuilding>',tree_version:'3_30',_internal_variant_context:{active_spec_index:1,active_item_set_id:2,main_socket_group:3,main_active_skill:1,class_id:3,ascendancy_id:1,secondary_ascendancy_id:0},candidate:{Life:4000,TotalDPS:1e6}},sourceSha256,enginePins,changes);
const changes=[{type:'equip_item',slot:'Belt',item_text:'Rarity: RARE\nSECRET-SYNTHETIC-ITEM'}, {type:'set_level',level:90}];
async function run(root,extra={}){return saveVerifiedVariant({verified:verified(),sourceSha256,enginePins,changes,workspaceDir:root,idFactory:()=>id,...extra});}

test('verified private candidate saved exclusively with digest and redacted metadata',async()=>{
 const root=await mkdtemp(join(tmpdir(),'pob-store-'));
 try{
   const a=await run(root);assert.equal(a.status,'PRIVATE_VARIANT_STORED');assert.equal(a.id,id);
   assert.ok(!JSON.stringify(a).includes('PathOfBuilding'));
   const dest=join(root,'variants');const names=await readdir(dest);
   assert.deepEqual(names.sort(),['variant-'+id+'.json','variant-'+id+'.xml']);
   const raw=await readFile(join(dest,'variant-'+id+'.xml'));
   const metadata=JSON.parse(await readFile(join(dest,'variant-'+id+'.json'),'utf8'));
   assert.equal(raw.toString(),verified()._internal_export_xml);
   assert.equal(a.sha256,metadata.xml_sha256);
   assert.equal(metadata.source_sha256,sourceSha256);
   assert.equal(metadata.evidence,'REIMPORT_VERIFIED_INDEPENDENT_HEADLESS');
   assert.equal(a.summary.life,4000);
   assert.equal(a.source_sha256,sourceSha256);
   assert.equal(a.engine_pins.pob_engine,enginePins.pob_engine);
   assert.equal(metadata.candidate_stats.life,4000);
   assert.equal(metadata.baseline_stats.life,3900);
   assert.equal(metadata.schema,2);
   assert.equal(metadata.baseline_measurements.Life,3900);
   assert.equal(metadata.scenario_before.conditionLeeching,true);
   assert.equal(metadata.scenario_after.conditionLeeching,false);
   assert.equal(metadata.measurement_runtime.gateway_measurement_sha256,'3'.repeat(64));
   assert.deepEqual(metadata.warnings,['GUI_PARITY_UNVERIFIED']);
   assert.ok(!JSON.stringify(metadata).includes('SECRET-SYNTHETIC-ITEM'));
   assert.equal(metadata.selection.active_spec_index,1);
   assert.equal(metadata.selection.active_item_set_id,2);
   assert.equal(metadata.selection.main_socket_group,3);
   assert.equal(metadata.changes[0].item_sha256.length,64);
   assert.ok(!JSON.stringify(metadata).includes('SECRET-SYNTHETIC-ITEM'));
   assert.ok((await stat(join(dest,'variant-'+id+'.xml'))).isFile());
   await assert.rejects(run(root),/VARIANT_COLLISION/);
   assert.equal((await readFile(join(dest,'variant-'+id+'.xml'))).toString(),raw.toString());
 }finally{await rm(root,{recursive:true,force:true});}
});

test('unverified, malformed XML and bad provenance do not create files',async()=>{
 const root=await mkdtemp(join(tmpdir(),'pob-store-bad-'));
 try{
   for(const bad of [{status:'FAKE'}, {...verified(),export_verification:{status:'REIMPORT_VERIFIED_HEADLESS',gui_parity:'UNVERIFIED'}}, {...verified(),source_file_unchanged:false}]){
     await assert.rejects(run(root,{verified:bad}),/VARIANT_NOT_VERIFIED/);
   }
   await assert.rejects(run(root,{sourceSha256:'invalid'}),/VARIANT_INVALID_PROVENANCE/);
   await assert.rejects(run(root,{enginePins:{...enginePins,luajit:'invalid'}}),/VARIANT_UNPINNED_ENGINE/);
   await assert.rejects(run(root,{verified:{...verified(),_internal_export_xml:'<!DOCTYPE foo><PathOfBuilding />'}}),/VARIANT_XML_INVALID/);
   assert.deepEqual(await readdir(root),[]);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('refuse linked workspace and existing manifest; no overwrites or orphan files',async()=>{
 const root=await mkdtemp(join(tmpdir(),'pob-store-links-'));
 try{
   const redirect=join(root,'redirect');await mkdir(redirect);
   const linked=join(root,'linked');await symlink(redirect,linked,'dir');
   await assert.rejects(run(linked),/VARIANT_WORKSPACE_UNSAFE/);
   const dest=join(root,'variants');await ensurePrivateDirectory(dest);
   const manifest=join(dest,'variant-'+id+'.json');await writeFile(manifest,'EXISTING');
   await assert.rejects(run(root),/VARIANT_COLLISION/);
   assert.equal(await readFile(manifest,'utf8'),'EXISTING');
   assert.deepEqual((await readdir(dest)).sort(),['variant-'+id+'.json']);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('private persistence requires both feature gates and has no new MCP method',async()=>{
 const lab=new Lab({experimentsEnabled:true,privateVariantsEnabled:false});
 await assert.rejects(lab.saveCandidateVariant('Test.xml',[{type:'set_level',level:90}]),/PRIVATE_VARIANTS_DISABLED/);
 await assert.rejects(lab.inspectStoredCandidate('a'.repeat(32)),/PRIVATE_VARIANTS_DISABLED/);
 await assert.rejects(lab.listStoredCandidates(5),/PRIVATE_VARIANTS_DISABLED/);
 const {tools}=await import('../src/server.mjs');
 assert.equal(tools.some(x=>/variant|export|save/.test(x.name)),false);
});

test('exclusive creation prevents concurrent writes of the same generated id',async()=>{
 const root=await mkdtemp(join(tmpdir(),'pob-store-race-'));
 try{
   const results=await Promise.allSettled([run(root),run(root)]);
   assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
   assert.equal(results.filter(r=>r.status==='rejected'&&['VARIANT_COLLISION','VARIANT_STORE_BUSY'].includes(r.reason?.message)).length,1);
   await assert.rejects(run(root),/VARIANT_COLLISION/);
   assert.deepEqual((await readdir(join(root,'variants'))).sort(),['variant-'+id+'.json','variant-'+id+'.xml']);
 }finally{await rm(root,{recursive:true,force:true});}
});
test('variant ids are generated-only, fixed-length lowercase hex',async()=>{
 const root=await mkdtemp(join(tmpdir(),'pob-store-id-'));
 try{
   for(const bad of ['../../Builds/original.xml','F'.repeat(32),'0'.repeat(31),'0'.repeat(33)]){
     await assert.rejects(run(root,{idFactory:()=>bad}),/VARIANT_INVALID_ID/);
   }
   assert.deepEqual(await readdir(root),[]);
 }finally{await rm(root,{recursive:true,force:true});}
});
test('storage cap refuses additional variants without deleting existing artifacts',async()=>{
 const root=await mkdtemp(join(tmpdir(),'pob-store-cap-'));
 try{
   const folder=join(root,'variants');await ensurePrivateDirectory(folder);
   for(let i=0;i<50;i++)for(const ext of ['xml','json'])await writeFile(join(folder,'variant-'+i.toString(16).padStart(32,'0')+'.'+ext),'PREEXISTING',{flag:'wx'});
   await assert.rejects(run(root),/VARIANT_CAPACITY_REACHED/);
   assert.equal((await readdir(folder)).length,100);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('a linked ancestor is rejected before creating any directories through it',async()=>{
 const root=await mkdtemp(join(tmpdir(),'pob-store-ancestor-'));
 try{
   const target=join(root,'target');await mkdir(target);
   const alias=join(root,'alias');await symlink(target,alias,'dir');
   await assert.rejects(run(join(alias,'nested','workspace')),/VARIANT_WORKSPACE_UNSAFE/);
   assert.deepEqual(await readdir(target),[]);
 }finally{await rm(root,{recursive:true,force:true});}
});
test('workspace cannot overlap Builds even if configured by trusted local code',async()=>{
 const root=await mkdtemp(join(tmpdir(),'pob-store-separation-'));
 try{
   const builds=join(root,'Builds');await mkdir(builds);
   await writeFile(join(builds,'Source.xml'),'<PathOfBuilding/>',{flag:'wx'});
   await assert.rejects(assertSeparateVariantWorkspace(builds,builds),/VARIANT_BUILDS_OVERLAP/);
   await assert.rejects(assertSeparateVariantWorkspace(builds,join(builds,'missing','workspace')),/VARIANT_BUILDS_OVERLAP/);
   await assert.doesNotReject(assertSeparateVariantWorkspace(builds,join(root,'workspace')));
   const buildInsideWorkspace=join(root,'workspace','Builds');
   await mkdir(buildInsideWorkspace,{recursive:true});
   await assert.rejects(assertSeparateVariantWorkspace(buildInsideWorkspace,join(root,'workspace')),/VARIANT_BUILDS_OVERLAP/);
   // The sibling variant directory is separate from Builds and is permitted.
   await assert.doesNotReject(assertSeparateVariantWorkspace(buildInsideWorkspace,join(root,'workspace','variants')));
   const nested=join(root,'workspace','variants','Builds');
   await mkdir(nested,{recursive:true});
   await assert.rejects(assertSeparateVariantWorkspace(nested,join(root,'workspace')),/VARIANT_BUILDS_OVERLAP/);
   assert.deepEqual(await readdir(builds),['Source.xml']);
   assert.equal(await readFile(join(builds,'Source.xml'),'utf8'),'<PathOfBuilding/>');
 }finally{await rm(root,{recursive:true,force:true});}
});

test('cooperating writers cannot race beyond quota; stale lock fails closed',async()=>{
 const root=await mkdtemp(join(tmpdir(),'pob-store-quota-race-'));
 try{
   const dir=join(root,'variants');await ensurePrivateDirectory(dir);
   for(let i=0;i<49;i++)for(const ext of ['xml','json'])await writeFile(join(dir,'variant-'+i.toString(16).padStart(32,'0')+'.'+ext),'PREEXISTING',{flag:'wx'});
   const attempts=await Promise.allSettled([run(root),run(root,{idFactory:()=> 'd'.repeat(32)})]);
   assert.equal(attempts.filter(r=>r.status==='fulfilled').length,1);
   assert.equal(attempts.filter(r=>r.status==='rejected'&&['VARIANT_STORE_BUSY','VARIANT_CAPACITY_REACHED'].includes(r.reason?.message)).length,1);
   assert.equal((await readdir(dir)).filter(x=>x.endsWith('.xml')).length,50);
   assert.equal((await readdir(dir)).filter(x=>x.endsWith('.json')).length,50);
   assert.ok(!(await readdir(dir)).includes('.write-lock'));
   await mkdir(join(dir,'.write-lock'));
   await assert.rejects(run(root,{idFactory:()=> 'e'.repeat(32)}),/VARIANT_STORE_BUSY/);
   assert.ok((await readdir(dir)).includes('.write-lock'));
 }finally{await rm(root,{recursive:true,force:true});}
});

test('storage cancellation before writing leaves no files; filesystem errors are sanitized',async()=>{
 const root=await mkdtemp(join(tmpdir(),'pob-store-abort-'));
 try{
  const abort=new AbortController();abort.abort('PRIVATE-SENSITIVE-ABORT-REASON');
  await assert.rejects(run(root,{signal:abort.signal}),e=>e.message==='VARIANT_CANCELLED');
  assert.deepEqual(await readdir(root),[]);
  await assert.rejects(run(root,{signal:{aborted:false}}),/VARIANT_INVALID_SIGNAL/);
  assert.deepEqual(await readdir(root),[]);
  assert.equal(normalizeVariantStorageError({code:'ENOSPC',message:'untrusted private path'}).message,'VARIANT_STORAGE_FULL');
  assert.equal(normalizeVariantStorageError({code:'EDQUOT',message:'untrusted private path'}).message,'VARIANT_STORAGE_FULL');
  assert.equal(normalizeVariantStorageError({code:'EACCES',message:'untrusted private path'}).message,'VARIANT_ACCESS_DENIED');
  assert.equal(normalizeVariantStorageError({code:'EPERM',message:'untrusted private path'}).message,'VARIANT_ACCESS_DENIED');
  assert.equal(normalizeVariantStorageError({code:'EIO',message:'untrusted private path'}).message,'VARIANT_IO_ERROR');
  assert.equal(normalizeVariantStorageError(new Error('VARIANT_COLLISION')).message,'VARIANT_COLLISION');
 }finally{await rm(root,{recursive:true,force:true});}
});

test('non-directory workspace and manifest collision cannot overwrite any existing file',async()=>{
 const root=await mkdtemp(join(tmpdir(),'pob-store-io-'));
 try{
  const notDir=join(root,'regular-file');await writeFile(notDir,'DO NOT CHANGE');
  await assert.rejects(run(notDir),/VARIANT_IO_ERROR|VARIANT_WORKSPACE_UNSAFE/);
  assert.equal(await readFile(notDir,'utf8'),'DO NOT CHANGE');
  const variants=join(root,'variants');await ensurePrivateDirectory(variants);
  const existing=join(variants,'variant-'+id+'.json');await writeFile(existing,'DO NOT CHANGE');
  await assert.rejects(run(root),/VARIANT_COLLISION/);
  assert.equal(await readFile(existing,'utf8'),'DO NOT CHANGE');
  assert.deepEqual(await readdir(variants),['variant-'+id+'.json']);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('partial writes on XML or manifest fail closed and roll back actual files',async t=>{
 const root=await mkdtemp(join(tmpdir(),'pob-store-partial-'));
 try{
  const previous=await run(root,{idFactory:()=> 'd'.repeat(32)});
  const dir=join(root,'variants'),names=(await readdir(dir)).sort();
  const originalBytes=await Promise.all(names.map(n=>readFile(join(dir,n))));
  const probe=await open(join(root,'probe'),'wx+');
  const proto=Object.getPrototypeOf(probe),original=proto.writeFile;
  await probe.close();
  for(const [stage,code,expected] of [[1,'ENOSPC','VARIANT_STORAGE_FULL'],[2,'EDQUOT','VARIANT_STORAGE_FULL'],[2,'EACCES','VARIANT_ACCESS_DENIED'],[1,'EPERM','VARIANT_ACCESS_DENIED'],[2,'ABORT_ERR','VARIANT_CANCELLED']]){
   const controller=new AbortController();
   let calls=0;
   const mock=t.mock.method(proto,'writeFile',async function(data,options){
    if(++calls!==stage)return original.call(this,data,options);
    // Real partial bytes in the exclusive output file, followed by a synthetic
    // filesystem failure or abort. No actual disk filling or ACL changes.
    await this.write(Buffer.from(data).subarray(0,8),0,8,0);
    if(code==='ABORT_ERR')controller.abort('PRIVATE-REASON');
    throw Object.assign(new Error('PRIVATE-PATH'),{code});
   });
   try{
    await assert.rejects(run(root,{signal:controller.signal}),e=>e.message===expected);
    assert.equal(calls,stage);
   }finally{mock.mock.restore();}
   assert.deepEqual((await readdir(dir)).sort(),names);
   assert.deepEqual(await Promise.all(names.map(n=>readFile(join(dir,n)))),originalBytes);
   assert.equal(previous.status,'PRIVATE_VARIANT_STORED');
  }
  // Writer lock released after successful rollback, so a retry can succeed.
  assert.equal((await run(root)).status,'PRIVATE_VARIANT_STORED');
 }finally{await rm(root,{recursive:true,force:true});}
});

test('uncertain rollback retains the writer lock for manual recovery',async t=>{
 const root=await mkdtemp(join(tmpdir(),'pob-store-quarantine-'));
 try{
  const probe=await open(join(root,'probe'),'wx+');
  const proto=Object.getPrototypeOf(probe);
  await probe.close();
  const mock=t.mock.method(proto,'stat',async function(){
   throw Object.assign(new Error('PRIVATE-PATH'),{code:'EIO'});
  });
  try{
   await assert.rejects(run(root),e=>e.message==='VARIANT_ROLLBACK_FAILED');
  }finally{mock.mock.restore();}
  const dir=join(root,'variants');
  assert.deepEqual((await readdir(dir)).sort(),['.write-lock','variant-'+id+'.xml']);
  await assert.rejects(run(root,{idFactory:()=> 'e'.repeat(32)}),/VARIANT_STORE_BUSY/);
  assert.ok((await readdir(dir)).includes('.write-lock'));
 }finally{await rm(root,{recursive:true,force:true});}
});

test('reject inconsistent measured provenance before creating any workspace files',async()=>{
 const root=await mkdtemp(join(tmpdir(),'pob-provenance-'));
 try{
  for(const v of [{...verified(),source_sha256:'f'.repeat(64)},{...verified(),_internal_source_sha256:'f'.repeat(64)},
    {...verified(),_internal_changes_sha256:'f'.repeat(64)},{...verified(),measurement_runtime:{...verified().measurement_runtime,declared_pins:{...enginePins,luajit:'f'.repeat(40)}}},
    {...verified(),candidate_context:{...verified().candidate_context,skill_part:2}},{...verified(),baseline:{Life:3900}}]){
   await assert.rejects(run(root,{verified:v}),/VARIANT_INVALID_PROVENANCE/);
  }
  await assert.rejects(run(root,{changes:[{type:'set_level',level:80}]}),/VARIANT_INVALID_PROVENANCE/);
  await assert.rejects(run(root,{changes:[{type:'set_level',level:90,secret:'private'}]}),/VARIANT_INVALID_PROVENANCE/);
  assert.deepEqual(await readdir(root),[]);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('actual child termination during XML and manifest writes leaves store quarantined', {timeout:90000}, async()=>{
 for(const stage of [1,2]){
  const root=await mkdtemp(join(tmpdir(),'pob-store-crash-'));
  let child,closed;
  try{
   const oldId='d'.repeat(32),previous=await run(root,{idFactory:()=>oldId});
   const dir=join(root,'variants'),oldNames=(await readdir(dir)).sort();
   const oldBytes=await Promise.all(oldNames.map(n=>readFile(join(dir,n))));
   // Child executes the actual production writer. Inject a deterministic
   // pause after real partial bytes, then kill the process from the parent.
   // No OS crash, disk filling, real player builds or production hook.
   const code=`
import {open} from 'node:fs/promises';
import {saveVerifiedVariant} from ${JSON.stringify(new URL('../src/variant-store.mjs',import.meta.url).href)};
const args=JSON.parse(process.argv[1]),stage=Number(process.argv[2]);
const h=await open(process.argv[3],'wx+'),proto=Object.getPrototypeOf(h);
await h.close();
const original=proto.writeFile;
let calls=0;
proto.writeFile=async function(data,options){
 if(++calls!==stage)return original.call(this,data,options);
 await this.write(Buffer.from(data).subarray(0,8),0,8,0);
 await this.sync();
 process.stdout.write('PARTIAL_READY\\n');
 await new Promise(()=>setInterval(()=>{},1000));
};
await saveVerifiedVariant({...args,idFactory:()=>${JSON.stringify(id)}});
process.exitCode=9;
`;
   const args={verified:verified(),sourceSha256,enginePins,changes,workspaceDir:root};
   child=spawn(process.execPath,['--input-type=module','-e',code,JSON.stringify(args),String(stage),join(root,'probe')],{stdio:['ignore','pipe','pipe'],windowsHide:true});
   closed=once(child,'close');
   // Avoid a dangling rejected promise if spawn fails before ready.
   closed.catch(()=>{});
   let timer;
   try{
    await Promise.race([new Promise((resolve,reject)=>{
     let output='';
     child.stdout.on('data',data=>{output+=data.toString();if(output.includes('PARTIAL_READY'))resolve();});
     child.once('error',reject);
     child.once('close',()=>reject(Error('child exited before partial write')));
     child.stderr.resume();
    }),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('child did not reach partial write')),30000);})]);
   }finally{clearTimeout(timer);}
   assert.ok(child.kill('SIGKILL'));
   const [exitCode,signal]=await closed;
   assert.ok(signal==='SIGKILL'||exitCode!==0,'child cannot report a successful write');
   const names=(await readdir(dir)).sort();
   assert.ok(names.includes('.write-lock'));
   assert.ok(names.includes('variant-'+id+'.xml'));
   assert.equal(names.includes('variant-'+id+'.json'),stage===2);
   await assert.rejects(run(root,{idFactory:()=> 'e'.repeat(32)}),/VARIANT_STORE_BUSY/);
   await assert.rejects(inspectVerifiedVariant(oldId,{workspaceDir:root}),/VARIANT_STORE_BUSY/);
   await assert.rejects(listStoredVariants({workspaceDir:root}),/VARIANT_STORE_BUSY/);
   assert.deepEqual(await Promise.all(oldNames.map(n=>readFile(join(dir,n)))),oldBytes);
   // Simulated offline operator action: child demonstrably stopped. Removing
   // just its empty lock must not turn the partial pair into a valid variant.
   await rmdir(join(dir,'.write-lock'));
   await assert.rejects(inspectVerifiedVariant(id,{workspaceDir:root}),stage===1?/VARIANT_INCOMPLETE/:/VARIANT_BAD_METADATA/);
   if(stage===1)await assert.rejects(run(root,{idFactory:()=> 'e'.repeat(32)}),/VARIANT_INCOMPLETE/);
   assert.equal((await inspectVerifiedVariant(oldId,{workspaceDir:root})).sha256,previous.sha256);
  }finally{
   if(child&&child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');
   if(closed)await closed.catch(()=>{});
   await rm(root,{recursive:true,force:true});
  }
 }
});

test('completed XML/manifest pair is reverified before reporting storage success',async t=>{
 const root=await mkdtemp(join(tmpdir(),'pob-variant-final-pair-'));
 try{
  const oldId='d'.repeat(32);await run(root,{idFactory:()=>oldId});
  const dir=join(root,'variants'),oldNames=(await readdir(dir)).sort();
  const previous=await Promise.all(oldNames.map(n=>readFile(join(dir,n))));
  const probe=await open(join(root,'probe'),'wx+'),proto=Object.getPrototypeOf(probe),original=proto.writeFile;
  await probe.close();
  let stage=0;
  const mock=t.mock.method(proto,'writeFile',async function(data,options){
   if(++stage===2){
    // Change the same-length XML after the first exclusive readback, during
    // the manifest write. Use a direct handle write so the mock is not recursive.
    const h=await open(join(dir,'variant-'+id+'.xml'),'r+');
    try{await h.write(Buffer.from('!'),0,1,0);await h.sync();}finally{await h.close();}
   }
   return original.call(this,data,options);
  });
  try{
   await assert.rejects(run(root),e=>e.message==='VARIANT_WRITE_MISMATCH');
   assert.equal(stage,2);
  }finally{mock.mock.restore();}
  assert.deepEqual((await readdir(dir)).sort(),oldNames);
  assert.deepEqual(await Promise.all(oldNames.map(n=>readFile(join(dir,n)))),previous);
  assert.equal((await run(root)).status,'PRIVATE_VARIANT_STORED');
  assert.equal((await inspectVerifiedVariant(id,{workspaceDir:root})).status,'PRIVATE_VARIANT_CHECKSUM_VERIFIED');
 }finally{await rm(root,{recursive:true,force:true});}
});

test('schema 2 retains exact legacy measurements when live projection adds defensive fields',async()=>{
 const {SCHEMA2_NUMERIC_FIELDS,measurementProvenance}=await import('../src/variant-provenance.mjs');
 const v=verified();
 const original=measurementProvenance(v,enginePins);
 v.baseline.EffectiveSpellSuppressionChance=35;
 v.candidate.EffectiveSpellSuppressionChance=75;
 v.candidate.MissingFireResist=5;
 const extended=measurementProvenance(v,enginePins);
 assert.deepEqual(extended,original);
 assert.deepEqual(Object.keys(extended.candidate_measurements),SCHEMA2_NUMERIC_FIELDS);
 assert.equal(Object.hasOwn(extended.candidate_measurements,'MissingFireResist'),false);
 assert.equal(Object.isFrozen(SCHEMA2_NUMERIC_FIELDS),true);
 delete v.candidate.Life;
 assert.throws(()=>measurementProvenance(v,enginePins),/VARIANT_INVALID_PROVENANCE/);
});


test('writer rejects incomplete catalog for unrelated IDs without modifying existing files',async()=>{
 for(const extensions of [['xml'],['json'],['xml','json']]){
  const root=await mkdtemp(join(tmpdir(),'pob-store-incomplete-'));
  try{
   const good=await run(root,{idFactory:()=> 'a'.repeat(32)});
   const dir=join(root,'variants');
   for(const ext of extensions){
    const orphanId=(ext==='xml'?'b':'d').repeat(32);
    await writeFile(join(dir,'variant-'+orphanId+'.'+ext),'PREEXISTING-'+ext,{flag:'wx'});
   }
   const names=(await readdir(dir)).sort(),bytes=await Promise.all(names.map(n=>readFile(join(dir,n))));
   await assert.rejects(run(root),/VARIANT_INCOMPLETE/);
   assert.deepEqual((await readdir(dir)).sort(),names);
   assert.deepEqual(await Promise.all(names.map(n=>readFile(join(dir,n)))),bytes);
   assert.equal((await inspectVerifiedVariant(good.id,{workspaceDir:root})).sha256,good.sha256);
   await assert.rejects(listStoredVariants({workspaceDir:root}),/VARIANT_INCOMPLETE/);
  }finally{await rm(root,{recursive:true,force:true});}
 }
});
