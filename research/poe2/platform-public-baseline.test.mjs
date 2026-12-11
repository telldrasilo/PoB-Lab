// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CAMPAIGN_KEYS,preparePublicCampaign} from './public-campaign-fixture.mjs';
import {verifyCampaignBaseline,verifyPlatformPublicBaselines} from './platform-public-baseline.mjs';
import {decodeNativeDeclarations} from './native-declarations.mjs';
import {readNativeProjection} from './native-projection.mjs';
const load=name=>JSON.parse(readFileSync(new URL('./fixtures/public/'+name+'.baseline.json',import.meta.url),'utf8'));
const campaign=load('campaign'),endgame=load('gemling100');
test('original campaign preflight and declared scenario match actual accepted receipt',()=>{
 for(let i=0;i<CAMPAIGN_KEYS.length;i++){
  const key=CAMPAIGN_KEYS[i],bytes=readFileSync(new URL('./fixtures/public/'+key+'.pob.txt',import.meta.url));
  const p=preparePublicCampaign(bytes,key);
  assert.equal(p.fixture.sourceSha256,campaign.cases[i].sourceSha256);
  assert.deepEqual(p.declaredScenario,campaign.cases[i].declaredScenario);
  assert.throws(()=>preparePublicCampaign(bytes,CAMPAIGN_KEYS[1-i]),/POB2_PUBLIC_FIXTURE_MISMATCH/);
  assert.throws(()=>preparePublicCampaign(Buffer.concat([bytes,Buffer.from(' ')]),key),/POB2_PUBLIC_FIXTURE_MISMATCH/);
  const parsed=decodeNativeDeclarations(p.code,'code');
  assert.throws(()=>readNativeProjection(parsed,parsed.declarations,p.fixture.sourceSha256,''),/SMOKE_MARKER_COUNT/);
 }
});
test('fixed-platform projection must match complete actual Linux rows exactly',()=>{
 const rows=verifyPlatformPublicBaselines(structuredClone(campaign.cases),structuredClone(endgame.case),campaign,endgame);
 assert.equal(rows.length,3);
 for(const edit of [
  a=>a[0].stats.TotalDPS.value+=0.000001,
  a=>a[1].context.weaponSet.value=1,
  a=>a[0].declaredScenario.flags.buffLifetap=false,
  a=>a.reverse(),a=>a.pop(),a=>a[0].windows='PASS'
 ]){
  const bad=structuredClone(campaign.cases);edit(bad);
  assert.throws(()=>verifyCampaignBaseline(bad,campaign));
 }
 const wrong=structuredClone(endgame.case);wrong.stats.Life.value++;
 assert.throws(()=>verifyPlatformPublicBaselines(campaign.cases,wrong,campaign,endgame));
 assert.throws(()=>verifyCampaignBaseline(campaign.cases,{...campaign,revision:'0'.repeat(40)}));
 // This is verifier UNIT only, not observed Windows execution.
 assert.equal(rows.every(x=>x.windows==='NOT_RUN'),true);
});
