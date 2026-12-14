// SPDX-License-Identifier: GPL-3.0-only
// Fixed synthetic cases in the existing migration qualification. A different
// fresh source root, native binaries, HOME and Lua process for every trial.
import {qualifyPrimary} from './primary-qualification.mjs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {copyFileSync,mkdirSync,mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {join,resolve} from 'node:path';
import {deflateSync,inflateSync} from 'node:zlib';
import {KNIGHT,knightStages,swordSets} from './knight-profile.mjs';
import {verifyKnightSource} from './migration-1_0-evidence.mjs';
import {createKnightImporter,projectKnightStage} from './knight-stages.mjs';
import {checkMigrationReply,decodeMigrationTrial} from './migration-1_0-wire.mjs';
import {windowsQualificationEnvironment} from './windows-qualification-config.mjs';
import {runInspectionChild} from './inspect-process.mjs';
import {knightQualificationPlan} from './knight-qualification-plan.mjs';

const here=fileURLToPath(new URL('.',import.meta.url));
const loader=resolve(here,'../../scripts/lua/headless-compat.lua');
const windows=process.platform==='win32';
const binaries=windows?['luajit.exe','lua51.dll','lua-utf8.dll']:['luajit','lua-utf8.so'];
const digest=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
const git=(db,...args)=>execFileSync('git',['-c','core.autocrlf=false','-c','core.eol=lf','-c','core.filemode=false',
 '--git-dir='+db,...args],{encoding:'utf8',timeout:90000,windowsHide:true}).trim();

async function qualify(base,revision,plan){
 const db=join(base,'pob','.git'),archive=join(base,'dev.tar'),native=join(base,'native');
 assert.equal(git(db,'rev-parse',KNIGHT.pins.pob+'^{tree}'),KNIGHT.gitTree);
 git(db,'archive','--format=tar','--output='+archive,KNIGHT.pins.pob);
 const hashes=binaries.map(name=>digest(join(native,name)));
 let trials=0;
 async function fresh(script,input=null){
  const scratch=mkdtempSync(join(base,'k-')),tree=join(scratch,'inspect'),bin=join(scratch,'native');
  const cwd=join(tree,'src'),lua=join(tree,'runtime/lua');
  for(const dir of ['inspect','native','home/AppData/Local','home/AppData/Roaming','tmp'])
   mkdirSync(join(scratch,dir),{recursive:true});
  execFileSync(windows?'tar.exe':'tar',['-xf',archive,'-C',tree],{timeout:90000,windowsHide:true});
  for(const name of binaries)copyFileSync(join(native,name),join(bin,name));
  const check=()=>{
   verifyKnightSource(tree,KNIGHT.pins.pob);
   git(db,'--work-tree='+tree,'diff','--quiet',KNIGHT.pins.pob,'--');
   assert.deepEqual(binaries.map(name=>digest(join(bin,name))),hashes);
  };
  check();
  const env=windows?windowsQualificationEnvironment({work:scratch,systemRoot:process.env.SystemRoot,compatLoader:loader}):
   {CI:'true',HOME:join(scratch,'home'),TMPDIR:join(scratch,'tmp'),LC_ALL:'C',PATH:'/usr/bin:/bin',
    LUA_PATH:[cwd+'/?.lua',cwd+'/?/init.lua',lua+'/?.lua',lua+'/?/init.lua'].join(';'),
    LUA_INIT:'@'+loader,LUA_CPATH:bin+'/?.so'};
  const stdout=await runInspectionChild(join(bin,binaries[0]),[join(here,script)],{cwd,env,input,inputLimit:2*1024*1024});
  check();
  rmSync(scratch,{recursive:true});
  trials++;
  return stdout;
 }
 const fixture=await fresh('knight-fixture.lua');
 const {xml,observations,conditions,leech}=JSON.parse(fixture.trimEnd().split('\n').at(-1).split('KNIGHT_FIXTURES\t')[1]);
 const run=createKnightImporter(async bytes=>{
  const request=decodeMigrationTrial(bytes);
  assert.equal(request.profileId,KNIGHT.id);
  const result=await fresh('migration-1_0-gem-worker.lua',bytes);
  checkMigrationReply(result,request);
  return result;
 });
 const code=deflateSync(xml).toString('base64url');
 // Independent adapters share only immutable input. Each fresh() owns its
 // source, binaries, HOME, child and readback. Never overlap a trial with
 // its baseline or cold reimport. Wait for both suites before reporting.
 const [rate]=await Promise.all([
  replay(run,code,xml,observations,conditions,leech,plan),
  plan.primary?qualifyPrimary(fresh,code,mkdtempSync(join(base,'primary-'))):null
 ]);
 if(plan.name==='all'){
  console.log('POB2_KNIGHT_COLD_REIMPORT_PASS',JSON.stringify({revision,platform:process.platform,
   pins:KNIGHT.pins,hashes,trials,stages:knightStages,rate,conditions}));
 }else{
  console.log('POB2_KNIGHT_SHARD_PASS',JSON.stringify({revision,platform:process.platform,
   pins:KNIGHT.pins,hashes,trials,shard:plan.name,stages:plan.stages,rows:plan.rows,
   controls:plan.controls,primary:plan.primary,rate}));
 }
}
async function replay(run,code,xml,observations,conditions,leech,plan){
 const reimport=async args=>{
  const result=await run(...args);
  assert.equal(result.independentReimport,'VERIFIED');
  assert.equal(result.pins.pob,KNIGHT.pins.pob);
  assert.ok(Number(result.stats.TotalDPS)>0);
  return result;
 };
 const rows=[];
 for(const [i,level] of knightStages.entries()){
  if(!plan.stages.includes(level))continue;
  const obs=observations[i],id=obs.id;
  const projected=projectKnightStage(code,'code',level);
  const single=inflateSync(Buffer.from(projected.code,'base64url')).toString();
  const count=i<6?swordSets[id].length:1;
  for(let j=1;j<=count;j++){
   const changed=single.replace(/(<Gem [^>]+)\/>/,'$1><StatSetIndex grantedEffect="'+id+
    '" index="'+j+'"/><StatSetCalcsIndex grantedEffect="'+id+'" index="'+j+'"/></Gem>');
   const result=await reimport(j===1?[code,'code',level]:[changed,'xml']);
   const {context:c,stats:s}=result;
   assert.equal(c.characterLevel,level);
   assert.equal(c.enemyLevel,Math.min(level,85));
   assert.equal(c.skillId,id);
   assert.equal(c.sword.statSet,j);
   assert.equal(c.sword.rapidAttacks,level===90);
   assert.equal(c.boss,'None');
   assert.equal(c.sword.spiritBase,0);
   assert.ok(c.sword.manaPerSecond>0);
   for(const key of ['LifeLeechRate','ManaLeechRate','EnergyShieldLeechRate']){
    assert.ok(s[key]!==null&&Number(s[key])===0);
   }
   if(j===1){
    assert.equal(Number(s.Life),obs.life);
    assert.equal(Number(s.Mana),obs.mana);
    assert.equal(Number(s.Spirit),obs.spirit);
    assert.ok(Math.abs(Number(s.TotalDPS)-obs.dps)<1e-7);
   }
   const row={level,id,set:j,dps:s.TotalDPS,life:s.Life,spirit:s.Spirit,leech:s.LifeLeechRate,
    cost:c.sword.manaPerSecond,sha256:result.sourceSha256};
   rows.push(row);
   console.log('KNIGHT_MEASURED',JSON.stringify(row));
  }
 }
 assert.equal(rows.length,plan.rows);
 if(!plan.controls)return null;
 // Saved level, tree ordinal and each set ID are independent of the titles.
 const desktop=xml.replace('level="1" mainSocket','level="22" mainSocket')
  .replace('activeSpec="1"','activeSpec="4"').replace('activeItemSet="1"','activeItemSet="2"')
  .replace('activeSkillSet="1"','activeSkillSet="3"').replace('activeConfigSet="1"','activeConfigSet="44"')
  .replace('<ConfigSet id="4"','<ConfigSet id="44"')
  .replace(/<Calcs\b[^>]*>[\s\S]*?<\/Calcs>/,'')
  .replace(/<Gem [^>]*skillId="PerforatePlayer"[^>]*>/,tag=>tag.replace(/ (gemId|skillId|variantId)="[^"]*"/g,''));
 const packed=text=>deflateSync(text).toString('base64url');
 const loaded=await reimport([packed(desktop),'code']);
 const {characterLevel,spec,itemSet,skillSet,configSet,skillId,enemyLevel}=loaded.context;
 assert.deepEqual([characterLevel,spec,itemSet,skillSet,configSet,skillId,enemyLevel],[22,4,2,3,44,'PerforatePlayer',22]);
 // Unknown data lost on SaveDB must still fail, even in an inactive config.
 const lost=desktop.replace('</ConfigSet>','<Unsupported name="unsupported"/></ConfigSet>');
 await assert.rejects(run(packed(lost),'code'),/LOSSY_IMPORT/);
 const conflicting=desktop.replace('<ConfigSet id="1" title="Level 1">',
  '<ConfigSet id="1" title="Level 1"><Input name="enemyLevel" number="22"/>');
 await assert.rejects(run(packed(conflicting),'code'),/LOSSY_IMPORT/);
 const rippled=desktop.replace('Corroded Longsword','Rippled Longsword')
  .replace('Item Level: 1\nQuality: 0\nLevelReq: 0\nImplicits: 0',
   'Item Level: 16\nQuality: 0\nImplicits: 1\nHits have 12% chance to refresh Bleeding Duration');
 const hit=await reimport([packed(rippled),'code']);
 assert.equal(hit.limitations.bleedingRefresh,'NOT_MODELLED');
 await assert.rejects(run(packed(rippled.replace('12% chance','16% chance')),'code'),/UNPARSED_ITEM_MOD/);
 const unarmed=desktop.replaceAll('itemId="1" itemPbURL="" name="Weapon 1"','itemId="0" itemPbURL="" name="Weapon 1"');
 const disabled=await run(packed(unarmed),'code');
 assert.equal(disabled.independentReimport,'VERIFIED');
 assert.equal(disabled.limitations.mainSkill,'DISABLED_NO_WEAPON');
 assert.equal(disabled.context.skillId,'PerforatePlayer');
 assert.equal(disabled.stats.TotalDPS,null);
 assert.equal(disabled.stats.AverageDamage,null);
 const unknown=xml.replace(/<Gem [^>]*skillId="PerforatePlayer"[^>]*>/,tag=>
  tag.replace(/ (gemId|skillId|variantId)="[^"]*"/g,'').replace('Perforate','Definitely Unknown Gem'));
 await assert.rejects(run(packed(unknown),'code'),/GEM_IDENTITY/);
 const last=inflateSync(Buffer.from(projectKnightStage(code,'code',90).code,'base64url')).toString();
 const rapid=last
  .replace(/<Gem [^>]*skillId="SupportRapidAttacksPlayer"[^>]*>/,tag=>tag.replace(/ (gemId|skillId|variantId)="[^"]*"/g,''));
 assert.notEqual(rapid,last);
 assert.equal((await reimport([packed(rapid),'code'])).context.sword.rapidAttacks,true);
 const positive=await reimport([leech.xml,'xml']);
 const rate=Number(positive.stats.LifeLeechRate);
 assert.ok(rate>0&&Math.abs(rate-leech.rate)<1e-10);
 const [banner,honour,squire]=conditions;
 assert.ok(banner.active.CulturalBannerVaalPlayer&&banner.active.CulturalBannerVaalBloodPoolPlayer);
 assert.ok(honour.active.HonourboundBladeEmpowermentPlayer&&honour.active.HonourboundBladeShockwavePlayer);
 assert.equal(honour.honourboundValour,null);
 assert.equal(squire.active.SquireCompanionPlayer,true);
 for(const name of ['CommandSquireLeapSlamPlayer','CommandSquireShieldWallPlayer','CommandSquireWarcryPlayer'])
  assert.equal(squire.active[name],false);
 for(const test of conditions)assert.equal(test.uptime,'UNVERIFIED');
 const sample=inflateSync(Buffer.from(projectKnightStage(code,'code',1).code,'base64url')).toString();
 await assert.rejects(run(sample.replace('ChargedSlashPlayer','UnknownPlayer'),'xml'),/GEM_IDENTITY/);
 await assert.rejects(run(sample.replace('variantId="ChargedSlash"','variantId="Unknown"'),'xml'),/GEM_IDENTITY|LOSSY_IMPORT/);
 await assert.rejects(run(sample.replace('level="1" nameSpec','level="20" nameSpec'),'xml'),/GEM_REQUIREMENTS/);
 assert.equal(code,deflateSync(xml).toString('base64url'));
 return rate;
}
const [, , base, revision, shard='all', ...extra]=process.argv;
assert.ok(base&&/^[a-f0-9]{40}$/.test(revision)&&!extra.length,'INVALID_KNIGHT_QUALIFICATION_ARGUMENTS');
await qualify(resolve(base),revision,knightQualificationPlan(shard));
