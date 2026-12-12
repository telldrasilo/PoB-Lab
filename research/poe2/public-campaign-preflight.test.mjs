// SPDX-License-Identifier: GPL-3.0-only
// Fixed, already published encyclopedia samples. Parser-only UNIT; never
// launch PoB, load caller paths, fetch URLs or disclose raw fixture contents.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {decodeNativeDeclarations} from './native-declarations.mjs';

const fixtures=[
 {key:'oracle25',blob:'1ddb2a47e86cd81f07fcabba8175210c93e1eb3e',level:25,className:'Druid',ascendancy:'Druid1',nodes:35,attrs:8,groups:8,gems:20,items:13,providedNull:[]},
 {key:'mercenary41',blob:'02eae24559e1fb8c79783d61baaa20115943efba',level:41,className:'Mercenary',ascendancy:'NONE',nodes:58,attrs:17,groups:16,gems:31,items:14,providedNull:[[true,'ThornsPlayer']]}
];
for(const f of fixtures)test('public campaign preflight: '+f.key,()=>{
 const bytes=readFileSync(new URL('./fixtures/public/'+f.key+'.pob.txt',import.meta.url));
 const gitBlob=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
 assert.equal(gitBlob,f.blob);
 const {expected,declarations:d}=decodeNativeDeclarations(bytes.toString('utf8'),'code');
 assert.deepEqual(expected,{game:'poe2',level:f.level,className:f.className,targetVersion:'0_1',autoLevel:false,activeSpec:1,treeVersion:'0_5'});
 assert.equal(d.primaryAscendancy,f.ascendancy);
 assert.deepEqual(d.setCatalog,{specCount:1,skillSetIds:[1],itemSetIds:[1]});
 assert.equal(d.nodes.length,f.nodes);
 assert.equal(d.attributeChoices.length,f.attrs);
 assert.equal(d.groups.length,f.groups);
 assert.equal(d.groups.reduce((n,g)=>n+g.gems.length,0),f.gems);
 assert.equal(d.inventory.length,f.items);
 assert.equal(Object.keys(d.equipped).length,f.items);
 assert.deepEqual(d.groups.flatMap(g=>g.gems.filter(x=>x.gameId===null).map(x=>[g.provided,x.effectId])),f.providedNull);
 assert.ok(d.groups[d.mainGroup-1].gems.length>0);
});
