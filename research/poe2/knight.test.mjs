// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createHandler} from '../../src/server.mjs';
import {KNIGHT,knightStages,swordSets} from './knight-profile.mjs';
import {MIGRATION_1_0_PROFILE as stable} from './migration-1_0-profile.mjs';
import {lookupKnight} from './knight-lookup.mjs';
import {createKnightImporter,projectKnightStage} from './knight-stages.mjs';
import {decodeMigrationTrial,encodeMigrationFrame} from './migration-1_0-wire.mjs';
import {invokeMigrationGuest} from './ssh-readonly-entry.mjs';
import {verifyKnightSource,verifyMigrationSource} from './migration-1_0-evidence.mjs';
import {inflateSync} from 'node:zlib';

const rows=fn=>knightStages.map((level,i)=>fn('title="Level '+level+'"',i+1)).join('');
const xml='<PathOfBuilding2><Build className="Duelist" ascendClassName="None" targetVersion="0_1" level="1" characterLevelAutoMode="false" mainSocketGroup="1"/>'+
 '<Tree activeSpec="1">'+rows(a=>'<Spec '+a+' ascendancyInternalId="" classInternalId="3" treeVersion="1_0" nodes="50986"></Spec>')+'</Tree>'+
 '<Config activeConfigSet="1">'+rows((a,i)=>'<ConfigSet '+a+' id="'+i+'"></ConfigSet>')+'</Config>'+
 '<Items weaponSet="1" activeItemSet="1">'+rows((a,i)=>'<ItemSet '+a+' id="'+i+'" weaponSet="1"></ItemSet>')+'</Items>'+
 '<Skills activeSkillSet="1">'+rows((a,i)=>'<SkillSet '+a+' id="'+i+'"><Skill enabled="true" set1="true" set2="true" set3="true">'+
 '<Gem enabled="true" skillId="ChargedSlashPlayer" gemId="fixture" variantId="test" level="1"/></Skill></SkillSet>')+'</Skills></PathOfBuilding2>';
const single=inflateSync(Buffer.from(projectKnightStage(xml,'xml',14).code,'base64url')).toString();
const trial={xml:single,skillId:'ChargedSlashPlayer',profileId:KNIGHT.id,export:true};
const bytes=x=>Buffer.from(JSON.stringify(x));
test('same version and tree do not alias dev and stable, lookup carries exact evidence',()=>{
 assert.equal(stable.engineVersion,KNIGHT.engineVersion);
 assert.notEqual(stable.id,KNIGHT.id);
 assert.notEqual(stable.pins.pob,KNIGHT.pins.pob);
 assert.throws(()=>verifyKnightSource('',stable.pins.pob),/SOURCE_PIN/);
 assert.throws(()=>verifyMigrationSource('',KNIGHT.pins.pob),/SOURCE_PIN/);
 for(const query of [...Object.keys(swordSets),'Squire','Honourbound','Blood Ground','вихрь']){
  const [entry]=lookupKnight({query}).entries;
  assert.equal(entry.provenance.revision,KNIGHT.pins.pob);
  assert.equal(entry.evidence.measured,false);
 }
 assert.ok(lookupKnight({query:'Blood Ground'}).entries.some(e=>e.id==='CyclonePlayer'));
 assert.equal(lookupKnight({query:'Frenzy Charge'}).entries[0].id,'ChannelledBloodiedBladePlayer');
 assert.deepEqual(lookupKnight({query:'Cyclone',relation:'triggers'}).entries,[]);
});
test('stage selection checks complete linked sets, class, level and untouched input',()=>{
 assert.match(single,/level="14"/);
 assert.equal(single.match(/title="Level 14"/g).length,4);
 assert.ok(!single.includes('Level 90'));
 for(const bad of [xml.replace('Level 1"','Level 12"'),xml.replace('Level 14','Missing'),
   xml.replace('classInternalId="3"','classInternalId="2"'),xml.replace('1_0','0_5'),
   xml.replace('false','true'),xml.replace('activeConfigSet="1"',''),
   xml.replace('ConfigSet title="Level 12" id="2"','ConfigSet title="Level 12" id="1"'),
   '<!DOCTYPE x>'+xml,single])assert.throws(()=>projectKnightStage(bad,'xml',14));
 assert.throws(()=>projectKnightStage(xml,'xml',13));
 assert.match(xml,/level="1"/);
});
test('explicit dev identity cannot request an edit or hit the stable guest',async()=>{
 const manifest={version:1,projectRevision:'a'.repeat(40),codeDigest:'b'.repeat(64),runtimeDigest:'c'.repeat(64)};
 const input=encodeMigrationFrame(manifest,bytes(trial));
 const command='knight-76a451c-v1';
 for(const change of [{level:3},{campaign:'act1-unclaimed'},{profileId:stable.id},{profileId:'dev'},{export:undefined}])
  assert.throws(()=>decodeMigrationTrial(bytes({...trial,...change})));
 let calls=0;
 const createRuntime=async config=>{
  calls++;
  assert.match(config.stateRoot,/knight-76a451c\/state$/);
  return async()=> 'POB2_MIGRATION_GEM_TRIAL_V1\t{"status":"REJECTED","reason":"MIGRATION_GEM_IDENTITY"}\n';
 };
 await assert.rejects(invokeMigrationGuest({command:'migration-1_0-v1',manifest,input,createRuntime}),/IDENTITY/);
 await assert.rejects(invokeMigrationGuest({command,manifest,createRuntime,
  input:encodeMigrationFrame(manifest,bytes({...trial,profileId:undefined}))}),/IDENTITY/);
 assert.equal(calls,0);
 await invokeMigrationGuest({command,manifest,input,createRuntime});
 assert.equal(calls,1);
 const importer=createKnightImporter(()=>{throw Error('unexpected dispatch');});
 await assert.rejects(importer(single.replace('ChargedSlashPlayer','UnknownPlayer'),'xml'),/GEM_IDENTITY/);
 await assert.rejects(importer(single.replace('/></Skill>','><StatSetIndex grantedEffect="ChargedSlashPlayer" index="9"/></Gem></Skill>'),'xml'),/SELECTION/);
});
test('existing MCP catalog only advertises dev with separate binding and explicit poe2',async()=>{
 for(const enabled of [false,true]){
  const token='synthetic-profile-fixture-test-123456789';
  const server=http.createServer(createHandler({lab:{importBuild:()=>1},token,importsEnabled:true,experimentsEnabled:true,
   poe2Import:()=>2,poe2Experiment:()=>{},poe2Migration:()=>{},poe2BuildLab:{call:()=>3},
   poe2Knight:enabled?(_input,_format,level)=>level:null}));
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  try{
   const rpc=async(method,params)=>(await fetch('http://127.0.0.1:'+server.address().port+'/mcp',
    {method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})})).json();
   const call=args=>rpc('tools/call',{name:'pob_import_build',arguments:args});
   const catalog=(await rpc('tools/list',{})).result.tools;
   assert.equal(catalog.length,8);
   assert.equal(JSON.stringify(catalog).includes(KNIGHT.id),enabled);
   const basic={input:'synthetic',format:'xml'};
   assert.equal((await call(basic)).result.content[0].text,'1');
   assert.equal((await call({...basic,game:'poe2'})).result.content[0].text,'2');
   const request={...basic,profileId:KNIGHT.id,game:'poe2',stageLevel:22};
   const result=await call(request);
   if(enabled)assert.equal(result.result.content[0].text,'22');
   else assert.equal(result.error.code,-32602);
   for(const change of [{profileId:'dev'},{game:'poe1'},{profileId:undefined},{game:undefined},{stageLevel:2},{query:{}}]){
    assert.equal((await call({...request,...change})).error.code,-32602);
   }
  }finally{await new Promise(r=>server.close(r));}
 }
});
