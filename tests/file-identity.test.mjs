import test from 'node:test';
import assert from 'node:assert/strict';
import {lstat,mkdtemp,open,rm,writeFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {constants} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {sameFileIdentity,sameFileSnapshot,protectedReadFlags} from '../src/file-identity.mjs';
import {Lab} from '../src/lab.mjs';

test('identity rejects adjacent 64-bit values that round to the same Number',()=>{
 const a={dev:1n,ino:2n**60n,size:10n,mtimeNs:2n**60n,ctimeNs:2n**60n};
 assert.equal(Number(a.ino),Number(a.ino+1n));
 assert.equal(sameFileIdentity(a,{...a,ino:a.ino+1n}),false);
 assert.equal(sameFileSnapshot(a,{...a,mtimeNs:a.mtimeNs+1n}),false);
 assert.equal(sameFileSnapshot(a,{...a,ctimeNs:a.ctimeNs+1n}),false);
 assert.equal(sameFileSnapshot(a,{...a,size:11n}),false);
 assert.equal(sameFileIdentity(a,{...a,size:11n}),true);
 assert.equal(sameFileSnapshot(a,{...a}),true);
 assert.equal(sameFileIdentity({dev:1,ino:2},{dev:1,ino:2}),false);
 assert.equal(sameFileSnapshot({dev:1n,ino:2n},{dev:1n,ino:2n}),false);
 assert.equal(sameFileSnapshot(a,null),false);
});
test('actual named and opened BigIntStats agree, exact identity drift blocks source before engine',async t=>{
 const root=await mkdtemp(join(tmpdir(),'pob-exact-identity-'));
 try{
  const file=join(root,'Synthetic.xml');await writeFile(file,'<PathOfBuilding/>');
  const handle=await open(file,'r'),proto=Object.getPrototypeOf(handle),original=proto.stat;
  try{
   assert.equal(sameFileSnapshot(await lstat(file,{bigint:true}),await handle.stat({bigint:true})),true);
  }finally{await handle.close();}
  let injected=0;
  const mock=t.mock.method(proto,'stat',async function(options){
   const result=await original.call(this,options);
   assert.equal(options?.bigint,true);injected++;
   result.ino+=1n;return result;
  });
  try{
   const lab=new Lab({buildsDir:root});
   await assert.rejects(lab.withRealHeadlessRead('Synthetic.xml',async()=>assert.fail('engine reached')),/BUILD_CHANGED_DURING_READ/);
   assert.equal(injected,1);assert.equal(lab.busy,false);
  }finally{mock.mock.restore();}
 }finally{await rm(root,{recursive:true,force:true});}
});

test('protected opens preserve Windows flags and prevent FIFO open stalls on POSIX',async()=>{
 if(process.platform==='win32'){
  assert.equal(protectedReadFlags(),constants.O_RDONLY);
  assert.equal(protectedReadFlags({followTrustedExecutable:true}),constants.O_RDONLY);
  return; // POSIX FIFO is not a Windows primitive or Windows acceptance.
 }
 assert.ok((protectedReadFlags()&constants.O_NONBLOCK)!==0);
 assert.ok((protectedReadFlags()&constants.O_NOFOLLOW)!==0);
 assert.equal(protectedReadFlags({followTrustedExecutable:true})&constants.O_NOFOLLOW,0);
 const root=await mkdtemp(join(tmpdir(),'pob-nonblocking-open-'));
 try{
  const file=join(root,'Synthetic.xml');await writeFile(file,'<PathOfBuilding/>');
  const before=await lstat(file,{bigint:true});assert.ok(before.isFile());
  await rm(file);
  const fifo=spawnSync('mkfifo',[file],{encoding:'utf8',timeout:3000});
  assert.equal(fifo.status,0,fifo.error?.message??fifo.stderr);
  // Recreate the lstat/open race deterministically and bound the probe in a
  // separate process so a blocking-open regression cannot hang the test run.
  const code=`import assert from 'node:assert/strict';
import {open} from 'node:fs/promises';
import {protectedReadFlags} from ${JSON.stringify(new URL('../src/file-identity.mjs',import.meta.url).href)};
for(const options of [{},{followTrustedExecutable:true}]){
 const h=await open(process.argv[1],protectedReadFlags(options));
 try{assert.equal((await h.stat()).isFile(),false);assert.equal((await h.stat()).isFIFO(),true);}
 finally{await h.close();}
}`;
  const probe=spawnSync(process.execPath,['--input-type=module','-e',code,file],{encoding:'utf8',timeout:5000});
  assert.equal(probe.status,0,probe.error?.message??probe.stderr);
 }finally{await rm(root,{recursive:true,force:true});}
});
