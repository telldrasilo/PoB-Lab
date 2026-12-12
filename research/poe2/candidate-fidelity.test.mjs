// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,lstat,unlink,link,symlink,rm,rename,chmod} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {readCapturedFile,prepareCapturedCandidate,privateEvidenceDigest,verifyCandidateReimport} from './candidate-fidelity.mjs';
import {decodeNativeDeclarations} from './native-declarations.mjs';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const xml='<PathOfBuilding2><Build targetVersion="0_1" level="20" className="Witch" characterLevelAutoMode="false" mainSocketGroup="1"/><Tree activeSpec="1"><Spec treeVersion="0_5" classInternalId="1" ascendancyInternalId="" secondaryAscendClassId="0" nodes="4739,54447"/></Tree><Skills activeSkillSet="1"><SkillSet id="1"><Skill enabled="true"><Gem skillId="SparkPlayer" gemId="Metadata/Items/Gems/SkillGemSpark" variantId="Spark" level="2" quality="0" enabled="true"/></Skill></SkillSet></Skills><Items activeItemSet="1" useSecondWeaponSet="false"><ItemSet id="1" useSecondWeaponSet="false"/></Items></PathOfBuilding2>';
const bytes=Buffer.from(xml),dec=decodeNativeDeclarations(xml,'xml');
test('candidate preflight independently checks exact declarations, identity and bytes',()=>{
 assert.deepEqual(prepareCapturedCandidate(bytes,dec.expected,dec.declarations),{sha256:hash(bytes),size:bytes.length});
 assert.throws(()=>prepareCapturedCandidate(Buffer.from(xml.replace('level="2"','level="3"')),dec.expected,dec.declarations),/POB2_CANDIDATE_REIMPORT_MISMATCH/);
 for(const bad of [Buffer.alloc(0),Buffer.from([255]),Buffer.from(xml.replaceAll('PathOfBuilding2','PathOfBuilding')),
  Buffer.from(xml.replace('level="20"','level="21"')),Buffer.alloc(1024*1024+1)])
  assert.throws(()=>prepareCapturedCandidate(bad,dec.expected,dec.declarations),/POB2_CANDIDATE_INVALID/);
 assert.equal(privateEvidenceDigest(bytes),hash(bytes));
 assert.throws(()=>privateEvidenceDigest(Buffer.alloc(0)),/POB2_CANDIDATE_INVALID/);
 assert.throws(()=>privateEvidenceDigest(Buffer.alloc(512*1024+1)),/POB2_CANDIDATE_INVALID/);
});
test('readback requires same private precreated file, bounded bytes and single link', {skip:process.platform!=='linux'},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'pob2-capture-'));
 const path=join(dir,'fixed'),other=join(dir,'other');
 try{
  await writeFile(path,'',{flag:'wx',mode:0o600});
  const initial=await lstat(path,{bigint:true});
  assert.equal((await readCapturedFile(path,initial,8)).length,0);
  await writeFile(path,'abcdefgh');
  assert.equal((await readCapturedFile(path,initial,8)).toString(),'abcdefgh');
  await assert.rejects(readCapturedFile(path,initial,7),/POB2_CANDIDATE_INVALID/);
  await link(path,other);
  await assert.rejects(readCapturedFile(path,initial,8),/POB2_CANDIDATE_INVALID/);
  await unlink(other);await chmod(path,0o644);
  await assert.rejects(readCapturedFile(path,initial,8),/POB2_CANDIDATE_INVALID/);
  await chmod(path,0o600);await rename(path,other);
  await symlink(other,path);
  await assert.rejects(readCapturedFile(path,initial,8),/POB2_CANDIDATE_INVALID/);
  await unlink(path);await writeFile(path,'abcdefgh',{mode:0o600,flag:'wx'});
  await assert.rejects(readCapturedFile(path,initial,8),/POB2_CANDIDATE_INVALID/);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('cold candidate parity checks every field, provenance and private semantic evidence',()=>{
 const sourceSha256='a'.repeat(64),candidateSha256='b'.repeat(64),evidenceSha256='c'.repeat(64);
 const state={game:'poe2',sourceSha256,declaredActiveStructure:'VERIFIED_NATIVE_ACTIVE_SUBSET',
  structuralVerification:'PARTIAL',game1_0:'UNVERIFIED',observation:{stats:{TotalDPS:20,Life:100}},
  structure:{skillGroups:[{index:1,gems:[{level:3}]}]},inventory:[{itemId:1,quality:20}]};
 const result={game:'poe2',status:'APPLIED',baseline:{...state},after:state,
  candidatePersistence:'NOT_PERFORMED',independentReimport:'NOT_RUN'};
 const receipt={result,candidateSha256,evidenceSha256},reloaded={...structuredClone(state),sourceSha256:candidateSha256};
 assert.equal(verifyCandidateReimport(receipt,reloaded,evidenceSha256).independentReimport,'VERIFIED_SYNTHETIC_LINUX_SUBSET');
 for(const mutate of [s=>s.sourceSha256=sourceSha256,s=>s.observation.stats.Life=101,
  s=>s.structure.skillGroups[0].gems[0].level=2,s=>s.inventory[0].quality=19,
  s=>s.declaredActiveStructure='OTHER',s=>s.extra=true]){
  const altered=structuredClone(reloaded);mutate(altered);
  assert.throws(()=>verifyCandidateReimport(receipt,altered,evidenceSha256),/POB2_CANDIDATE_REIMPORT_MISMATCH/);
 }
 assert.throws(()=>verifyCandidateReimport(receipt,reloaded,'d'.repeat(64)),/POB2_CANDIDATE_REIMPORT_MISMATCH/);
 assert.throws(()=>verifyCandidateReimport({...receipt,result:{...result,status:'REJECTED'}},reloaded,evidenceSha256),/POB2_CANDIDATE_REIMPORT_MISMATCH/);
});
