// SPDX-License-Identifier: GPL-3.0-only
// Public-only qualification in a disposable Windows work area. This is not
// Windows production sandbox qualification and never accepts caller builds.
import {strict as assert} from 'node:assert';
import {cp,mkdir,mkdtemp,readFile,realpath,rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {basename,dirname,join,resolve} from 'node:path';
import {experimentProfile} from './build-experiment-contract.mjs';
import {qualifyBuildExperiments} from './build-experiment-qualification.mjs';
import {prepareHistoricalControl} from './build-experiment-historical-control.mjs';
import {runExperimentWorker} from './build-experiment-worker.mjs';
import {windowsQualificationEnvironment} from './windows-qualification-config.mjs';

const [engineSource,nativeSource,only='']=process.argv.slice(2);
assert.ok(process.platform==='win32' && engineSource && nativeSource);
const project=await realpath(process.cwd());
const temp=await realpath(tmpdir());
const work=await mkdtemp(join(temp,'pob2-public-experiment-'));
const path=(...parts)=>join(work,...parts);
const sha=async file=>createHash('sha256').update(await readFile(file)).digest('hex');
const native={
 'luajit.exe':'f01a36755834d8c08ee6a5e9c0097db3c0e56b80bee37dbd698cdfe64e21c366',
 'lua51.dll':'aeaf1599f896be876c5e5fade9ec66b71f0fe300cbff0ea1daf0b7c9201ceb67',
 'lua-utf8.dll':'a273ddab83202c975aab4b4a10b587b1bc3dab5e1cc6ba8729a1816f454dafd3',
};
const files={
 'Data/Gems.lua':experimentProfile.gemsSha256,
 'TreeData/0_5/tree.lua':experimentProfile.treeSha256,
};
const confirm=async (directory,pins)=>{
 for(const [name,expected] of Object.entries(pins)) assert.equal(await sha(join(directory,name)),expected,name+' digest');
};
let closeUnconfirmed=false;
try {
 await mkdir(path('inspect'));
 // Extract the accepted commit itself. Local worktree files or a similarly
 // named release directory cannot supply different calculator modules.
 const pin=experimentProfile.engineSha;
 const engineTree=execFileSync('git',['--no-replace-objects','-C',resolve(engineSource),'rev-parse',pin+'^{tree}'],{encoding:'utf8'}).trim();
 assert.match(engineTree,/^[a-f0-9]{40}$/);
 execFileSync('git',['--no-replace-objects','-C',resolve(engineSource),'-c','core.autocrlf=false','-c','core.eol=lf','archive','--format=tar','-o',path('engine.tar'),pin],{timeout:60000});
 execFileSync('tar.exe',['-xf',path('engine.tar'),'-C',path('inspect')],{timeout:90000});
 await mkdir(path('native'));
 for(const name of Object.keys(native)) await cp(join(resolve(nativeSource),name),path('native',name));
 for(const dir of ['Roaming','Local']) await mkdir(path('home','AppData',dir),{recursive:true});
 await mkdir(path('tmp'));
 const cwd=path('inspect','src');
 await confirm(cwd,files);
 await confirm(path('native'),native);
 const env=windowsQualificationEnvironment({work,systemRoot:process.env.SystemRoot,
  compatLoader:join(project,'scripts','lua','headless-compat.lua')});
 const executable=path('native','luajit.exe');
 const runIsolatedTrial=wire=>runExperimentWorker(wire,{project,cwd,env,executable});
 const runHistoricalReference=await prepareHistoricalControl({project,work,executable,cwd,env});
 const results=await qualifyBuildExperiments({runIsolatedTrial,runHistoricalReference,project,only,
  onCase:({case:name,records,unique})=>console.log(JSON.stringify({result:'POE2_EXPERIMENT_MATRIX_PASS',case:name,records,unique}))});
 await confirm(cwd,files);
 await confirm(path('native'),native);
 console.log(JSON.stringify({result:'POE2_PUBLIC_EXPERIMENT_WINDOWS_HEADLESS_PASS',
  engine:experimentProfile.engineSha,engineTree,results}));
} catch (error) {
 closeUnconfirmed=error?.message==='INSPECT_CLOSE_UNCONFIRMED';
 throw error;
} finally {
 const canonical=await realpath(work);
 assert.ok(dirname(canonical).toLowerCase()===temp.toLowerCase() &&
  /^pob2-public-experiment-[A-Za-z0-9]+$/.test(basename(canonical)));
 if(!closeUnconfirmed) await rm(canonical,{recursive:true,force:false});
}
