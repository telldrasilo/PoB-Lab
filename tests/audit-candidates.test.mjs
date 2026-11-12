import test from 'node:test';
import assert from 'node:assert/strict';
import {buildGemMeasurementCandidates} from '../scripts/lib/audit-candidates.mjs';

test('only source-backed candidate values, main group first and no assumed gains',()=>{
  const skills={mainSocketGroup:2,groups:[
    {index:1,enabled:true,gems:[
      {index:1,name:'Support A',level:19,quality:20,enabled:true}]},
    {index:2,enabled:true,gems:[
      {index:1,name:'Storm Burst',level:18,quality:16,enabled:true,qualityId:'Default'},
      {index:2,name:'Support B',level:21,quality:23,enabled:true},
      {index:3,name:'Inactive',level:1,quality:1,enabled:false}]},
    {index:3,enabled:false,gems:[
      {index:1,name:'Disabled group',level:5,quality:5,enabled:true}]}
  ]};
  const c=buildGemMeasurementCandidates(skills);
  assert.deepEqual(c.map(x=>x.id),[
    'gem_level_2_1','gem_quality_2_1','gem_level_1_1'
  ]);
  assert.deepEqual(c.map(x=>[x.evidence.from,x.evidence.to]),[
    [18,19],[16,17],[19,20]
  ]);
  assert.ok(c.every(x=>x.status==='PROPOSED_NOT_EXECUTED'));
  assert.ok(c.every(x=>!('predictedDps' in x)));
});

test('reject disabled, invalid and over-bound gems; do not invent a candidate',()=>{
  assert.deepEqual(buildGemMeasurementCandidates(undefined),[]);
  const c=buildGemMeasurementCandidates({mainSocketGroup:1,groups:[
    {index:1,enabled:true,gems:[
      {index:1,name:'Exceptional',level:24,quality:60},
      {index:2,name:'No level',level:null,quality:null},
      {index:3,name:'Negative',level:0,quality:-3},
      {index:4,name:'Fractional',level:12.5,quality:12.25},
      {index:5,name:'',level:1,quality:0}
    ]}
  ]});
  assert.deepEqual(c,[]);
});

test('fixed candidate identifiers and ordering independent of group input order',()=>{
  const groups=[
    {index:4,enabled:true,gems:[{index:2,name:'G4',level:10,quality:10}]},
    {index:1,enabled:true,gems:[{index:1,name:'G1',level:10,quality:10}]}
  ];
  const a=buildGemMeasurementCandidates({mainSocketGroup:4,groups});
  const b=buildGemMeasurementCandidates({mainSocketGroup:4,groups:[...groups].reverse()});
  assert.deepEqual(a,b);
  assert.equal(a[0].evidence.groupIndex,4);
});
