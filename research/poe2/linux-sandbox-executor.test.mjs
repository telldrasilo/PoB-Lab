// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,realpath,readlink,chmod} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFile,spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {setTimeout as delay} from 'node:timers/promises';
import {createLinuxSandboxExecutor,validateSandboxOuterUid} from './linux-sandbox-executor.mjs';
import {encodeWorkerRequest} from './readonly-worker.mjs';
const code=await readFile(new URL('./fixtures/public/oracle25.pob.txt',import.meta.url),'utf8');
const input=encodeWorkerRequest(code,'code');
const available=process.platform==='linux'&&process.getuid()!==0&&['/usr/bin/timeout','/usr/bin/prlimit','/usr/bin/bwrap'].every(existsSync);
const options={skip:!available?'requires Linux non-root namespace tools':false};
async function fixture(source){
 const root=await realpath(await mkdtemp(join(tmpdir(),'pob2-sandbox-test-')));
 const codeRoot=join(root,'code'),snapshot=join(root,'snapshot');
 await mkdir(join(codeRoot,'research/poe2'),{recursive:true});
 await mkdir(snapshot,{mode:0o700});
 await mkdir(join(snapshot,'home'),{mode:0o700});await mkdir(join(snapshot,'tmp'),{mode:0o700});
 await mkdir(join(snapshot,'inspect/src'),{recursive:true});
 await writeFile(join(snapshot,'inspect/src/Launch.lua'),'unchanged engine source');
 await writeFile(join(codeRoot,'research/poe2/linux-readonly-worker.mjs'),source);
 await writeFile(join(root,'host-only'),'private test sentinel');
 return {root,codeRoot,snapshot};
}
const readRequest="let received='';for await(const chunk of process.stdin)received+=chunk;JSON.parse(received);";
test('actual fixed worker has private PID/net/filesystem and readonly project with resource limits',options,async()=>{
 const f=await fixture(`
 import {readFile,readlink,writeFile,access,statfs} from 'node:fs/promises';
 import {writeSync} from 'node:fs';
 ${readRequest}
 let readonly=false,hostHidden=true,controlBlocked=false;
 try{writeSync(3,Buffer.from('worker cannot write supervisor status'));}catch{controlBlocked=true;}
 try{await writeFile('/project/unexpected','x');}catch(e){readonly=e.code==='EROFS';}
 for(const path of ['/workspace','/home','/etc']){try{await access(path);hostHidden=false;}catch(e){if(e.code!=='ENOENT')throw e;}}
 const denied=[];for(const path of ['/work/inspect/src/Launch.lua','/new-root-file','/dev/new-device-file']){
  try{await writeFile(path,'must refuse');denied.push(false);}catch(e){denied.push(e.code==='EROFS');}
 }
 const temporary=[];for(const path of ['/tmp','/work/home','/work/tmp']){
  await writeFile(path+'/only-private','ok');
  const fs=await statfs(path);temporary.push({path,bytes:fs.bsize*fs.blocks,type:fs.type,readback:await readFile(path+'/only-private','utf8')});
 }
 process.stdout.write(JSON.stringify({pid:process.pid,ppid:process.ppid,guardian:await readFile('/proc/1/status','utf8'),net:await readlink('/proc/self/ns/net'),
 pidns:await readlink('/proc/self/ns/pid'),readonly,hostHidden,controlBlocked,netdev:await readFile('/proc/net/dev','utf8'),
 routes:await readFile('/proc/net/route','utf8'),
 limits:await readFile('/proc/self/limits','utf8'),home:process.env.HOME,tmp:process.env.TMPDIR,denied,temporary,
 readonlyInput:process.argv.at(-1)==='--readonly-input',
 secret:process.env.POB2_SANDBOX_TEST_SECRET??null}));
 `);
 const previous=process.env.POB2_SANDBOX_TEST_SECRET;process.env.POB2_SANDBOX_TEST_SECRET='must-not-cross';
 try{
  const execute=await createLinuxSandboxExecutor(f);
  const result=JSON.parse((await execute(f.snapshot,input)).toString('utf8'));
  assert.ok(Number.isSafeInteger(result.pid)&&result.pid>1);assert.equal(result.ppid,1);
  assert.match(result.guardian,/^Pid:\s+1$/m);assert.match(result.guardian,/^PPid:\s+0$/m);
  assert.notEqual(result.net,await readlink('/proc/self/ns/net'));
  assert.notEqual(result.pidns,await readlink('/proc/self/ns/pid'));
  assert.ok(result.netdev.trim().split('\n').slice(2).every(x=>/^\s*lo:/.test(x)));
  assert.equal(result.routes.trim().split('\n').length,1);
  assert.equal(result.readonly,true);assert.equal(result.hostHidden,true);assert.equal(result.secret,null);
  assert.equal(result.controlBlocked,true);
  assert.equal(result.home,'/work/home');assert.equal(result.tmp,'/work/tmp');
  assert.match(result.limits,/Max address space\s+4294967296\s+4294967296/);
  assert.match(result.limits,/Max file size\s+2097152\s+2097152/);
  assert.match(result.limits,/Max cpu time\s+120\s+120/);
  assert.match(result.limits,/Max processes\s+64\s+64/);
  assert.deepEqual(result.denied,[true,true,true]);assert.equal(result.readonlyInput,true);
  assert.deepEqual(result.temporary.map(x=>({path:x.path,bytes:x.bytes,type:x.type,readback:x.readback})),
   ['/tmp','/work/home','/work/tmp'].map(path=>({path,bytes:16777216,type:0x01021994,readback:'ok'})));
  await assert.rejects(readFile(join(f.snapshot,'tmp/only-private')),e=>e.code==='ENOENT');
  assert.equal(await readFile(join(f.snapshot,'inspect/src/Launch.lua'),'utf8'),'unchanged engine source');
  assert.equal(await readFile(join(f.root,'host-only'),'utf8'),'private test sentinel');
 }finally{
  if(previous===undefined)delete process.env.POB2_SANDBOX_TEST_SECRET;else process.env.POB2_SANDBOX_TEST_SECRET=previous;
  await rm(f.root,{recursive:true,force:true});
 }
});
test('observed outer UID guard rejects host root, broad or ambiguous maps and caller mismatch',()=>{
 assert.equal(validateSandboxOuterUid(1000,undefined,1000),1000);
 assert.equal(validateSandboxOuterUid(0,'         0       1000          1\n',1000),1000);
 for(const [uid,map,expected] of [
  [undefined,undefined],[null,undefined],['1000',undefined],[-1,undefined],[1.5,undefined],
  [4294967295,undefined],[1000,undefined,1001],
  [0,undefined],[0,'0 0 1'],[0,'0 0 4294967295'],[0,'0 1000 2'],
  [0,'0 1000 1\n1 2000 1'],[0,'1 1000 1'],[0,'0 9999999999 1'],[0,'0 1000 1',2000]])
  assert.throws(()=>validateSandboxOuterUid(uid,map,expected),/POB2_SANDBOX_CONFIG_INVALID/);
 // Production reads getuid()/uid_map itself; no caller-supplied map enters
 // construction. Nested executor support is not a deployment prerequisite.
});
test('fixed network probe precedes private mounts and failed request never selects another backend',options,async()=>{
 const f=await fixture(`${readRequest}process.exit(2);`);
 try{
  const helper=join(f.root,'selection.mjs');
  await writeFile(helper,`
   import assert from 'node:assert/strict';
   import childProcess from 'node:child_process';import {syncBuiltinESMExports} from 'node:module';
   const calls=[],originalSpawn=childProcess.spawn;
   childProcess.spawn=(command,args,options)=>{
    if(command==='/usr/bin/timeout')calls.push({command,args});
    return originalSpawn(command,args,options);
   };syncBuiltinESMExports();
   const {createLinuxSandboxExecutor}=await import(${JSON.stringify(new URL('./linux-sandbox-executor.mjs',import.meta.url).href)});
   const execute=await createLinuxSandboxExecutor({codeRoot:${JSON.stringify(f.codeRoot)}});
   await assert.rejects(execute(${JSON.stringify(f.snapshot)},Buffer.from(${JSON.stringify(input.toString('base64'))},'base64')),
    e=>e.message==='INSPECT_CLOSE_UNCONFIRMED'&&e.diagnostic==='SANDBOX_PROCESS_FAILED');
   process.stdout.write(JSON.stringify(calls));
  `);
  const result=await promisify(execFile)(process.execPath,[helper],
   {env:{PATH:'/usr/bin:/bin',LC_ALL:'C'},timeout:20000,maxBuffer:32768});
  const calls=JSON.parse(result.stdout),probes=calls.slice(0,-1),request=calls.at(-1);
  assert.ok(probes.length===1||probes.length===2);
  assert.equal(probes[0].args.includes('/usr/bin/unshare'),false);
  if(probes.length===2)assert.equal(probes[1].args.includes('/usr/bin/unshare'),true);
  for(const call of probes){
   assert.equal(call.args.at(-3),'probe');
   assert.equal(call.args.includes(f.codeRoot),false);assert.equal(call.args.includes(f.snapshot),false);
  }
  assert.equal(request.args.at(-3),'worker');
  assert.equal(request.args.includes('/usr/bin/unshare'),probes.at(-1).args.includes('/usr/bin/unshare'));
  assert.ok(request.args.includes(f.codeRoot)&&request.args.includes(f.snapshot));
  for(const {command,args} of calls){
   assert.equal(command,'/usr/bin/timeout');
   assert.equal(args.includes('--share-net'),args.includes('/usr/bin/unshare'));
   assert.ok(args.indexOf('/usr/bin/prlimit')>args.indexOf('/usr/bin/bwrap'));
   assert.ok(args.indexOf('/usr/bin/prlimit')<args.lastIndexOf('/runtime/node'));
   assert.ok(args.includes('--as-pid-1')&&args.includes('--disable-userns')&&args.includes('--nproc=64'));
  }
 }finally{await rm(f.root,{recursive:true,force:true});}
});
test('namespace init completion kills a detached harmless descendant before result delivery',options,async()=>{
 const f=await fixture(`
 import {spawn} from 'node:child_process';import {readFile} from 'node:fs/promises';
 import {setTimeout as delay} from 'node:timers/promises';${readRequest}
 const child=spawn('/runtime/node',['--max-old-space-size=64','-e',
  'const fs=require("node:fs");let n=0;setInterval(()=>fs.writeFileSync("/work/tmp/heartbeat",String(++n)),20)'],
  {detached:true,stdio:['ignore','inherit','inherit']});child.unref();
 let started=false;for(let n=0;n<100;n++){try{if(Number(await readFile('/work/tmp/heartbeat','utf8'))>2){started=true;break;}}catch{}await delay(10);}
 if(!started)process.exit(2);
 process.stdout.write(JSON.stringify({descendant:child.pid}),()=>process.exit(0));
 `);
 try{
  const execute=await createLinuxSandboxExecutor({...f,timeoutMs:3000});
  const started=performance.now();
  const result=JSON.parse((await execute(f.snapshot,input)).toString('utf8'));
  assert.ok(result.descendant>2);
  // This child runs indefinitely and retains stdout/stderr. Their close,
  // required for execute() to return, proves it did not outlive namespace init.
  assert.ok(performance.now()-started<2500);
  await assert.rejects(readFile(join(f.snapshot,'tmp/heartbeat')),e=>e.code==='ENOENT');
 }finally{await rm(f.root,{recursive:true,force:true});}
});
test('timeout and excess output never release a reply or claim a verified scope',options,async()=>{
 for(const [source,diagnostic] of [
  [`${readRequest}process.on('SIGTERM',()=>{});while(true){}`,'SANDBOX_TIMEOUT'],
  [`${readRequest}process.stdout.write(Buffer.alloc(1048577,120));`,'SANDBOX_OUTPUT_LIMIT']]){
  const f=await fixture(source);
  let closed=false;
  try{
   const execute=await createLinuxSandboxExecutor({...f,timeoutMs:1000});
   await assert.rejects(execute(f.snapshot,input),e=>{
    closed=e.message==='INSPECT_CLOSE_UNCONFIRMED'&&e.diagnostic===diagnostic;return closed;
   });
  }finally{
   // Expected diagnostics arrive after outer pipe closure. An unresolved
   // scope retains its fixture for diagnosis and must keep UNIT unverified.
   if(closed)await rm(f.root,{recursive:true,force:true});
  }
 }
});
for(const action of ['death','stall'])test('guardian stops busy worker and detached descendant after controller '+action,{...options,timeout:15000},async()=>{
 const f=await fixture(`
  import {spawn} from 'node:child_process';import {readFile} from 'node:fs/promises';
  import {setTimeout as delay} from 'node:timers/promises';${readRequest}
  const child=spawn('/runtime/node',['--max-old-space-size=64','-e',
   'const fs=require("node:fs");let n=0;setInterval(()=>fs.writeFileSync("/work/tmp/heartbeat",String(++n)),20)'],
   {detached:true,stdio:['ignore','inherit','inherit']});child.unref();
  let ready=false;for(let n=0;n<100;n++){try{if(Number(await readFile('/work/tmp/heartbeat','utf8'))>2){ready=true;break;}}catch{}await delay(10);}
  if(!ready)process.exit(2);process.stdout.write('WORKER_READY'+String.fromCharCode(10));
  process.on('SIGTERM',()=>{});while(true){}
 `);
 let controller,closed,tracked=[],watcherPid,scopePid;
 async function observe(pid){
  try{
   const raw=await readFile('/proc/'+pid+'/stat','utf8'),end=raw.lastIndexOf(')'),fields=raw.slice(end+2).trim().split(/\s+/);
   return {pid,name:raw.slice(raw.indexOf('(')+1,end),state:fields[0],start:fields[19]};
  }catch(e){
   // A task can disappear after /proc/<pid>/stat was opened: Linux then
   // returns ESRCH on read. Both disappearance cases mean this PID is gone;
   // permission and all other read failures remain unconfirmed.
   if(e.code==='ENOENT'||e.code==='ESRCH')return null;throw e;
  }
 }
 async function allStopped(excludeController=false){
  for(const previous of tracked.filter(x=>!excludeController||x.pid!==controller?.pid)){
   const current=await observe(previous.pid);
   if(current&&current.start===previous.start&&!['Z','X'].includes(current.state))return false;
  }
  return true;
 }
 try{
  const helper=join(f.root,'controller.mjs');
  await writeFile(helper,`
   import childProcess from 'node:child_process';import {syncBuiltinESMExports} from 'node:module';
   const originalSpawn=childProcess.spawn;
   childProcess.spawn=(command,args,options)=>{
    const worker=command==='/usr/bin/timeout'&&args.at(-3)==='worker';
    // Simulate a lost OS parent-death link only in this test, and delay its
    // outer watchdog. The unchanged 2500 ms guardian must independently stop
    // the namespace by controller EOF or its timer; ordinary tests retain
    // the complete production command and all backup mechanisms.
    if(worker){args=args.filter(x=>x!=='--die-with-parent');args[2]='10s';}
    const child=originalSpawn(command,args,options);
    if(worker){
     process.stdout.write('WATCHER '+child.pid+String.fromCharCode(10));let status='',output='';
     child.stdio[3].on('data',bytes=>{
      status+=bytes.toString('utf8');const rows=status.split(String.fromCharCode(10));status=rows.pop();
      for(const line of rows){const data=JSON.parse(line);if(Number.isSafeInteger(data['child-pid']))process.stdout.write('SCOPE '+data['child-pid']+String.fromCharCode(10));}
     });
     child.stdout.on('data',bytes=>{output+=bytes.toString('utf8');if(output.includes('WORKER_READY'))process.stdout.write('READY'+String.fromCharCode(10));});
    }
    return child;
   };
   syncBuiltinESMExports();
   const {createLinuxSandboxExecutor}=await import(${JSON.stringify(new URL('./linux-sandbox-executor.mjs',import.meta.url).href)});
   const execute=await createLinuxSandboxExecutor({codeRoot:${JSON.stringify(f.codeRoot)},timeoutMs:2500});
   await execute(${JSON.stringify(f.snapshot)},Buffer.from(${JSON.stringify(input.toString('base64'))},'base64'));
  `);
  controller=spawn(process.execPath,[helper],{env:{PATH:'/usr/bin:/bin',LC_ALL:'C'},stdio:['ignore','pipe','pipe']});
  closed=new Promise(ok=>controller.once('close',ok));
  await new Promise((ok,bad)=>{
   const timer=setTimeout(()=>bad(Error('controller readiness timeout')),5000);
   let seen='';controller.stdout.on('data',bytes=>{
    seen+=bytes.toString('utf8');
    watcherPid=Number(/^WATCHER ([1-9][0-9]*)$/m.exec(seen)?.[1]);
    scopePid=Number(/^SCOPE ([1-9][0-9]*)$/m.exec(seen)?.[1]);
    if(Number.isSafeInteger(watcherPid)&&Number.isSafeInteger(scopePid)&&/^READY$/m.test(seen)){clearTimeout(timer);ok();}
   });
   controller.once('error',e=>{clearTimeout(timer);bad(e);});
   controller.once('exit',()=>{clearTimeout(timer);bad(Error('controller exited before ready'));});
   controller.stderr.resume();
  });
  // Only exact PIDs of this helper's watcher and namespace init are observed.
  // This works without optional /proc/task/children kernel support and never
  // scans unrelated host processes. PID1 death also kills its live descendant.
  tracked=(await Promise.all([controller.pid,watcherPid,scopePid].map(observe))).filter(Boolean);
  assert.ok(tracked.length===3&&tracked.every(x=>!['Z','X'].includes(x.state)),'controller, external watcher and namespace init must be alive');
  controller.kill(action==='death'?'SIGKILL':'SIGSTOP');
  const deadline=Date.now()+(action==='death'?2000:4500);
  while(!await allStopped(action==='stall')&&Date.now()<deadline)await delay(25);
  assert.equal(await allStopped(action==='stall'),true,'guardian must stop the scope before the 10-second outer watchdog');
  if(action==='stall'){
   assert.equal((await observe(controller.pid)).state,'T','controller and its own timer must remain stopped with the input pipe open');
   controller.kill('SIGCONT');
  }
  await closed;
 }finally{
  if(controller&&controller.exitCode===null&&controller.signalCode===null){
   if(!tracked.length)tracked=(await Promise.all([controller.pid,watcherPid,scopePid].filter(Number.isSafeInteger).map(observe))).filter(Boolean);
   controller.kill('SIGCONT');controller.kill('SIGKILL');await closed;
  }
  const deadline=Date.now()+7500;
  while(!await allStopped()&&Date.now()<deadline)await delay(25);
  if(await allStopped())await rm(f.root,{recursive:true,force:true});
 }
});
test('invalid input and nonprivate or overlapping configuration refuse before execution',options,async()=>{
 const f=await fixture(`${readRequest}process.stdout.write('unexpected');`);
 try{
  const execute=await createLinuxSandboxExecutor(f);
  await assert.rejects(execute(f.snapshot,Buffer.from('{}')),/POB2_WORKER_PROTOCOL_INVALID/);
  await chmod(f.snapshot,0o755);
  await assert.rejects(execute(f.snapshot,input),/POB2_SANDBOX_CONFIG_INVALID/);
  await chmod(f.snapshot,0o700);
  await assert.rejects(execute(f.codeRoot,input),/POB2_SANDBOX_CONFIG_INVALID/);
  await assert.rejects(createLinuxSandboxExecutor({...f,timeoutMs:120001}),/POB2_SANDBOX_CONFIG_INVALID/);
 }finally{await rm(f.root,{recursive:true,force:true});}
});
