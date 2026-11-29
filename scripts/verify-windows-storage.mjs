// Real Windows filesystem checks on synthetic, CI-owned scratch only.
// Never use owner Builds, production workspace, or live credentials.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,mkdir,writeFile,readFile,readdir,realpath,lstat,symlink,unlink,rm,rmdir} from 'node:fs/promises';
import {join} from 'node:path';
import {saveVerifiedVariant,assertSeparateVariantWorkspace} from '../src/variant-store.mjs';
import {inspectVerifiedVariant,listStoredVariants} from '../src/variant-inspect.mjs';
import {withProvenance} from '../tests/variant-fixture.mjs';
import {createPrivateScratch,assertPrivateDirectory,assertPrivateFile} from '../src/private-directory.mjs';

assert.equal(process.platform,'win32','Windows filesystem acceptance requires Windows');
assert.equal(process.env.GITHUB_ACTIONS,'true','Run only in dedicated GitHub CI');
assert.ok(process.env.RUNNER_TEMP,'Missing CI scratch directory');
const root=await mkdtemp(join(await realpath(process.env.RUNNER_TEMP),'pob-ntfs-'));
const changes=[{type:'set_level',level:90}];
const pins=Object.fromEntries(['pob_engine','pob_mcp','luajit'].map(k=>[k,'a'.repeat(40)]));
const source='b'.repeat(64),id='c'.repeat(32);
const verified=withProvenance({
 status:'MEASURED_PRIVATE_COPY',source_file_unchanged:true,
 export_verification:{status:'REIMPORT_VERIFIED_INDEPENDENT_HEADLESS',gui_parity:'UNVERIFIED'},
 _internal_export_xml:'<PathOfBuilding><Build /></PathOfBuilding>',
 _internal_variant_context:{active_spec_index:1,active_item_set_id:1,main_socket_group:1,main_active_skill:1,class_id:3,ascendancy_id:1,secondary_ascendancy_id:0},
 candidate:{Life:4000}
},source,pins,changes);
const save=(workspaceDir,variantId=id)=>saveVerifiedVariant({verified,sourceSha256:source,enginePins:pins,changes,workspaceDir,idFactory:()=>variantId});
const acl=(directory,...args)=>{
 try{execFileSync('icacls.exe',[directory,...args],{stdio:'pipe',windowsHide:true,timeout:15000});}
 catch{throw Error('WINDOWS_SYNTHETIC_ACL_COMMAND_FAILED');}
};
let deniedDir,denyPrincipal;
const links=[];
try{
 const builds=join(root,'builds'),workspace=join(root,'workspace'),target=join(root,'target');
 await mkdir(builds);await mkdir(target);
 const original=join(builds,'Synthetic.xml');
 await writeFile(original,'SYNTHETIC_SOURCE',{flag:'wx'});
 const alias=join(root,'junction');
 await symlink(builds,alias,'junction');links.push(alias);
 assert.equal((await lstat(alias)).isSymbolicLink(),true);
 await assert.rejects(assertSeparateVariantWorkspace(builds,join(alias,'nested')),/VARIANT_WORKSPACE_UNSAFE/);
 await assert.rejects(save(join(alias,'nested')),/VARIANT_WORKSPACE_UNSAFE/);
 assert.deepEqual(await readdir(builds),['Synthetic.xml']);
 await mkdir(workspace);
 acl(workspace,'/grant','*S-1-1-0:(OI)(CI)RX'); // synthetic broad parent
 const variantAlias=join(workspace,'variants');
 await symlink(target,variantAlias,'junction');links.push(variantAlias);
 await assert.rejects(save(workspace),/VARIANT_WORKSPACE_UNSAFE/);
 await assert.rejects(inspectVerifiedVariant(id,{workspaceDir:workspace}),/VARIANT_WORKSPACE_UNSAFE/);
 await assert.rejects(listStoredVariants({workspaceDir:workspace}),/VARIANT_WORKSPACE_UNSAFE/);
 assert.deepEqual(await readdir(target),[]);
 assert.equal(await readFile(original,'utf8'),'SYNTHETIC_SOURCE');
 console.log('WINDOWS_REAL_JUNCTION_WORKSPACE_REJECTION_PASSED');
 // Remove only the known test junction, never its target.
 await unlink(variantAlias);links.pop();
 const variantsPath=join(workspace,'variants');
 await mkdir(variantsPath);
 await assert.rejects(save(workspace),/VARIANT_ACL_UNSAFE/);
 assert.deepEqual(await readdir(variantsPath),[]);
 await rmdir(variantsPath);
 const scratch=await createPrivateScratch(workspace,'private-synthetic-');
 await assertPrivateDirectory(scratch);
 const scratchFile=join(scratch,'source.xml');
 await writeFile(scratchFile,'SYNTHETIC_PRIVATE_XML',{flag:'wx'});
 await assertPrivateFile(scratchFile);
 const saved=await save(workspace);
 const variants=join(workspace,'variants');
 const names=(await readdir(variants)).sort();
 const bytes=await Promise.all(names.map(n=>readFile(join(variants,n))));
 await assertPrivateDirectory(variants);
 for(const n of names)await assertPrivateFile(join(variants,n));
 const storedXml=join(variants,'variant-'+saved.id+'.xml');
 acl(storedXml,'/grant','*S-1-1-0:R');
 try{await assert.rejects(inspectVerifiedVariant(saved.id,{workspaceDir:workspace}),/VARIANT_ACL_UNSAFE/);}
 finally{acl(storedXml,'/remove:g','*S-1-1-0');}
 assert.equal((await inspectVerifiedVariant(saved.id,{workspaceDir:workspace})).sha256,saved.sha256);
 console.log('WINDOWS_PRIVATE_VARIANT_AND_SCRATCH_ACL_PASSED');
 // Deny only create-file/create-subdirectory rights on this fresh CI directory.
 // Do not modify parent ACL, inherited rules, owner, or any production path.
 // Group deny preserves the explicit current-user FullControl ACE.
 deniedDir=variants;denyPrincipal='*S-1-1-0';
 acl(deniedDir,'/deny',denyPrincipal+':(WD,AD)');
 await assert.rejects(save(workspace,'d'.repeat(32)),/VARIANT_ACCESS_DENIED/);
 assert.deepEqual((await readdir(variants)).sort(),names);
 assert.deepEqual(await Promise.all(names.map(n=>readFile(join(variants,n)))),bytes);
 assert.equal((await inspectVerifiedVariant(saved.id,{workspaceDir:workspace})).sha256,saved.sha256);
 acl(deniedDir,'/remove:d',denyPrincipal);deniedDir=null;
 const next=await save(workspace,'d'.repeat(32));
 assert.equal(next.status,'PRIVATE_VARIANT_STORED');
 assert.equal((await listStoredVariants({workspaceDir:workspace})).count,2);
 assert.equal(await readFile(original,'utf8'),'SYNTHETIC_SOURCE');
 console.log('WINDOWS_REAL_ACL_DENIAL_AND_RECOVERY_PASSED');
}finally{
 // Restore the temporary deny before cleanup. No recursive cleanup through
 // junctions: remove our known junctions first, then the scratch root.
 if(deniedDir)acl(deniedDir,'/remove:d',denyPrincipal);
 for(const link of links.reverse())await unlink(link);
 await rm(root,{recursive:true,force:true});
}
