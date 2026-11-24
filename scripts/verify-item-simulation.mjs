// Real integration with upstream synthetic geared fixture. No personal builds.
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {simulatePinnedXml} from '../src/simulation.mjs';
const upstreamRoot=process.cwd();
const fixture=resolve('tests/fixtures/occ-vortex.xml');
const bytes=await readFile(fixture);
const digest=b=>createHash('sha256').update(b).digest('hex');
const dir=await mkdtemp(join(tmpdir(),'pob-item-acceptance-'));
const config={upstreamRoot,pobPath:process.env.POB_PATH,pobCmd:process.env.POB_CMD,compatLoader:process.env.LUA_INIT?.replace(/^@/,'')};
const item=['Rarity: RARE','Smoke Jacket','Quilted Jacket','Item Level: 84','Quality: 20','LevelReq: 72','Implicits: 0','+500 to maximum Life','+50% to Cold Resistance','+50% to Lightning Resistance'].join('\n');
const call=changes=>simulatePinnedXml({xml:bytes.toString('utf8'),config,scratchDir:dir,changes});
try {
 const result=await call([{type:'equip_item',slot:'Body Armour',item_text:item}]);
 assert.equal(result.status,'MEASURED_PRIVATE_COPY');
 assert.ok(result.candidate.Life>result.baseline.Life,'Life must increase');
 assert.ok(result.candidate.TotalEHP>result.baseline.TotalEHP,'EHP must increase');
 assert.equal(result.evidence[0].name,'Smoke Jacket, Quilted Jacket');
 assert.equal(result.evidence[0].base,'Quilted Jacket');
 console.log('REAL_ITEM_DELTA: '+JSON.stringify({life:[result.baseline.Life,result.candidate.Life],ehp:[result.baseline.TotalEHP,result.candidate.TotalEHP]}));
 const multi=await call([{type:'equip_item',slot:'Body Armour',item_text:item},{type:'set_level',level:50}]);
 assert.equal(multi.evidence.length,2);
 assert.equal(multi.evidence[1].level,50);
 const invalid=await call([{type:'equip_item',slot:'Body Armour',item_text:item+'\nUtterly Made Up Modifier of Doom'}]);
 assert.equal(invalid.status,'REJECTED_UNPARSED_ITEM');
 assert.ok(invalid.unparsed.some(s=>s.includes('Utterly Made Up')));
 const granite=['Rarity: NORMAL','Granite Flask','Item Level: 84','Implicits: 0'].join('\n');
 const off=await call([{type:'equip_item',slot:'Flask 2',item_text:granite},{type:'set_flask_active',index:2,active:false}]);
 const on=await call([{type:'equip_item',slot:'Flask 2',item_text:granite},{type:'set_flask_active',index:2,active:true}]);
 assert.ok(on.candidate.Armour>off.candidate.Armour,'Granite activation must change actual Armour');
 assert.equal(on.evidence[1].savedActive,true);
 assert.equal(on.evidence[1].active,true);
 // Public fixture already has an active Quicksilver in slot 4. Two copies of
 // the same utility flask do not stack. Toggle the existing one instead.
 const qoff=await call([{type:'set_flask_active',index:4,active:false}]);
 const qon=await call([{type:'set_flask_active',index:4,active:true}]);
 console.log('FLASK_PROBE: '+JSON.stringify({armour:[off.candidate.Armour,on.candidate.Armour],movement:[qoff.candidate.EffectiveMovementSpeedMod,qon.candidate.EffectiveMovementSpeedMod]}));
 assert.ok(qon.candidate.EffectiveMovementSpeedMod>qoff.candidate.EffectiveMovementSpeedMod,'Quicksilver activation must change movement speed');
 assert.deepEqual(on.baseline,off.baseline);
 console.log('REAL_FLASK_DELTA: '+JSON.stringify({armour:[off.candidate.Armour,on.candidate.Armour],movement:[qoff.candidate.EffectiveMovementSpeedMod,qon.candidate.EffectiveMovementSpeedMod]}));
 assert.equal(digest(await readFile(fixture)),digest(bytes));
 console.log('RESULT: REAL_ITEM_BATCH_SIMULATION_PASSED');
} finally {await rm(dir,{recursive:true,force:true});}
