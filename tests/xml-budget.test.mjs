import test from 'node:test';
import assert from 'node:assert/strict';
import {assertXmlBudget,XML_MAX_DEPTH,XML_MAX_MARKUP,XML_MAX_TAG_BYTES} from '../src/xml-budget.mjs';
const check=xml=>assertXmlBudget(xml,'INVALID_POB_XML');
const root=body=>'<PathOfBuilding>'+body+'</PathOfBuilding>';
const rejects=xml=>assert.throws(()=>check(xml),/^Error: INVALID_POB_XML$/);

test('ordinary saved XML, escaped text, comments and CDATA remain accepted',()=>{
 check('<?xml version="1.0" encoding="UTF-8"?>'+root('<Build level="97"/><Notes>Иерофант &amp; &lt; &gt; &apos; &quot; &#65; &#x41;</Notes><!-- <Nested> & --><![CDATA[<raw>& unescaped]]>'));
 check('<PathOfBuilding/>');
 check(root('<Build><Broken></Build>')); // mismatched element names remain an engine check
});
test('depth includes self-closing leaves and comments cannot conceal nested tags',()=>{
 check(root('<X>'.repeat(XML_MAX_DEPTH-2)+'<Leaf/>'+'</X>'.repeat(XML_MAX_DEPTH-2)));
 rejects(root('<X>'.repeat(XML_MAX_DEPTH-1)+'<Leaf/>'+'</X>'.repeat(XML_MAX_DEPTH-1)));
 rejects(root('<X<!-- hide --> >'.repeat(XML_MAX_DEPTH)+'</X>'.repeat(XML_MAX_DEPTH)));
 check(root('<![CDATA['+'<X>'.repeat(XML_MAX_DEPTH+1)+']]>'));
});
test('raw markup and UTF-8 tag byte budgets reject oversized input',()=>{
 check(root('<X/>'.repeat(XML_MAX_MARKUP-2)));
 rejects(root('<X/>'.repeat(XML_MAX_MARKUP-1)));
 check(root('<X a="'+'a'.repeat(XML_MAX_TAG_BYTES-9)+'"/>'));
 rejects(root('<X a="'+'я'.repeat(XML_MAX_TAG_BYTES/2)+'"/>'));
 rejects(root('<![CDATA['+'<'.repeat(XML_MAX_MARKUP)+']]>'));
});
test('reject unbounded entity matching and declarations reconstructed by comment stripping',()=>{
 for(const body of ['&'.repeat(200000),'&bogus;','&amp','&amp; &broken','<X a="&bogus;"/>','<!DOC<!--x-->TYPE X>','<!ENT<!--x-->ITY x "y">','<X a="http://www.w3.org/2001/XIn<!--x-->clude"/>','<!-- no close','<![CDATA[no close'])rejects(root(body));
 check(root('A &amp; B<![CDATA[&bogus;]]><!-- &broken -->'));
});

test('public preflight applies budget to input and export without changing error contract',async()=>{
 const {assertPobXml}=await import('../src/guards.mjs');
 const ordinary=root('<Build level="97"/><Notes>PoB &amp; XML</Notes>');
 assert.equal(assertPobXml(ordinary),ordinary);
 const deep=root('<X>'.repeat(XML_MAX_DEPTH)+'</X>'.repeat(XML_MAX_DEPTH));
 assert.throws(()=>assertPobXml(deep),/^Error: INVALID_POB_XML$/);
 assert.throws(()=>assertPobXml(deep,'EXPORTED_XML_INVALID'),/^Error: EXPORTED_XML_INVALID$/);
 assert.doesNotThrow(()=>assertPobXml(root('<Build>'))); // structural mismatch still reaches engine
});
