import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';import path from 'node:path';
import {fileURLToPath} from 'node:url';import {Lab} from '../src/lab.mjs';

test('real stdio transport on isolated XML leaves source unchanged', async()=>{
  const root=await mkdtemp(path.join(tmpdir(),'pob-lab-test-'));
  try {
    const file=path.join(root,'Early.xml');await writeFile(file,'<PathOfBuilding>original</PathOfBuilding>');
    const lab=new Lab({buildsDir:root,upstreamEntry:fileURLToPath(new URL('./fake-upstream.mjs',import.meta.url)),luaEnabled:true,approvedEngine:'synthetic-test-only'});
    assert.deepEqual(await lab.list(),['Early.xml']);
    const inspected=await lab.inspect('Early.xml');assert.equal(inspected.source,'pob_lua');
    assert.match(inspected.capabilities.content[0].text,/^@.*headless-compat\.lua$/);

    const result=await lab.simulate('Early.xml',[{type:'level',level:93},{type:'flask',slot:2,active:true}]);
    const original=await readFile(file,'utf8');assert.equal(original,'<PathOfBuilding>original</PathOfBuilding>');
    assert.match(JSON.stringify(result.baseline),/90/);assert.match(JSON.stringify(result.candidate),/93/);
    assert.equal((await readdir(root)).length,1);
  }finally{await rm(root,{recursive:true,force:true});}
});

test('unapproved engine blocks mutation',async()=>{
  const lab=new Lab({luaEnabled:true,approvedEngine:''});await assert.rejects(()=>lab.simulate('a.xml',[{type:'level',level:90}]),/ENGINE_NOT_APPROVED/);
});
