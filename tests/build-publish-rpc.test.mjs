import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdtemp,mkdir,readFile,readdir,rm,realpath,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {deflateSync} from 'node:zlib';
import {createHandler} from '../src/server.mjs';
import {normalizeDraftPublishRoots} from '../src/build-publish.mjs';
import {decodePob2ImportForIdentity} from '../research/poe2/import-build.mjs';
import {KNIGHT} from '../research/poe2/knight-profile.mjs';

const levels=[1,12,14,22,35,50,65,80,90];
const xml='<PathOfBuilding2><Build level="1" className="Duelist" targetVersion="0_1" characterLevelAutoMode="false" ascendClassName="None" mainSocketGroup="1"/>'+
 '<Tree activeSpec="1">'+levels.map(n=>'<Spec title="Level '+n+'" treeVersion="1_0" classInternalId="3" ascendancyInternalId="" nodes="50986"/>').join('')+'</Tree>'+
 '<Skills activeSkillSet="1">'+levels.map((n,i)=>'<SkillSet id="'+(i+1)+'" title="Level '+n+'"><Skill enabled="true"/></SkillSet>').join('')+'</Skills>'+
 '<Items activeItemSet="1" weaponSet="1">'+levels.map((n,i)=>'<ItemSet id="'+(i+1)+'" title="Level '+n+'" weaponSet="1"><Slot name="Weapon 1" itemId="0"/></ItemSet>').join('')+'</Items>'+
 '<Config activeConfigSet="1">'+levels.map((n,i)=>'<ConfigSet id="'+(i+1)+'" title="Level '+n+'"><Input name="enemyLevel" number="'+n+'"/></ConfigSet>').join('')+'</Config><Notes>synthetic draft</Notes></PathOfBuilding2>';
test('explicit private draft route preserves the complete linked XML and leaves read-only imports unchanged',async t=>{
 const token='synthetic-draft-publication-test-token';
 const base=await realpath(await mkdtemp(join(tmpdir(),'pob-draft-rpc-')));t.after(()=>rm(base,{recursive:true,force:true}));
 const roots={poe1:join(base,'one'),poe2:join(base,'two')};await Promise.all(Object.values(roots).map(p=>mkdir(p)));
 assert.throws(()=>normalizeDraftPublishRoots({...roots,path:base}),/PUBLISH_CONFIG_INVALID/);
 assert.throws(()=>normalizeDraftPublishRoots({poe1:base,poe2:base}),/PUBLISH_CONFIG_INVALID/);
 for(const enabled of [false,true]){
  const server=http.createServer(createHandler({token,importsEnabled:true,lab:{},draftPublishRoots:enabled?roots:null}));
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const call=async(method,params,auth=token)=>{
   const response=await fetch('http://127.0.0.1:'+server.address().port+'/mcp',{method:'POST',headers:{Authorization:'Bearer '+auth},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});
   return {status:response.status,body:await response.json()};
  };
  const args={game:'poe2',title:'Linked Knight',format:'code',input:deflateSync(xml).toString('base64url')};
  const invoke=(a,auth=token)=>call('tools/call',{name:'pob_publish_draft',arguments:a},auth);
  try{
   const list=(await call('tools/list')).body.result.tools;
   assert.equal(list.some(x=>x.name==='pob_publish_draft'),enabled);
   assert.equal(list.find(x=>x.name==='pob_import_build').annotations.readOnlyHint,true);
   assert.equal((await invoke(args,'wrong')).status,401);
   if(!enabled){assert.equal((await invoke(args)).body.error.message,'UNKNOWN_TOOL');assert.deepEqual(await readdir(roots.poe2),[]);continue;}
   for(const bad of [{...args,path:base},{...args,title:'../other'}])assert.equal((await invoke(bad)).body.error.message,'INVALID_TOOL_PARAMETERS_ARGUMENTS');
   assert.equal((await invoke({...args,game:'poe1'})).body.result.isError,true);
   assert.equal((await invoke({...args,format:'xml',input:'<!DOCTYPE x><x/>'})).body.result.isError,true);
   assert.deepEqual(await readdir(roots.poe1),[]);assert.deepEqual(await readdir(roots.poe2),[]);
   const published=JSON.parse((await invoke(args)).body.result.content[0].text);
   assert.equal(published.status,'PUBLISHED_DRAFT');assert.equal(published.verification,'DRAFT_NOT_MEASURED');
   assert.equal(await readFile(join(roots.poe2,published.folder,published.filename),'utf8'),xml);
   assert.equal(JSON.parse((await invoke(args)).body.result.content[0].text).status,'ALREADY_PRESENT');
   const one='<PathOfBuilding><Build level="1" className="Duelist"/><Tree/><Skills/></PathOfBuilding>';
   const pub1=JSON.parse((await invoke({game:'poe1',title:'Synthetic',format:'xml',input:one})).body.result.content[0].text);
   assert.equal(pub1.status,'PUBLISHED_DRAFT');
   assert.equal(await readFile(join(roots.poe1,pub1.folder,pub1.filename),'utf8'),one);
  }finally{await new Promise(r=>server.close(r));}
 }
});

// Routing/IO test; the accepted native importer owns engine and game validation.
test('saved PoE2 uses the existing desktop folder and import, while PoE1 is unchanged',async t=>{
 const token='synthetic-desktop-read-test-token';
 const root=await realpath(await mkdtemp(join(tmpdir(),'pob-desktop-read-')));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const folder=join(root,'PoB-Lab'),filename='Linked Knight.xml',file=join(folder,filename);
 let calls=[],change=false;
 const importer=async(input,format,stageLevel)=>{
  const decoded=decodePob2ImportForIdentity(input,format,KNIGHT);
  calls.push({xml:decoded.xml,stageLevel});
  if(change)await writeFile(file,xml.replace('synthetic draft','edited draft'));
  return {game:'poe2',stats:{Life:1}};
 };
 for(const enabled of [false,true]){
  const lab={list:async()=>['Legacy.xml'],inspect:async name=>({game:'poe1',build_name:name})};
  const server=http.createServer(createHandler({token,importsEnabled:true,experimentsEnabled:true,lab,
    poe2Import:importer,poe2Experiment:async()=>{},poe2Migration:async()=>{},
    poe2BuildLab:{call:async()=>{}},poe2Knight:importer,draftPublishRoots:enabled?{poe2:root}:null}));
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  async function rpc(method,params){
   const res=await fetch('http://127.0.0.1:'+server.address().port+'/mcp',{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});
   return res.json();
  }
  const call=(name,args)=>rpc('tools/call',{name,arguments:args});
  const data=r=>JSON.parse(r.result.content[0].text);
  try{
   const tools=(await rpc('tools/list')).result.tools;
   assert.equal(Object.hasOwn(tools.find(x=>x.name==='pob_list_builds').inputSchema.properties,'game'),enabled);
   assert.deepEqual(data(await call('pob_list_builds',{})).builds,['Legacy.xml']);
   assert.equal(data(await call('pob_inspect_build',{build_name:filename})).game,'poe1');
   if(!enabled){
    assert.equal((await call('pob_list_builds',{game:'poe2'})).error.message,'INVALID_TOOL_PARAMETERS_ARGUMENTS');
    continue;
   }
   assert.deepEqual(data(await call('pob_list_builds',{game:'poe2'})).builds,[]);
   assert.deepEqual(await readdir(root),[]);
   await mkdir(folder);await writeFile(file,xml);await writeFile(join(root,'Outside.xml'),xml);
   assert.deepEqual(data(await call('pob_list_builds',{game:'poe2'})).builds,[filename]);
   const args={game:'poe2',build_name:filename,profileId:KNIGHT.id,stageLevel:22};
   const got=data(await call('pob_inspect_build',args));
   assert.equal(got.game,'poe2');assert.equal(got.source_file_unchanged,true);
   assert.deepEqual(calls.at(-1),{xml,stageLevel:22});
   assert.equal(await readFile(file,'utf8'),xml);
   for(const bad of [{...args,build_name:'../Outside.xml'},{...args,profileId:'wrong'},{...args,stageLevel:2},{...args,game:'poe1'},{...args,query:{}},{...args,path:root}]){
    const rejected=await call('pob_inspect_build',bad);assert.ok(rejected.error);
   }
   assert.equal((await call('pob_inspect_build',{game:'poe2',build_name:'Outside.xml'})).result.isError,true);
   await writeFile(file,'<PathOfBuilding/>');
   const wrong=await call('pob_inspect_build',args);
   assert.equal(wrong.result.isError,true);assert.equal(wrong.result.content[0].text,'INVALID_POB2_IMPORT');
   await writeFile(file,xml);change=true;
   const edited=await call('pob_inspect_build',args);
   assert.equal(edited.result.content[0].text,'SOURCE_CHANGED_DURING_INSPECTION');
   assert.equal(await readFile(file,'utf8'),xml.replace('synthetic draft','edited draft'));
  }finally{await new Promise(r=>server.close(r));}
 }
});
