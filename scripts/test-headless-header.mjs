// End-to-end smoke test for the PoB #@ header compatibility shim.
// Runs only local, synthetic fixture scripts via the actual pinned LuaJIT.
// No game files, PoB sources, user builds, or network are involved.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const cli = process.env.POB_CMD;
assert.ok(cli, 'POB_CMD is required for real LuaJIT test');
const shim = fileURLToPath(new URL('./lua/headless-compat.lua', import.meta.url));
const scratch = await mkdtemp(join(tmpdir(),'poblab-header-smoke-'));
const scripts = {
  'HeadlessWrapper.lua': '#@\nlocal v=dofile("Launch.lua")\nassert(v==21)\nreturn 42\n',
  'Launch.lua': '#@ SimpleGraphic\nreturn 21\n',
  'UpdateCheck.lua': '#@\nreturn 7\n',
  'normal.lua': 'return 11\n',
  'entry.lua': [
    'assert(dofile("HeadlessWrapper.lua")==42)',
    'local f,err=loadfile("UpdateCheck.lua")',
    'assert(f,err)',
    'assert(f()==7)',
    'assert(dofile("normal.lua")==11)',
    'assert(assert(loadfile("normal.lua"))()==11)',
    'print("RESULT: POB_HEADER_COMPAT_PASSED")',
  ].join('\n') + '\n',
};
try {
  await Promise.all(Object.entries(scripts).map(([name,body])=>writeFile(join(scratch,name),body,'utf8')));
  const env={...process.env,LUA_INIT:'@'+shim};
  const result=spawnSync(cli,[join(scratch,'entry.lua')],{cwd:scratch,env,encoding:'utf8',timeout:15000,windowsHide:true});
  if(result.error)throw result.error;
  assert.equal(result.status,0,'LuaJIT test failed: '+(result.stderr||result.stdout));
  assert.match(result.stdout,/RESULT: POB_HEADER_COMPAT_PASSED/);
  // Verify original fixture files were not rewritten.
  for (const [name,body] of Object.entries(scripts)) {
    assert.equal(await readFile(join(scratch,name),'utf8'),body);
  }
  console.log('RESULT: POB_HEADER_COMPAT_SMOKE_OK');
} finally {
  await rm(scratch,{recursive:true,force:true});
}
