// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {decodePob2ImportForIdentity,MAX_IMPORT_INPUT_BYTES} from './import-build.mjs';
import {MIGRATION_1_0_PROFILE} from './migration-1_0-profile.mjs';
import {migrationGemMetrics} from './migration-1_0-gem.mjs';
import {decodeMigrationTrial,encodeMigrationFrame,decodeMigrationFrame,checkMigrationReply,
 MIGRATION_TRIAL_REQUEST_LIMIT,MIGRATION_TRIAL_XML_LIMIT,MIGRATION_TRIAL_REPLY_LIMIT} from './migration-1_0-wire.mjs';
const xml='<PathOfBuilding2><Build targetVersion="0_1" level="25" className="Witch" characterLevelAutoMode="false" mainSocketGroup="1"/>'+
 '<Tree activeSpec="1"><Spec treeVersion="1_0" classInternalId="1" nodes="99"/></Tree>'+
 '<Config activeConfigSet="2"><ConfigSet id="2"><Input name="enemyLevel" number="25"/></ConfigSet></Config>'+
 '<Skills activeSkillSet="1"><SkillSet id="1"><Skill enabled="true" set1="true" set2="true" set3="true">'+
 '<Gem skillId="SparkPlayer" gemId="synthetic" variantId="test" level="1" enabled="true"/></Skill></SkillSet></Skills>'+
 '<Items activeItemSet="1" weaponSet="1"><ItemSet id="1" weaponSet="1"/></Items></PathOfBuilding2>';
const id={projectRevision:'a'.repeat(40),codeDigest:'b'.repeat(64),runtimeDigest:'c'.repeat(64)};
const base={xml,skillId:'SparkPlayer'};
const bytes=r=>Buffer.from(JSON.stringify(r));
const hash=s=>createHash('sha256').update(s).digest('hex');
const marker='POB2_MIGRATION_GEM_TRIAL_V1\t';
const reply=r=>marker+JSON.stringify(r)+'\n';
const record=(n=1)=>({version:'0.25.0',tree:'1_0',target:'0_1',sourceSha256:hash(xml),structure:hash('same'),
 skillId:'SparkPlayer',gemLevel:n,className:'Witch',characterLevel:25,selectedSet:1,effectiveSet:1,
 spec:1,itemSet:1,skillSet:1,configSet:2,mainGroup:1,enemyLevel:25,skillPart:null,boss:'None',
 stats:Object.fromEntries(migrationGemMetrics.map(k=>[k,k==='Life'?'173':null]))});
test('all existing native operation envelopes have stable bytes and exact frame identity',()=>{
 const supported=xml.replace('</Skill>','<Gem skillId="SupportRapidCastingPlayer" level="1" enabled="false"/></Skill>');
 const ranger=xml.replace('SparkPlayer','LightningArrowPlayer');
 for(const r of [base,{...base,level:2},{...base,export:true},{...base,export:false},
  {...base,xml:supported,support:{skillId:'SupportRapidCastingPlayer'}},
  {...base,xml:supported,support:{skillId:'SupportRapidCastingPlayer',enabled:true}},
  {xml:ranger,skillId:'LightningArrowPlayer',campaign:'act1-unclaimed',level:2},
  {design:'ranger-lightning-arrow-campaign'}]){
  const b=bytes(r);
  assert.deepEqual(decodeMigrationTrial(b),r);
  assert.deepEqual(decodeMigrationFrame(encodeMigrationFrame(id,b),id),b);
 }
});
test('distinct migration frame admits bounded decoded XML over the public input cap without changing it',()=>{
 const large=xml.replace('</PathOfBuilding2>', '<Notes>'+ 'a'.repeat(70000)+'</Notes></PathOfBuilding2>');
 assert.ok(Buffer.byteLength(large)>MAX_IMPORT_INPUT_BYTES);
 assert.throws(()=>decodePob2ImportForIdentity(large,'xml',MIGRATION_1_0_PROFILE),/INVALID_POB2_IMPORT/);
 const b=bytes({...base,xml:large});
 assert.deepEqual(decodeMigrationFrame(encodeMigrationFrame(id,b),id),b);
 assert.throws(()=>decodeMigrationTrial(bytes({...base,xml:'x'.repeat(MIGRATION_TRIAL_XML_LIMIT+1)})));
 assert.throws(()=>decodeMigrationTrial(Buffer.alloc(MIGRATION_TRIAL_REQUEST_LIMIT+1)));
});
test('reject ambiguous JSON, invalid bytes, unsupported operations and non-PoE2 decoded XML',()=>{
 for(const r of [{...base,level:0},{...base,level:21},{...base,level:2.1},
  {...base,level:2,export:true},{...base,support:null},{...base,support:{skillId:'Other'}},
  {...base,support:{skillId:'SupportRapidCastingPlayer',enabled:'true'}},
  {...base,export:'true'},{...base,campaign:'act1-unclaimed'},
  {...base,skillId:'Other'},{...base,path:'x'},{design:'other'}, {design:'ranger-lightning-arrow-campaign',xml},
  {...base,xml:xml.replace('treeVersion="1_0"','treeVersion="0_5"')},
  {...base,xml:'<!DOCTYPE x>'+xml},{...base,xml:xml+'\uD800'}])
  assert.throws(()=>decodeMigrationTrial(bytes(r)),/WIRE_INVALID/);
 for(const b of [Buffer.from(' '+JSON.stringify(base)),Buffer.from(JSON.stringify(base)+'\n'),
  Buffer.from('{"skillId":"Other",'+JSON.stringify(base).slice(1)),Buffer.from([255,255]),Buffer.alloc(0)])
  assert.throws(()=>decodeMigrationTrial(b),/WIRE_INVALID/);
});
test('frame identities never select runtime or accept historical/mismatched frames',()=>{
 const b=bytes(base),frame=encodeMigrationFrame(id,b);
 for(const k of ['projectRevision','codeDigest','runtimeDigest'])
  assert.throws(()=>decodeMigrationFrame(frame,{...id,[k]:'d'.repeat(id[k].length)}),/IDENTITY_MISMATCH/);
 assert.throws(()=>decodeMigrationFrame(Buffer.concat([Buffer.from('old-header'),b]),id));
 assert.throws(()=>decodeMigrationFrame(frame.subarray(0,10),id));
 const altered=Buffer.from(frame);altered[0]=0;
 assert.throws(()=>decodeMigrationFrame(altered,id),/IDENTITY_MISMATCH/);
});
test('native trial reply is correlated to actual decoded source, active context and requested edit',()=>{
 checkMigrationReply(reply({status:'OK',record:record()}),base);
 checkMigrationReply(reply({status:'REJECTED',reason:'MIGRATION_GEM_REQUIREMENTS'}),{...base,level:2});
 const changed={...record(2),xml:xml.replace('level="1" enabled=','level="2" enabled=')};
 checkMigrationReply(reply({status:'OK',record:changed}),{...base,level:2});
 for(const r of [{...record(),sourceSha256:hash('other')},{...record(),effectiveSet:2},
  {...record(),gemLevel:2},{...record(),stats:{...record().stats,Life:'NaN'}}])
  assert.throws(()=>checkMigrationReply(reply({status:'OK',record:r}),base));
 assert.throws(()=>checkMigrationReply(reply({status:'OK',record:{...changed,gemLevel:3}}),{...base,level:2}));
 assert.throws(()=>checkMigrationReply(reply({status:'REJECTED',reason:'unbounded details'}),base));
 assert.throws(()=>checkMigrationReply('x'.repeat(MIGRATION_TRIAL_REPLY_LIMIT+1),base));
 assert.throws(()=>checkMigrationReply(reply({status:'OK',record:record()})+'tail',base));
 checkMigrationReply(reply({status:'REJECTED',reason:'MIGRATION_DESIGN'}),{design:'ranger-lightning-arrow-campaign'});
 assert.throws(()=>checkMigrationReply(reply({status:'OK',record:record()}),{design:'ranger-lightning-arrow-campaign'}));
});
