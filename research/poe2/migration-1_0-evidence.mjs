// SPDX-License-Identifier: GPL-3.0-only
// Fixed synthetic candidate proof. No production profile admission or tool.
import {createHash} from 'node:crypto';
import {lstatSync,readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual,TextDecoder} from 'node:util';
import {MIGRATION_1_0_PROFILE as P,decodeMigrationDeclarations} from './migration-1_0-profile.mjs';

import {KNIGHT} from './knight-profile.mjs';
export const MIGRATION_CASES=Object.freeze(['witch','duelist','shadow']);
const names=Object.freeze(['Witch','Duelist','Shadow']);
const marker='POB2_MIGRATION_1_0_CASE_V1\t';
const MAX=1024*1024;
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const blob=bytes=>createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
const insist=(test,code)=>{if(!test)throw Error('POB2_MIGRATION_'+code);};
const exact=(value,keys)=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&
 Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
const integer=(n,max)=>Number.isSafeInteger(n)&&n>=1&&n<=max;
const keys=['case','version','tree','target','className','classId','level','mainGroup','itemSet','skillSet',
 'selectedSet','effectiveSet','thirdSetUnlocked','skillId','enemyLevel','boss','xmlSha256','stats'];
const fields=['Life','EnergyShield','Mana','Int','TotalDPS','AverageDamage','Speed','ManaCost'];
const positive=['Life','Mana','TotalDPS','AverageDamage','Speed'];
const numberText=v=>typeof v==='string'&&v.length<=32&&/^(?:\d+(?:\.\d+)?)(?:[eE][+-]?\d+)?$/.test(v)&&Number.isFinite(Number(v));
const utf=bytes=>new TextDecoder('utf-8',{fatal:true}).decode(bytes);
function readBounded(path,max=MAX){
 const st=lstatSync(path);
 insist(st.isFile()&&!st.isSymbolicLink()&&st.nlink===1&&st.size>0&&st.size<=max,'FILE');
 const bytes=readFileSync(path);insist(bytes.length===st.size,'FILE');return bytes;
}
export function verifyMigrationSource(stage,pin){
 verifyProfile(stage,pin,P);
}
export function verifyKnightSource(stage,pin){
 verifyProfile(stage,pin,KNIGHT);
}
function verifyProfile(stage,pin,P){
 insist(pin===P.pins.pob,'SOURCE_PIN');
 for(const [path,expected] of [
  ['manifest.xml',P.sourceBlobs.manifest],['src/GameVersions.lua',P.sourceBlobs.versions],
  ['src/Data/Gems.lua',P.sourceBlobs.gems],['src/TreeData/1_0/tree.lua',P.sourceBlobs.tree],
  ...(P===KNIGHT?[
   ['src/Data/Bases/sword.lua',P.sourceBlobs.swords],['src/Data/Skills/act_str.lua',P.sourceBlobs.attacks],
   ['src/Data/Skills/other.lua',P.sourceBlobs.other],
  ]:[]),
 ])insist(blob(readBounded(join(stage,path),16*MAX))===expected,'SOURCE_BLOB');
}
export function readMigrationRecords(stdout){
 insist(typeof stdout==='string'&&Buffer.byteLength(stdout)<=MAX,'OUTPUT_LIMIT');
 const lines=stdout.split(/\r?\n/).filter(s=>s.startsWith('POB2_MIGRATION_1_0_CASE_V1'));
 insist(lines.length===MIGRATION_CASES.length,'MARKER_COUNT');
 return lines.map((line,i)=>{
  insist(line.startsWith(marker),'MARKER');
  let row;try{row=JSON.parse(line.slice(marker.length));}catch{throw Error('POB2_MIGRATION_RECORD');}
  insist(exact(row,keys)&&row.case===MIGRATION_CASES[i]&&row.version===P.engineVersion&&
   row.tree===P.treeVersion&&row.target===P.targetVersion&&row.className===names[i]&&
   row.classId===P.classIds[names[i]]&&row.level===25&&integer(row.mainGroup,128)&&
   integer(row.itemSet,2147483647)&&integer(row.skillSet,2147483647)&&row.selectedSet===1&&
   row.effectiveSet===1&&row.thirdSetUnlocked===false&&row.skillId==='SparkPlayer'&&
   row.enemyLevel===25&&row.boss==='None'&&/^[a-f0-9]{64}$/.test(row.xmlSha256)&&
   exact(row.stats,fields)&&fields.every(k=>numberText(row.stats[k]))&&
   positive.every(k=>Number(row.stats[k])>0),'RECORD');
  return row;
 });
}
export function compareMigrationRecords(first,second,files){
 const capture=readMigrationRecords(first),reimport=readMigrationRecords(second);
 insist(isDeepStrictEqual(capture,reimport),'REIMPORT_MISMATCH');
 insist(exact(files,MIGRATION_CASES),'FIXTURE_SET');
 for(const row of capture){
  const bytes=files[row.case];
  insist(Buffer.isBuffer(bytes)&&bytes.length>0&&bytes.length<=MAX&&sha(bytes)===row.xmlSha256,'FIXTURE_HASH');
  const d=decodeMigrationDeclarations(utf(bytes),'xml');
  insist(d.expected.className===row.className&&d.expected.level===row.level&&
   d.expected.treeVersion===row.tree&&d.expected.targetVersion===row.target&&
   d.expected.autoLevel===false&&d.expected.activeSpec===1&&d.selectedWeaponSet===row.selectedSet&&
   d.mainGroup===row.mainGroup&&d.activeItemSet===row.itemSet&&d.activeSkillSet===row.skillSet&&
   d.treeSpecs.length===1&&d.treeSpecs[0].weaponNodes.length===0,'FIXTURE_IDENTITY');
  const group=d.skillSets.find(s=>s.id===row.skillSet)?.groups[row.mainGroup-1];
  insist(group?.enabled===true&&group.sets[0]===true,'FIXTURE_SKILL_SET');
 }
 return {scope:'FIXED_1_0_SYNTHETIC_STARTUP_AND_COLD_REIMPORT',profileId:P.id,pins:P.pins,
  records:capture,gui:'NOT_RUN',live:'NOT_RUN',gamePatch:'UNVERIFIED',thirdSetPositive:'NOT_RUN'};
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1])){
 const [action,dir,pin,...extra]=process.argv.slice(2);
 insist(dir&&extra.length===0,'ARGUMENTS');
 if(action==='source')verifyMigrationSource(dir,pin);
 else if(action==='compare'&&pin===undefined){
  const files=Object.fromEntries(MIGRATION_CASES.map(c=>[c,readBounded(join(dir,'migration-'+c+'.xml'))]));
  const report=compareMigrationRecords(utf(readBounded(join(dir,'capture.out'))),utf(readBounded(join(dir,'reimport.out'))),files);
  console.log(JSON.stringify({result:'POB2_MIGRATION_1_0_COLD_REIMPORT_PASS',...report}));
 }else insist(false,'ARGUMENTS');
}
