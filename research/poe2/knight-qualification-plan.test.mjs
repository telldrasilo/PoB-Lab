// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import test from 'node:test';
import {knightQualificationPlan as plan} from './knight-qualification-plan.mjs';

test('hosted PoE2 shards cover each historical stage, control bundle and continuity suite once',()=>{
 const full=plan('all'),a=plan('early'),b=plan('late');
 assert.deepEqual(a.stages,[1,12,14,22]);
 assert.deepEqual(b.stages,[35,50,65,80,90]);
 assert.deepEqual([...a.stages,...b.stages],full.stages);
 assert.equal(a.rows+b.rows,full.rows);
 assert.equal(Number(a.controls)+Number(b.controls),Number(full.controls));
 assert.equal(Number(a.primary)+Number(b.primary),Number(full.primary));
 assert.equal(full.rows,19);
 assert.throws(()=>plan('unknown'),/INVALID_KNIGHT_QUALIFICATION_SHARD/);
});
