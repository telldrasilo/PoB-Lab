// SPDX-License-Identifier: GPL-3.0-only
// Existing qualified research profile. Updating a profile requires new evidence;
// fixed historical CI receipt validators intentionally retain their old contract.
import {PUBLIC_CAMPAIGN_PINS} from '../../src/public-ci-receipt.mjs';
export const POE2_PROFILE=Object.freeze({
 game:'poe2',engineVersion:'0.23.1',targetVersion:'0_1',
 treeVersions:Object.freeze(['0_1','0_2','0_3','0_4','0_5']),
 pins:PUBLIC_CAMPAIGN_PINS,game1_0:'UNVERIFIED'
});
