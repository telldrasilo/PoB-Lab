import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,mkdir,link,truncate,rm,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {safeBuildName,MAX_XML_BYTES} from '../src/guards.mjs';
import {listBuildNames,MAX_BUILD_DIRECTORY_ENTRIES,MAX_LISTED_BUILDS} from '../src/build-catalog.mjs';

test('Windows reserved device basenames are rejected on every platform',()=>{
 for(const name of ['NUL.xml','con.xml','AUX.extra.xml','PRN .xml','COM1.xml','COM0.xml','COM¹.xml','LPT9.xml','LPT².extra.xml'])
  assert.throws(()=>safeBuildName(name),/^Error: INVALID_BUILD_NAME$/);
 for(const name of ['Иерофант Early.xml','CON build.xml','COM10.xml','NULled.xml'])assert.equal(safeBuildName(name),name);
});

test('catalog is deterministic and excludes unsafe entries without reading XML contents',async()=>{
 const root=await mkdtemp(join(tmpdir(),'pob-catalog-'));
 try{
  // Invalid XML is intentionally listed as a name; inspection checks contents.
  const names=Array.from({length:MAX_LISTED_BUILDS+5},(_,i)=>'build-'+String(i).padStart(3,'0')+'.xml');
  for(const name of [...names].reverse())await writeFile(join(root,name),'not parsed');
  await writeFile(join(root,'a..xml'),'invalid name');
  await writeFile(join(root,'a#.xml'),'invalid name');
  await mkdir(join(root,'a-dir.xml'));
  await writeFile(join(root,'a-large.xml'),'');
  await truncate(join(root,'a-large.xml'),MAX_XML_BYTES+1);
  await writeFile(join(root,'a-hard.xml'),'private fixture');
  await link(join(root,'a-hard.xml'),join(root,'a-alias.xml'));
  const before=(await readdir(root)).sort();
  assert.deepEqual(await listBuildNames(root),names.slice(0,MAX_LISTED_BUILDS));
  assert.deepEqual((await readdir(root)).sort(),before);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('catalog counts unrelated entries and fails rather than returning a misleading partial list',async()=>{
 const root=await mkdtemp(join(tmpdir(),'pob-catalog-limit-'));
 try{
  for(let i=0;i<MAX_BUILD_DIRECTORY_ENTRIES;i+=32){
   await Promise.all(Array.from({length:Math.min(32,MAX_BUILD_DIRECTORY_ENTRIES-i)},(_,j)=>writeFile(join(root,'noise-'+(i+j)),'')));
  }
  assert.deepEqual(await listBuildNames(root),[]);
  await writeFile(join(root,'valid.xml'),'<PathOfBuilding/>');
  await assert.rejects(listBuildNames(root),/^Error: BUILD_CATALOG_LIMIT$/);
  assert.equal((await readdir(root)).length,MAX_BUILD_DIRECTORY_ENTRIES+1);
 }finally{await rm(root,{recursive:true,force:true});}
});
