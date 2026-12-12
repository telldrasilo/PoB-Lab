// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {deflateSync} from 'node:zlib';
import {decodePob2Import,assertPob2Identity} from './import-build.mjs';
const xml='<?xml version="1.0" encoding="UTF-8"?>\n<PathOfBuilding2><Build targetVersion="0_1" level="20" className="Witch" characterLevelAutoMode="false"/><Tree activeSpec="1"><Spec treeVersion="0_5" classInternalId="1"/></Tree><Skills/><Notes>Пример &amp; тест</Notes></PathOfBuilding2>';
const identity={game:'poe2',level:20,className:'Witch',targetVersion:'0_1',autoLevel:false,activeSpec:1,treeVersion:'0_5'};
const encode=x=>deflateSync(x).toString('base64url');
const invalid=(x,format='xml')=>assert.throws(()=>decodePob2Import(x,format),/INVALID_POB2_IMPORT/);
test('strict PoE2 XML and synthetic zlib/base64url round-trip with exact identity',()=>{
 for(const [input,format] of [[xml,'xml'],[encode(xml),'code']]){
  assert.deepEqual(decodePob2Import(input,format),{xml,expected:identity});
 }
 const code=encode(xml),padding=(4-code.length%4)%4;
 assert.deepEqual(decodePob2Import(code+'='.repeat(padding),'code').expected,identity);
});
test('reject PoE1, unknown target/tree/class, missing/duplicate identity and invalid active spec',()=>{
 for(const x of [xml.replaceAll('PathOfBuilding2','PathOfBuilding'),xml.replace('targetVersion="0_1"','targetVersion="0_0"'),xml.replace('treeVersion="0_5"','treeVersion="3_30"'),xml.replace('className="Witch"','className="Scion"'),xml.replace('classInternalId="1"','classInternalId="2"'),xml.replace('activeSpec="1"','activeSpec="2"'),xml.replace('level="20"','level="101"'),xml.replace('level="20"','level="20" level="21"'),xml.replace('<Skills/>',''),xml.replace('<Skills/>','<Skills/><Skills/>'),xml.replace('characterLevelAutoMode="false"','characterLevelAutoMode="maybe"'),xml+'<PathOfBuilding2/>'])invalid(x);
 invalid(encode(xml.replaceAll('PathOfBuilding2','PathOfBuilding')),'code');
});
test('reject malformed XML and unsafe constructs before engine execution',()=>{
 for(const x of [xml.replace('</Tree>','</Wrong>'),xml.replace('Пример &amp; тест','&unknown;'),xml.replace('Пример','&#65;'),xml.replace('<Skills/>','<!DOCTYPE foo><Skills/>'),xml.replace('<Skills/>','<Skills xmlns="http://www.w3.org/2001/XInclude"/>'),xml.replace('<Skills/>','<?other test?><Skills/>'),xml.replace('Пример','\u0000'),xml.replace('Пример','\ud800'),xml.replace('<Notes>','<Notes>'+'<X>'.repeat(65)),xml.replace('<Notes>','<Notes a="'+'x'.repeat(66000)+'">')])invalid(x);
});
test('reject URLs, malformed/noncanonical code, trailing data, decompression bomb and invalid UTF-8',()=>{
 for(const x of ['https://pobb.in/example','a','not+url','====','A'.repeat(60001),Buffer.concat([deflateSync(xml),Buffer.from('junk')]).toString('base64url'),Buffer.concat([deflateSync(xml),deflateSync(xml)]).toString('base64url'),encode(Buffer.from([0xff,0xfe])),encode('x'.repeat(5*1024*1024+1))])invalid(x,'code');
 invalid('https://pobb.in/example','url');
});
test('exact post-load identity required for every projected field',()=>{
 assert.doesNotThrow(()=>assertPob2Identity(identity,{...identity}));
 for(const [k,v] of Object.entries({game:'poe1',level:21,className:'Ranger',targetVersion:'0_0',autoLevel:true,activeSpec:2,treeVersion:'0_4'}))assert.throws(()=>assertPob2Identity(identity,{...identity,[k]:v}),/POB2_IMPORT_IDENTITY_MISMATCH/);
 assert.throws(()=>assertPob2Identity(undefined,identity),/POB2_IMPORT_IDENTITY_MISMATCH/);
});
