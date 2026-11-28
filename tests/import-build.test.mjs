import test from 'node:test';
import assert from 'node:assert/strict';
import {deflateSync} from 'node:zlib';
import {decodeBuildImport,assertImportedIdentity,MAX_IMPORT_INPUT_BYTES} from '../src/import-build.mjs';
import {MAX_XML_BYTES} from '../src/guards.mjs';
import {Lab} from '../src/lab.mjs';
const xml='<?xml version="1.0" encoding="UTF-8"?><PathOfBuilding><Build level="87" className="Duelist"/><Tree/><Skills/><Notes>Привет</Notes></PathOfBuilding>';
const encoded=xml=>deflateSync(xml).toString('base64url');
test('native zlib base64url share code and plain XML preserve exact input and identity',()=>{
 const code=encoded(xml),pad='='.repeat((4-code.length%4)%4);
 for(const x of [decodeBuildImport(xml,'xml'),decodeBuildImport(code,'code'),decodeBuildImport(' \n'+code+pad+'\n','code')]){
  assert.equal(x.xml,xml);assert.deepEqual(x.expected,{level:87,className:'Duelist'});
 }
 assert.doesNotThrow(()=>assertImportedIdentity({level:87,className:'Duelist'},{level:87,className:'Duelist'}));
 assert.throws(()=>assertImportedIdentity({level:87,className:'Duelist'},{level:1,className:'Scion'}),/IMPORT_IDENTITY_MISMATCH/);
});
test('reject invalid encodings, URLs, trailing stream, bomb, missing or malformed XML before engine',()=>{
 const zipped=deflateSync(xml);
 for(const value of ['https://pobb.in/abc','!!!','a','AB','AAAA',encoded(xml)+'===',Buffer.concat([zipped,Buffer.from([1])]).toString('base64url'),
   Buffer.concat([zipped,zipped]).toString('base64url'),encoded(Buffer.from([0xff])),encoded('x'.repeat(MAX_XML_BYTES+1)), 'a'.repeat(MAX_IMPORT_INPUT_BYTES+1)])
  assert.throws(()=>decodeBuildImport(value,'code'),/INVALID_POB_IMPORT/);
 for(const value of ['<PathOfBuilding/>',xml.replace('<Tree/>',''),xml.replace('level="87"','level="0"'),
  xml.replace('<Tree/>','<!-- <Tree/> -->'),xml.replace('<Tree/>','<Notes><Tree/></Notes>'),
  xml.replace('<Skills/>','<Skills></Tree>'),xml.replace('<Tree/>','<Tree/><Tree/>'),
  xml.replace('<Tree/>','<Tree a="1" a="2"/>'),xml.replace('Привет','\ud800'),
  xml.replace('<Tree/>','<!DOCTYPE Tree><Tree/>'),xml.replace('<Tree/>','<Tree>&unknown;</Tree>')])
  assert.throws(()=>decodeBuildImport(value,'xml'),/INVALID_POB_IMPORT/);
});
test('import opt-in, experiments gate and shared busy/quarantine reject before filesystem access',async()=>{
 const lab=new Lab({readOnlyBridge:true,buildsDir:'/not-used'});
 await assert.rejects(lab.importBuild(xml,'xml'),/IMPORTS_DISABLED/);
 lab.config.importsEnabled=true;
 await assert.rejects(lab.importBuild(xml,'xml',{changes:[{type:'set_level',level:88}]}),/EXPERIMENTS_DISABLED/);
 lab.config.experimentsEnabled=true;
 await assert.rejects(lab.importBuild(xml,'xml',{changes:[{type:'set_level',level:88}],query:{}}),/INVALID_IMPORT_OPERATION/);
 lab.busy=true;await assert.rejects(lab.importBuild(xml,'xml'),/ENGINE_BUSY/);lab.busy=false;
 lab.engineQuarantined=true;await assert.rejects(lab.importBuild(xml,'xml'),/ENGINE_QUARANTINED/);
});

test('large UTF-8 XML can use bounded native export code without lossy truncation',()=>{
 const large=xml.replace('Привет','x'.repeat(250000));
 assert.throws(()=>decodeBuildImport(large,'xml'),/INVALID_POB_IMPORT/);
 assert.equal(decodeBuildImport(encoded(large),'code').xml,large);
});
