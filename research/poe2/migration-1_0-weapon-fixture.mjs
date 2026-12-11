// SPDX-License-Identifier: GPL-3.0-only
// Independent, fixed synthetic weapon fixture comparison; not a public tool.
import {createHash} from 'node:crypto';
import {lstatSync,readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual as same,TextDecoder} from 'node:util';
import {decodePob2ImportForIdentity} from './import-build.mjs';
import {MIGRATION_1_0_PROFILE as P,decodeMigrationDeclarations} from './migration-1_0-profile.mjs';
import {verifyMigrationWeaponProof} from './migration-1_0-weapon-proof.mjs';
export const WEAPON_CASES=Object.freeze(['weapon-1','weapon-2','weapon-3']);
const marker='POB2_MIGRATION_1_0_WEAPON_V1\t', MAX=1024*1024;
const requireMatch=(ok,code)=>{if(!ok)throw Error('POB2_WEAPON_FIXTURE_'+code);};
const exact=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&
 Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const hash=b=>createHash('sha256').update(b).digest('hex');
const utf=b=>new TextDecoder('utf-8',{fatal:true}).decode(b);
const statKeys=['Armour','Evasion','Life','TotalDPS'];
const decimal=v=>typeof v==='string'&&v.length<=32&&/^(?:\d+(?:\.\d+)?)(?:[eE][+-]?\d+)?$/.test(v)&&Number.isFinite(Number(v));
const slots=['Weapon 1','Weapon 1 Swap','Weapon 1 Set 3'];
function records(stdout){
 requireMatch(typeof stdout==='string'&&Buffer.byteLength(stdout)<=MAX,'OUTPUT');
 const lines=stdout.split(/\r?\n/).filter(l=>l.startsWith('POB2_MIGRATION_1_0_WEAPON_V1'));
 requireMatch(lines.length===3,'COUNT');
 return lines.map((line,i)=>{
  requireMatch(line.startsWith(marker),'MARKER');
  let row;try{row=JSON.parse(line.slice(marker.length));}catch{throw Error('POB2_WEAPON_FIXTURE_RECORD');}
  requireMatch(exact(row,['set','native','skillId','enemyLevel','boss','stats','xmlSha256'])&&row.set===i+1&&
   row.skillId==='SparkPlayer'&&row.enemyLevel===60&&row.boss==='None'&&/^[a-f0-9]{64}$/.test(row.xmlSha256)&&
   exact(row.stats,statKeys)&&statKeys.every(k=>decimal(row.stats[k]))&&Number(row.stats.Life)>0&&Number(row.stats.TotalDPS)>0,'RECORD');
  return row;
 });
}
export function compareWeaponFixture(first,second,files){
 const capture=records(first),reimport=records(second);
 requireMatch(same(capture,reimport),'REIMPORT');
 requireMatch(exact(files,WEAPON_CASES),'FILES');
 let referenceSlots;
 for(const row of capture){
  const bytes=files['weapon-'+row.set];
  requireMatch(Buffer.isBuffer(bytes)&&bytes.length>0&&bytes.length<=MAX&&hash(bytes)===row.xmlSha256,'HASH');
  const xml=utf(bytes),d=decodeMigrationDeclarations(xml,'xml');
  const n=row.native,proof=verifyMigrationWeaponProof(d,n);
  requireMatch(d.expected.className==='Duelist'&&d.expected.level===60&&d.expected.autoLevel===false&&
   d.expected.activeSpec===1&&d.treeSpecs.length===1&&d.itemSets.length===1&&d.skillSets.length===1&&
   proof.selectedSet===1&&proof.effectiveSet===row.set&&proof.thirdSetUnlocked&&
   same(n.groupSets,[1,2,3].map(s=>s===row.set))&&same(n.weaponNodes,[[59779,3]])&&
   n.ascendancy==='Duelist1'&&n.paidPassives===1&&n.paidAscendancy===2&&n.convertedWeaponPoints===6,'CONTEXT');
  // Verify the saved path independently of the native flag and paid counts.
  let specs=0,items=0;
  decodePob2ImportForIdentity(xml,'xml',P,(stack,name,a)=>{
   const path=stack.join('/');
   if(path==='PathOfBuilding2/Tree'&&name==='Spec'){
    specs++;
    requireMatch(a.ascendancyInternalId==='Duelist1'&&same(a.nodes?.split(',').map(Number).sort((a,b)=>a-b),
      [34463,50042,50986,59779,62386]),'ASCENDANCY_PATH');
   }
   if(path==='PathOfBuilding2/Items'&&name==='Item')items++;
  });
  requireMatch(specs===1&&items===3,'FIXTURE_IDENTITY');
  const ids=slots.map(k=>n.loadedSlots[k]);
  requireMatch(ids.every(id=>Number.isSafeInteger(id)&&id>0)&&new Set(ids).size===3&&
   same(n.effectiveItems,[ids[row.set-1],0]),'EQUIPMENT');
  if(referenceSlots)requireMatch(same(referenceSlots,n.loadedSlots),'SAME_LOADOUT');
  else referenceSlots=n.loadedSlots;
 }
 for(const k of ['Armour','Evasion']){
  requireMatch(Number(capture[0].stats[k])===Number(capture[1].stats[k])&&
   Number(capture[2].stats[k])>Number(capture[0].stats[k]),'MODE3_EFFECT');
 }
 return {scope:'FIXED_ORDINARY_SET3_REIMPORT',profileId:P.id,records:capture,
  gui:'NOT_RUN',live:'NOT_RUN',gameLegality:'NOT_ESTABLISHED',freeMasterySupport:'NOT_ESTABLISHED'};
}
function read(path){
 const s=lstatSync(path);requireMatch(s.isFile()&&!s.isSymbolicLink()&&s.nlink===1&&s.size>0&&s.size<=MAX,'FILE');
 const b=readFileSync(path);requireMatch(b.length===s.size,'FILE');return b;
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1])){
 const [dir,...extra]=process.argv.slice(2);requireMatch(dir&&!extra.length,'ARGUMENTS');
 const files=Object.fromEntries(WEAPON_CASES.map(c=>[c,read(join(dir,'migration-'+c+'.xml'))]));
 const report=compareWeaponFixture(utf(read(join(dir,'capture.out'))),utf(read(join(dir,'reimport.out'))),files);
 console.log(JSON.stringify({result:'POB2_MIGRATION_1_0_WEAPON_REIMPORT_PASS',...report}));
}
