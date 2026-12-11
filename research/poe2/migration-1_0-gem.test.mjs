// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {deflateSync,inflateSync} from 'node:zlib';
import {compareMigrationGemLevel,migrationGemMetrics} from './migration-1_0-gem.mjs';

const hash=s=>createHash('sha256').update(s).digest('hex');
const source='<PathOfBuilding2><Build targetVersion="0_1" level="25" className="Witch" characterLevelAutoMode="false" mainSocketGroup="1"/>'+
 '<Tree activeSpec="1"><Spec treeVersion="1_0" classInternalId="1" nodes="99"/></Tree>'+
 '<Config activeConfigSet="2"><ConfigSet id="2"><Input name="enemyLevel" number="25"/></ConfigSet></Config>'+
 '<Skills activeSkillSet="1"><SkillSet id="1"><Skill enabled="true" set1="true" set2="true" set3="true">'+
 '<Gem skillId="SparkPlayer" gemId="synthetic" variantId="test" level="1" enabled="true"/></Skill></SkillSet></Skills>'+
 '<Items activeItemSet="1" weaponSet="1"><ItemSet id="1" weaponSet="1"/></Items></PathOfBuilding2>';
const request={input:source,format:'xml',skillId:'SparkPlayer',level:2};
const marker='POB2_MIGRATION_GEM_TRIAL_V1\t';
const observed=(xml,level)=>({
 version:'0.25.0',tree:'1_0',target:'0_1',sourceSha256:hash(xml),structure:hash('same except level'),
 skillId:'SparkPlayer',gemLevel:level,className:'Witch',characterLevel:25,selectedSet:1,effectiveSet:1,
 spec:1,itemSet:1,skillSet:1,configSet:2,mainGroup:1,enemyLevel:25,skillPart:null,boss:'None',
 stats:Object.fromEntries(migrationGemMetrics.map(k=>[k,k==='Life'?'173':k==='TotalDPS'?String(level*20):null])),
});
function fixture(override) {
 let calls=0;
 return async bytes=>{
  const step=++calls;
  const {xml,level}=JSON.parse(bytes);
  const saved=level===undefined?xml:xml.replace('level="1" enabled=', 'level="'+level+'" enabled=');
  const row=observed(xml,Number(/level="(\d+)" enabled=/.exec(saved)[1]));
  if(level!==undefined) row.xml=saved;
  const reply=override?.(row,step)??{status:'OK',record:row};
  return marker+JSON.stringify(reply)+'\n';
 };
}
test('XML and code produce a matched component delta and a cold-checked code',async()=>{
 for(const input of [source,deflateSync(source).toString('base64url')]) {
  const result=await compareMigrationGemLevel({...request,input,format:input===source?'xml':'code'},fixture());
  assert.equal(result.status,'REIMPORT_VERIFIED');
  assert.equal(result.sourceSha256,hash(source));
  assert.equal(result.delta.TotalDPS,20);
  assert.equal(result.baseline.stats.Spirit,null);
  assert.ok(!Object.hasOwn(result.delta,'Spirit'));
  const xml=inflateSync(Buffer.from(result.artifact.code,'base64url')).toString('utf8');
  assert.equal(result.artifact.sha256,hash(xml));
  assert.equal(xml,source.replace('level="1" enabled=', 'level="2" enabled='));
 }
});
test('invalid operation preserves independently repeated original and withholds code',async()=>{
 const result=await compareMigrationGemLevel(request,fixture((row,step)=>{
  if(step===2) return {status:'REJECTED',reason:'MIGRATION_GEM_REQUIREMENTS'};
 }));
 assert.equal(result.status,'REFUSED'); assert.equal(result.reason,'MIGRATION_GEM_REQUIREMENTS');
 assert.equal(result.baseline.gemLevel,1); assert.equal(result.artifact,null);
});
test('refuse mixed versions, missing selection, duplicate config, and ambiguous gems before dispatch',async()=>{
 const inputs=[source.replace('treeVersion="1_0"','treeVersion="0_5"'),
  source.replace('activeConfigSet="2"','activeConfigSet="1"'),
  source.replace('</Config>','<ConfigSet id="2"/></Config>'),
  source.replace('skillId="SparkPlayer"','skillId="Other"'),
  source.replace('</Skill>',source.match(/<Gem [^>]*\/>/)[0]+'</Skill>')];
 for(const input of inputs) await assert.rejects(compareMigrationGemLevel({...request,input},()=>assert.fail('unexpected dispatch')),
  /INVALID_POB2_IMPORT|POB2_MIGRATION_(CONFIG_SET|SELECTION|GEM_IDENTITY)/);
});
test('reject native fallback, context/structure loss, wrong edited level, unstable baseline or unequal reimport',async()=>{
 const cases=[
  [1,r=>{r.effectiveSet=2;},/IDENTITY/], [1,r=>{r.configSet=1;},/IDENTITY/],
  [1,r=>{r.gemLevel=2;},/IDENTITY/], [2,r=>{r.gemLevel=1;},/INCOMPARABLE/],
  [2,r=>{r.structure=hash('lost equipment');},/INCOMPARABLE/],
  [2,r=>{r.boss='Pinnacle';},/INCOMPARABLE/], [3,r=>{r.stats.Life='200';},/BASELINE_REPEAT/],
  [4,r=>{r.stats.TotalDPS='99';},/REIMPORT/], [4,r=>{r.sourceSha256=hash('other');},/IDENTITY/],
  [1,r=>{r.stats.TotalDPS='NaN';},/METRICS/],
 ];
 for(const [when,mutate,error] of cases) {
  await assert.rejects(compareMigrationGemLevel(request,fixture((r,step)=>{if(step===when)mutate(r);})),error);
 }
});
