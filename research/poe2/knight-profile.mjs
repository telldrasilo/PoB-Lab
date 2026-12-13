// SPDX-License-Identifier: GPL-3.0-only
import {PRIMARY} from './primary-profile.mjs';
export {PRIMARY};

// Explicit replay alias for the previously installed read-only profile.
export const KNIGHT=Object.freeze({...PRIMARY,id:'poe2-pob2-0250-dev-76a451c-tree-10'});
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
