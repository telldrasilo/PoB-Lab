// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {MIGRATION_CASES,compareMigrationRecords,readMigrationRecords} from './migration-1_0-evidence.mjs';
const marker='POB2_MIGRATION_1_0_CASE_V1\t';
const names=['Witch','Duelist','Shadow'],ids=[1,3,4];
function fixtures(){
 const files={},rows=MIGRATION_CASES.map((c,i)=>{
  const xml='<PathOfBuilding2><Build targetVersion="0_1" level="25" className="'+names[i]+'" characterLevelAutoMode="false" mainSocketGroup="1"/>'+
   '<Tree activeSpec="1"><Spec treeVersion="1_0" classInternalId="'+ids[i]+'" nodes="100"/></Tree>'+
   '<Skills activeSkillSet="1"><SkillSet id="1"><Skill enabled="true" set1="true" set2="true" set3="true"/></SkillSet></Skills>'+
   '<Items activeItemSet="1" weaponSet="1"><ItemSet id="1" weaponSet="1"/></Items></PathOfBuilding2>';
  files[c]=Buffer.from(xml);
  return {case:c,version:'0.25.0',tree:'1_0',target:'0_1',className:names[i],classId:ids[i],level:25,
   mainGroup:1,itemSet:1,skillSet:1,selectedSet:1,effectiveSet:1,thirdSetUnlocked:false,skillId:'SparkPlayer',
   enemyLevel:25,boss:'None',xmlSha256:createHash('sha256').update(xml).digest('hex'),
   stats:{Life:'300',EnergyShield:'0',Mana:'100',Int:'20',TotalDPS:'10.000000000000002',AverageDamage:'5',Speed:'2',ManaCost:'3'}};
 });return {files,rows};
}
const output=rows=>rows.map(r=>marker+JSON.stringify(r)).join('\n');
test('complete fixed capture, XML identity and independent repeat record comparison',()=>{
 const {files,rows}=fixtures(),capture=output(rows);
 const r=compareMigrationRecords(capture,'startup\n'+capture+'\n',files);
 assert.deepEqual(r.records,rows);assert.equal(r.gui,'NOT_RUN');assert.equal(r.thirdSetPositive,'NOT_RUN');
 assert.equal(r.gamePatch,'UNVERIFIED');
});
test('reject missing, duplicate, wrong-version, wrong-class or condition and invalid numeric rows',()=>{
 const {rows}=fixtures();
 for(const changed of [rows.slice(1),[...rows,rows[0]],rows.slice().reverse()])assert.throws(()=>readMigrationRecords(output(changed)));
 for(const patch of [{version:'0.24.0'},{tree:'0_5'},{classId:4},{effectiveSet:3},{thirdSetUnlocked:true},
  {enemyLevel:26},{boss:'Boss'},{stats:{...rows[0].stats,TotalDPS:'0'}},
  {stats:{...rows[0].stats,Life:null}},{stats:{...rows[0].stats,Speed:'Infinity'}},{extra:true}]){
  const changed=[{...rows[0],...patch},...rows.slice(1)];assert.throws(()=>readMigrationRecords(output(changed)));
 }
});
test('reject changed cold measurement, wrong XML digest and semantically different XML with its own digest',()=>{
 const {files,rows}=fixtures(),capture=output(rows);
 assert.throws(()=>compareMigrationRecords(capture,output([{...rows[0],stats:{...rows[0].stats,TotalDPS:'10.000000000000004'}},...rows.slice(1)]),files),/REIMPORT_MISMATCH/);
 const changed={...files,witch:Buffer.from(files.witch.toString().replace('level="25"','level="26"'))};
 assert.throws(()=>compareMigrationRecords(capture,capture,changed),/FIXTURE_HASH/);
 const matching=[{...rows[0],xmlSha256:createHash('sha256').update(changed.witch).digest('hex')},...rows.slice(1)];
 assert.throws(()=>compareMigrationRecords(output(matching),output(matching),changed),/FIXTURE_IDENTITY/);
});
