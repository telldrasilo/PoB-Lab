// SPDX-License-Identifier: GPL-3.0-only
// Portable comparison only: the Windows supervisor supplies actual fresh
// native readbacks. These functions cannot attest platform or execution.
import {isDeepStrictEqual as same} from 'node:util';
import {validatePublicCampaignCase} from '../../src/public-ci-receipt.mjs';
import {verifyAcceptedEndgameBaseline} from './public-main-skill-proof.mjs';
import {CAMPAIGN_KEYS} from './public-campaign-fixture.mjs';
export function verifyCampaignBaseline(rows,baseline){
 if(!baseline||!same(Object.keys(baseline).sort(),['cases','jobId','revision'])||
  baseline.revision!=='4f3fee64038a18ae1f547dbd634059fcf86432e5'||baseline.jobId!=='9736d7b9-6c39-4957-b50a-aeb0e04ad6d8'||
  !Array.isArray(rows)||!Array.isArray(baseline.cases)||rows.length!==2||baseline.cases.length!==2)
  throw Error('POB2_CAMPAIGN_BASELINE_MISMATCH');
 for(let i=0;i<2;i++){
  validatePublicCampaignCase(rows[i],CAMPAIGN_KEYS[i]);
  validatePublicCampaignCase(baseline.cases[i],CAMPAIGN_KEYS[i]);
  if(rows[i].result!=='VERIFIED_PUBLIC_CAMPAIGN_REPEAT_PARTIAL'||!same(rows[i],baseline.cases[i]))
   throw Error('POB2_CAMPAIGN_BASELINE_MISMATCH');
 }
 return rows;
}
export function verifyPlatformPublicBaselines(campaign,endgame,campaignBaseline,endgameBaseline){
 return [...verifyCampaignBaseline(campaign,campaignBaseline),verifyAcceptedEndgameBaseline(endgame,endgameBaseline)];
}
