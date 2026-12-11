// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareNativeFixture,readNativeIdentity,verifyNativeFixture} from './native-import-check.mjs';
const xml=Buffer.from('<?xml version="1.0" encoding="UTF-8"?>\n<PathOfBuilding2><Build targetVersion="0_1" level="20" className="Witch" characterLevelAutoMode="false"/><Tree activeSpec="1"><Spec treeVersion="0_5" classInternalId="1"/></Tree><Skills/><Notes>Пример</Notes></PathOfBuilding2>');
const row='POB2_NATIVE_IDENTITY_R2\tpoe2\t20\tWitch\t0_1\tfalse\t1\t0_5';
test('native synthetic bytes round-trip and two observed identities must match',()=>{
 const prepared=prepareNativeFixture(xml);
 assert.deepEqual(Buffer.from(prepared.xml,'utf8'),xml);
 assert.deepEqual(verifyNativeFixture(xml,'Loading\n'+row,row+'\r\n','R2'),prepared.expected);
});
test('no missing, duplicate, wrong-phase, malformed or oversized identity markers',()=>{
 for(const text of ['',row+'\n'+row,row.replace('R2','R1'),row.replace('\t20\t','\t0\t'),row.replace('\tfalse\t','\tmaybe\t'),row+'\textra','a'.repeat(1024*1024+1)])
  assert.throws(()=>readNativeIdentity(text,'R2'),/SMOKE_/);
});
test('every identity field must match the actual exported XML',()=>{
 for(const altered of [row.replace('poe2','poe1'),row.replace('\t20\t','\t21\t'),row.replace('Witch','Ranger'),row.replace('0_1','0_0'),row.replace('false','true'),row.replace('\t1\t0_5','\t2\t0_5'),row.replace('0_5','0_4')])
  assert.throws(()=>verifyNativeFixture(xml,row,altered,'R2'),/SMOKE_REPEAT_MISMATCH/);
});
test('refuse malformed, wrong-game or unbounded native fixture bytes',()=>{
 for(const bytes of [Buffer.alloc(0),Buffer.alloc(1024*1024+1),Buffer.from([255,254]),Buffer.from(xml.toString().replaceAll('PathOfBuilding2','PathOfBuilding')),Buffer.from('<PathOfBuilding2/>')])
  assert.throws(()=>prepareNativeFixture(bytes),/INVALID_SYNTHETIC_XML/);
});

test('fixed richer fixtures require their own observed identities, not the old R2 marker',()=>{
 for(const phase of ['R3S','R3W']){
  const tagged=row.replace('R2',phase);
  assert.deepEqual(verifyNativeFixture(xml,tagged,tagged,phase),prepareNativeFixture(xml).expected);
  assert.throws(()=>verifyNativeFixture(xml,tagged,row,phase),/SMOKE_REPEAT_MISMATCH/);
  assert.throws(()=>readNativeIdentity(tagged+'\n'+tagged,phase),/SMOKE_MARKER_COUNT/);
 }
 assert.throws(()=>readNativeIdentity(row,'R3X'),/INVALID_SYNTHETIC_XML/);
});
