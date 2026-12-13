// SPDX-License-Identifier: GPL-3.0-only
// Owner-local utility. Never loaded by the gateway. Only official desktop programs
// may be opened. Fetched upstream code is data and is never checked out or run.
import {createHash} from 'node:crypto';
import {execFileSync,spawn} from 'node:child_process';
import {createReadStream,existsSync,lstatSync,mkdirSync,mkdtempSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createInterface} from 'node:readline/promises';

const lab='D:\\PoB-Lab-Git';
const games={
 poe1:['Path of Building Community','Path of Building.exe','PathOfBuilding'],
 poe2:['Path of Building Community (PoE2)','Path of Building-PoE2.exe','PathOfBuilding-PoE2']
};
const text=file=>readFileSync(file,'utf8');
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
const sha=v=>typeof v==='string'&&/^[0-9a-f]{40}$/.test(v);
const semver=/^(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})$/;
function ordinary(path,dir=false){
 const f=lstatSync(path);
 check(!f.isSymbolicLink()&&(dir?f.isDirectory():f.isFile()),'Ожидался обычный файл или каталог');
}
export function versionOf(xml,desktop=false){
 const tags=xml.match(/<Version\b[^>]*>/g)??[];
 const attr=key=>tags[0]?.match(new RegExp('\\s'+key+'="([^"]+)"'))?.[1];
 const v=attr('number');
 check(tags.length===1&&semver.test(v)&&(!desktop||(attr('platform')==='win32'&&attr('branch')==='master')),
  'Не удалось распознать стабильную версию');
 return v;
}
export function tagCommit(list,version){
 check(semver.test(version),'Неверная версия');
 const ref='refs/tags/v'+version;
 const refs=new Map();
 for(const line of list.trim().split(/\r?\n/)){
  const [id,name,...more]=line.split('\t');
  check(sha(id)&&!more.length&&(name===ref||name===ref+'^{}')&&!refs.has(name),'Нет однозначного официального тега');
  refs.set(name,id);
 }
 check(refs.has(ref),'Тег не найден');
 return refs.get(ref+'^{}')??refs.get(ref);
}
export function decide(current,version,commit){
 check(sha(current.pin)&&sha(commit)&&semver.test(current.version)&&semver.test(version),'Не удалось сверить версии');
 if(current.channel==='dev'&&version===current.version){
  check(commit===current.release,'Изменился официальный тег. Проверьте его происхождение');
  return 'DISTINCT_CHANNEL';
 }
 if(current.pin===commit){
  check(current.version===version,'Номер и ревизия расходятся');
  return 'SAME';
 }
 const a=current.version.split('.').map(Number), b=version.split('.').map(Number);
 const diff=b.map((v,i)=>v-a[i]).find(Boolean);
 check(diff>0,diff<0?'Версия GUI старше профиля. Откат пропущен':'Тег той же версии указывает на другой код. Требуется разбор');
 return 'PREPARE';
}
function desktop(game){
 check(Object.hasOwn(games,game),'Неизвестная игра');
 const [dir,exe,name]=games[game], cwd=join(process.env.APPDATA,dir);
 const file=join(cwd,'manifest.xml');
 ordinary(cwd,true);ordinary(file);ordinary(join(cwd,exe));
 return {game,cwd,exe:join(cwd,exe),version:versionOf(text(file),true),
  remote:'https://github.com/PathOfBuildingCommunity/'+name+'.git'};
}
export function poe2Baseline(stable,primary){
 const pinOf=source=>source.match(/\bpob:\s*'([0-9a-f]{40})'/)?.[1];
 const version=stable.match(/engineVersion:\s*'([^']+)'/)?.[1];
 const channel=primary.match(/\bchannel:\s*'([^']+)'/)?.[1];
 const pin=pinOf(primary),release=pinOf(stable);
 check(sha(pin)&&sha(release)&&semver.test(version)&&channel==='dev','Неизвестный формат или канал основного профиля PoE 2');
 return {version,pin,channel,release};
}
function baseline(game){
 if(game==='poe1'){
  const lock=JSON.parse(text(join(lab,'docs','UPSTREAM_LOCK.json')));
  const version=versionOf(text(join(lab,'vendor','PathOfBuilding','manifest.xml')));
  const head=text(join(lab,'vendor','PathOfBuilding','.git','HEAD')).trim();
  check(sha(head)&&head===lock.pob_engine.commit,'Установленная копия движка PoE 1 расходится с закреплённой версией');
  return {version,pin:head,lock};
 }
 const dir=join(lab,'research','poe2');
 return poe2Baseline(text(join(dir,'migration-1_0-profile.mjs')),text(join(dir,'primary-profile.mjs')));
}
function git(dir,...args){
 const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>!/^GIT_/i.test(key)));
 Object.assign(env,{GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'NUL',GIT_TERMINAL_PROMPT:'0',GIT_ALLOW_PROTOCOL:'https'});
 return execFileSync('git.exe',['-c','core.autocrlf=false','-c','core.eol=lf','-c','tar.umask=0022',
  '-c','credential.helper=','-c','core.hooksPath=NUL','-c','http.followRedirects=false','--no-replace-objects',...args],
  {cwd:dir,env,windowsHide:true,stdio:['ignore','pipe','pipe'],timeout:240000,maxBuffer:32*1024*1024,encoding:'utf8'}).trim();
}
export async function hashArchive(path){
 ordinary(path);
 const hash=createHash('sha256');
 for await(const part of createReadStream(path))hash.update(part);
 return hash.digest('hex');
}
export function metadata(version,versions){
 const target=versions.match(/^\s*liveTargetVersion\s*=\s*"(\d+_\d+)"\s*$/m)?.[1];
 const trees=versions.match(/^\s*treeVersionList\s*=\s*\{([^}]+)\}/m)?.[1];
 const tree=trees?.match(/"(\d+_\d+)"\s*,?\s*$/)?.[1];
 check(semver.test(version)&&target&&tree,'Неизвестный формат GameVersions.lua');
 return {version,target,tree};
}
function archiveBlob(dir,path){
 const bytes=execFileSync('tar.exe',['-xOf','source.tar',path],{cwd:dir,windowsHide:true,timeout:30000,maxBuffer:32*1024*1024});
 return createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
}
function proposedLock(original,commit,version){
 const lock=structuredClone(original);
 lock.pob_engine.commit=commit;
 lock.note='Proposed v'+version+' source only. Integration and runtime NOT_RUN.';
 return lock;
}
const json=(dir,name,obj)=>writeFileSync(join(dir,name),JSON.stringify(obj,null,2)+'\n',{flag:'wx'});
export function sourceFiles(game,tree){
 const files={manifest:'manifest.xml',versions:'src/GameVersions.lua',gems:'src/Data/Gems.lua',
  tree:'src/TreeData/'+tree+'/tree.lua',loader:'src/HeadlessWrapper.lua',build:'src/Modules/Build.lua'};
 if(game==='poe2')Object.assign(files,{swords:'src/Data/Bases/sword.lua',attacks:'src/Data/Skills/act_str.lua',other:'src/Data/Skills/other.lua'});
 return files;
}
async function pack(dir,app,old,commit){
 const {version,game,remote}=app;
 const ref='refs/tags/v'+version;
 git(dir,'init','--bare','--quiet','objects.git');
 const g=(...args)=>git(dir,'--git-dir=objects.git',...args);
 g('fetch','--quiet','--depth=1','--no-tags','--no-recurse-submodules',remote,ref);
 check(g('rev-parse','FETCH_HEAD^{commit}')===commit,'Тег изменился во время загрузки');
 check(versionOf(g('show',commit+':manifest.xml'))===version,'Манифест не соответствует тегу');
 const meta=metadata(version,g('show',commit+':src/GameVersions.lua'));
 const files=sourceFiles(game,meta.tree);
 const tree=g('rev-parse',commit+'^{tree}');
 check(sha(tree),'Не удалось прочитать Git-дерево');
 const listing=g('ls-tree','-r',commit);
 check(!/^(?:120000|160000) /m.test(listing),'В источнике есть ссылки или подмодули');
 g('archive','--format=tar','--output=source.tar',commit);
 const blobs={};
 for(const [key,path] of Object.entries(files)){
  const id=g('rev-parse',commit+':'+path);
  check(sha(id)&&archiveBlob(dir,path)===id,'Несовпадение байтов '+path);
  blobs[key]=id;
 }
 const receipt={state:'PREPARED_ONLY',game,remote,ref,commit,tree,base:old.pin,meta,files,blobs,
  archiveSha256:await hashArchive(join(dir,'source.tar'))};
 if(game==='poe1'){
  json(dir,'UPSTREAM_LOCK.proposed.json',proposedLock(old.lock,commit,version));
 }
 json(dir,'candidate.json',receipt);
}
export async function reusable(dir,{game,version,remote},pin,commit,baseLock){
 ordinary(dir,true);
 const path=join(dir,'candidate.json');ordinary(path);
 const r=JSON.parse(text(path));
 if(r?.state!=='PREPARED_ONLY'||r.game!==game||r.base!==pin||r.commit!==commit||
    r.ref!=='refs/tags/v'+version||r.remote!==remote||!sha(r.tree)||r.meta?.version!==version||
    !/^\d+_\d+$/.test(r.meta.tree)||!/^\d+_\d+$/.test(r.meta.target))return false;
 for(const [key,file] of Object.entries(sourceFiles(game,r.meta.tree))){
  if(r.files?.[key]!==file||!sha(r.blobs?.[key]))return false;
 }
 if(game==='poe1'){
  if(!baseLock)return false;
  const lock=proposedLock(baseLock,commit,r.meta.version);
  const proposed=join(dir,'UPSTREAM_LOCK.proposed.json');
  ordinary(proposed);
  if(JSON.stringify(lock)!==JSON.stringify(JSON.parse(text(proposed))))return false;
 }
 return r.archiveSha256===await hashArchive(join(dir,'source.tar'));
}
async function prepare(game){
 const app=desktop(game),old=baseline(game);
 const base=join(process.env.LOCALAPPDATA,'PoB-Lab','Updates');
 mkdirSync(base,{recursive:true});ordinary(base,true);
 const tag='refs/tags/v'+app.version;
 console.log('Сверяю официальный тег v'+app.version+' …');
 const commit=tagCommit(git(base,'ls-remote','--tags',app.remote,tag,tag+'^{}'),app.version);
 const decision=decide(old,app.version,commit);
 if(decision==='DISTINCT_CHANNEL'){
  console.log('Официальный тег совпал с проверенным релизом. Основной профиль Lab использует более поздний dev-коммит '+old.pin+'. Релиз его не заменяет.');return;
 }
 if(decision==='SAME'){
  console.log('Стабильный источник уже закреплён в PoB-Lab. Загрузка пропущена.');return;
 }
 const dest=join(base,game+'-'+commit+'-from-'+old.pin);
 if(existsSync(dest)){
  check(await reusable(dest,app,old.pin,commit,old.lock),'Копия уже есть, но данные не совпадают. Сохранена для разбора.');
  console.log('Архив уже подготовлен и совпал с локальной записью.');console.log(dest);return;
 }
 const tmp=mkdtempSync(join(base,'staging-'));
 console.log('Готовлю отдельную копию '+game+' '+app.version+' …');
 try{
  await pack(tmp,app,old,commit);
  rmSync(join(tmp,'objects.git'),{recursive:true,force:true});
  check(desktop(game).version===app.version&&JSON.stringify(baseline(game))===JSON.stringify(old),'Версия изменилась за время подготовки');
  renameSync(tmp,dest);
 }finally{
  if(existsSync(tmp)){ordinary(tmp,true);rmSync(tmp,{recursive:true,force:true});}
 }
 console.log('Кандидат для PoB-Lab готов. Работающий движок не переключался.');console.log(dest);
}
function status(){
 for(const game of Object.keys(games)){
  try{
   const app=desktop(game),old=baseline(game);
   console.log(game+'   PoB Windows '+app.version+'   •   источник Lab '+(old.channel??'stable')+' '+old.version+'   '+old.pin.slice(0,9));
  }catch(err){console.log(game+'   '+err.message);}
 }
 console.log('Версии из файлов. Для проверки работающего профиля используйте pob_status.');
}
async function start(game){
 const app=desktop(game);
 console.log('В самом PoB выберите Check for Update → Update Ready → Update. Сохраните открытый билд перед перезапуском.');
 await new Promise((ok,fail)=>{
  const proc=spawn(app.exe,[],{cwd:app.cwd,detached:true,stdio:'ignore'});
  proc.once('error',fail);
  proc.once('spawn',()=>{proc.unref();ok();});
 });
}
async function main(args){
 check(process.platform==='win32','Требуется Windows');
 if(args.length===1&&args[0]==='status')return status();
 if(args.length===2&&args[0]==='prepare')return prepare(args[1]);
 check(!args.length,'Допустимые команды — status, prepare poe1, prepare poe2');
 const ui=createInterface({input:process.stdin,output:process.stdout});
 try{
  for(;;){
   console.log('\nPoB · Быстрое обновление\n');status();
   console.log('\n1   Открыть PoB 1 для штатного обновления\n2   Открыть PoB 2 для штатного обновления');
   console.log('3   Подготовить для Lab версию PoB 1 из Windows\n4   Подготовить для Lab версию PoB 2 из Windows');
   console.log('5   Обновить сведения       0   Выйти');
   const n=(await ui.question('Ваш выбор > ')).trim();
   if(n==='0')break;
   try{
    if(n==='1'||n==='2')await start('poe'+n);
    if(n==='3'||n==='4')await prepare(n==='3'?'poe1':'poe2');
   }catch(e){console.error('Остановлено. '+e.message);}
  }
 }finally{ui.close();}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 main(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=1;});
}
