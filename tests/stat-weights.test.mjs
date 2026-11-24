import test from 'node:test';
import assert from 'node:assert/strict';
import {measureWeights} from '../src/stat-weights.mjs';
import {validateQuery} from '../src/research.mjs';
const probes=[{id:'life-flat',label:'Life',roll:90,line:n=>'+ '+n},{id:'res-fire',label:'Fire',roll:45,resistElement:'Fire',line:n=>'fire '+n}];
const raw='Rarity: RARE';
const base={Life:1000,CombinedDPS:100,TotalEHP:2000,MissingFireResist:0};
const client=fn=>({getItems:async()=>[{slot:'Ring 1',rarity:'RARE',raw}],calcWith:async p=>fn(p)});
test('bounded query, known affix identifiers only',()=>{
 assert.throws(()=>validateQuery({stat_weights:{probes:['unknown']}}));
 assert.throws(()=>validateQuery({stat_weights:{probes:['life-flat','life-flat']}}));
 assert.throws(()=>validateQuery({stat_weights:{slot:'Weapon 1',probes:['life-flat']}}));
});
test('control round trip, measured life, capped resistance',async()=>{
 const c=client(p=>({base,output:p.repItem===raw?base:{...base,Life:1090,TotalEHP:2180}}));
 const r=await measureWeights(c,probes,{probes:['life-flat','res-fire']});
 assert.equal(r.status,'MEASURED');assert.equal(r.probes[0].percent_change.Life,9);assert.equal(r.probes[1].status,'CAPPED');
 assert.ok(!JSON.stringify(r).includes(raw));
});
test('reject misleading carrier control',async()=>{
 const r=await measureWeights(client(()=>({base,output:{...base,Life:900}})),probes,{probes:['life-flat']});
 assert.equal(r.status,'CARRIER_ROUNDTRIP_MISMATCH');
});
test('reject drift in calculator baseline',async()=>{
 const c=client(p=>({base:p.repItem===raw?base:{...base,Life:999},output:base}));
 await assert.rejects(()=>measureWeights(c,probes,{probes:['life-flat']}),/WEIGHT_BASELINE_DRIFT/);
});
