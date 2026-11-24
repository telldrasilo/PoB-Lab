import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
test('export is opt-in and private; public simulation remains non-exporting',async()=>{
 const source=await readFile(new URL('../src/simulation.mjs',import.meta.url),'utf8');
 assert.match(source,/captureXml=false/);
 assert.match(source,/captureXml\?await client\.exportBuildXml\(\):null/);
 assert.match(source,/EXPORTED_XML_INVALID/);
 assert.match(source,/_internal_export_xml/);
});
