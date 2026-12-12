import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,symlink,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createDraftPublisher,validDraftPublish} from '../src/build-publish.mjs';
const args={game:'poe2',title:'Knight',format:'xml',input:'<PathOfBuilding2 />'};
async function setup(t){
 const base=await mkdtemp(join(tmpdir(),'pob-publish-'));t.after(()=>rm(base,{recursive:true,force:true}));
 const roots={poe1:join(base,'one'),poe2:join(base,'two')};await Promise.all(Object.values(roots).map(p=>mkdir(p)));
 const publish=createDraftPublisher({roots,decode:a=>a.input});return {base,roots,publish};
}
test('new draft, identical repeat, distinct revision, source not overwritten',async t=>{
 const {roots,publish}=await setup(t);const original=join(roots.poe2,'Knight.xml');await writeFile(original,'original');
 const a=await publish(args);assert.equal(a.status,'PUBLISHED_DRAFT');assert.equal(a.verification,'DRAFT_NOT_MEASURED');
 assert.equal(await readFile(join(roots.poe2,a.folder,a.filename),'utf8'),args.input);
 assert.equal((await publish(args)).status,'ALREADY_PRESENT');
 const b=await publish({...args,input:'<PathOfBuilding2><Notes>new</Notes></PathOfBuilding2>'});assert.notEqual(a.filename,b.filename);
 assert.equal(await readFile(original,'utf8'),'original');assert.equal((await readdir(join(roots.poe2,a.folder))).length,2);
 const c=await publish({...args,game:'poe1',input:'<PathOfBuilding />'});assert.equal(await readFile(join(roots.poe1,c.folder,c.filename),'utf8'),'<PathOfBuilding />');
});
test('invalid title, unexpected path, oversized payload and unconfigured game',async t=>{
 const {roots,publish}=await setup(t);
 for(const x of [{...args,title:'../other'},{...args,path:'elsewhere'},{...args,input:'x'.repeat(60001)},{...args,title:'Knight '}]){assert.equal(validDraftPublish(x),false);await assert.rejects(publish(x),/PUBLISH_INVALID_ARGUMENT/);}
 const p=createDraftPublisher({roots:{poe1:roots.poe1},decode:a=>a.input});await assert.rejects(p(args),/PUBLISH_GAME_UNCONFIGURED/);
 assert.deepEqual(await readdir(roots.poe2),[]);
});
test('decoder rejection cannot create a directory',async t=>{
 const {roots}=await setup(t);const p=createDraftPublisher({roots,decode:()=>{throw Error('bad');}});await assert.rejects(p(args),/PUBLISH_FAILED/);assert.deepEqual(await readdir(roots.poe2),[]);
});
test('modified published revision never overwritten',async t=>{
 const {roots,publish}=await setup(t);const a=await publish(args);const p=join(roots.poe2,a.folder,a.filename);await writeFile(p,'edit');await assert.rejects(publish(args),/PUBLISH_NAME_CONFLICT/);assert.equal(await readFile(p,'utf8'),'edit');
});
test('linked destination directory rejected',async t=>{
 const {roots,publish}=await setup(t);await symlink(roots.poe1,join(roots.poe2,'PoB-Lab'),'junction');await assert.rejects(publish(args),/PUBLISH_UNSAFE_DIRECTORY/);assert.deepEqual(await readdir(roots.poe1),[]);
});
test('busy rejected without a second write',async t=>{
 const {roots}=await setup(t);let release;const hold=new Promise(r=>release=r);const p=createDraftPublisher({roots,decode:async a=>{await hold;return a.input;}});const first=p(args);await assert.rejects(p(args),/PUBLISH_BUSY/);release();assert.equal((await first).status,'PUBLISHED_DRAFT');
});
