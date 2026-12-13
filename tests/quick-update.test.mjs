// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {poe2Baseline,decide,metadata,sourceFiles,versionOf,tagCommit,reusable,hashArchive} from '../scripts/pob-update/quick-update.mjs';

const a='a'.repeat(40),b='b'.repeat(40),current={version:'0.25.0',pin:a};
test('desktop and remote manifests have distinct contracts',()=>{
 const desktop='<Version platform="win32" number="2.69.0" branch="master"/>';
 assert.equal(versionOf(desktop,true),'2.69.0');
 assert.equal(versionOf('<Version number="0.25.0"/>'),'0.25.0');
 for(const xml of [desktop+desktop,desktop.replace('master','dev'),desktop.replace('2.69.0','../x'),'<Version number="0.25.0"/>']){
  assert.throws(()=>versionOf(xml,true));
 }
});
test('only the exact tag, including an annotated tag, is eligible',()=>{
 const ref='refs/tags/v0.25.0';
 assert.equal(tagCommit(a+'\t'+ref,current.version),a);
 assert.equal(tagCommit(a+'\t'+ref+'\n'+b+'\t'+ref+'^{}',current.version),b);
 for(const result of ['','x\t'+ref,a+'\t'+ref+'^{}',a+'\t'+ref+'1',a+'\t'+ref+'\n'+a+'\t'+ref]){
  assert.throws(()=>tagCommit(result,current.version));
 }
});
test('same source skips work, downgrade or a moved tag stops',()=>{
 assert.equal(decide(current,'0.25.0',a),'SAME');
 assert.equal(decide(current,'0.25.1',b),'PREPARE');
 assert.equal(decide({version:'2.9.9',pin:a},'2.10.0',b),'PREPARE');
 for(const pair of [['0.25.0',b],['0.24.1',b],['0.26.0',a],['0.26.0','dev']]){
  assert.throws(()=>decide(current,...pair));
 }
});
test('unknown tree or target stays unknown',()=>{
 const lua='liveTargetVersion = "0_1"\ntreeVersionList = { "0_1", "1_0" }';
 assert.deepEqual(metadata('0.25.0',lua),{version:'0.25.0',target:'0_1',tree:'1_0'});
 assert.throws(()=>metadata('0.25.0',lua.replace('"1_0"','future()')));
 assert.throws(()=>metadata('0.25.0',''));
});
test('a cached archive is scoped to its game, base, target and bytes',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'pob-quick-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const path=join(dir,'source.tar');
 writeFileSync(path,'synthetic');
 const app={game:'poe2',version:'0.25.0',remote:'https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2.git'};
 const files=sourceFiles(app.game,'1_0');
 const receipt={state:'PREPARED_ONLY',game:app.game,remote:app.remote,ref:'refs/tags/v0.25.0',
  meta:{version:app.version,target:'0_1',tree:'1_0'},tree:a,files,
  blobs:Object.fromEntries(Object.keys(files).map(k=>[k,b])),base:a,commit:b,archiveSha256:await hashArchive(path)};
 const save=r=>writeFileSync(join(dir,'candidate.json'),JSON.stringify(r));
 for(const field of ['meta','ref','remote','tree','files','blobs']){
  save({...receipt,[field]:undefined});
  assert.equal(await reusable(dir,app,a,b),false,field);
 }
 save({...receipt,blobs:{...receipt.blobs,swords:'invalid'}});
 assert.equal(await reusable(dir,app,a,b),false);
 save(receipt);
 assert.equal(await reusable(dir,app,a,b),true);
 assert.equal(await reusable(dir,{...app,version:'0.26.0'},a,b),false);
 assert.equal(await reusable(dir,{...app,game:'poe1'},a,b),false);
 assert.equal(await reusable(dir,app,b,a),false);
 writeFileSync(path,'changed');
 assert.equal(await reusable(dir,app,a,b),false);
});

test('official 0.25 and the primary dev pin are distinct, retagging still fails',()=>{
 const profile=poe2Baseline(readFileSync(new URL('../research/poe2/migration-1_0-profile.mjs',import.meta.url),'utf8'),readFileSync(new URL('../research/poe2/primary-profile.mjs',import.meta.url),'utf8'));
 assert.notEqual(profile.pin,profile.release);
 assert.equal(decide(profile,profile.version,profile.release),'DISTINCT_CHANNEL');
 assert.throws(()=>decide(profile,profile.version,b));
 assert.equal(decide(profile,'0.26.0',b),'PREPARE');
});
