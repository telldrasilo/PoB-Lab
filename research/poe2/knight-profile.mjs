// SPDX-License-Identifier: GPL-3.0-only
import {MIGRATION_1_0_PROFILE as stable} from './migration-1_0-profile.mjs';

// Candidate identity only. Never select this profile from a version or a tree.
export const KNIGHT=Object.freeze({
 ...stable,id:'poe2-pob2-0250-dev-76a451c-tree-10',
 pins:Object.freeze({...stable.pins,pob:'76a451c47424c483ed5efb1e90d8ce1db524119a'}),
 gitTree:'fee26ed436184d76e0b42ee22be1def5cef7a465',
 sourceBlobs:Object.freeze({
  manifest:'2aaf66be1702dd48bba21aa508772c88acaf2d96',versions:'0faeb83f46a28c6bbc0f22105c830185f39b324e',
  gems:'7390ed155146d655ba3a17631232ad4ee5cf1230',tree:'ab78fb54e10423b462c67423b957a4fdc9875aed',
  swords:'e8d33c9fa876e7b2607968b4c280a855e863c145',attacks:'3f2f4930681ab906ce6b5b1e9366a4521869d97b',
  other:'7ac2d634dbcb74e550f0dc379663367914a6d9c6',
 })
});
export const knightStages=Object.freeze([1,12,14,22,35,50,65,80,90]);
// Actual statSets in act_str.lua, not the count of additionalStatSet fields in Gems.lua.
export const swordSets=Object.freeze({
 ChargedSlashPlayer:['Base','Readied Spin','Projectiles'],
 ChannelledBloodiedBladePlayer:['Strikes','Explosion'],
 PerforatePlayer:['Strikes','Drill','Blood Waves','Sand Disks'],
 CyclonePlayer:['Cyclone','Sand-Enhanced','Blood-Enhanced'],
 BladeConduitPlayer:['Blade Conduit'],
 WorldcutterPlayer:['Strike','Blood-Enhanced','Sand-Enhanced']
});
for(const labels of Object.values(swordSets))Object.freeze(labels);
