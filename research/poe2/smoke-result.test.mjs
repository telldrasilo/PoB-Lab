// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {readSmokeRecord, compareSmokeRecords} from './smoke-result.mjs';
const row = 'POB2_R1_SYNTHETIC\t0.23.1\t0_5\tWitch\tChaos Bolt\t100\t12.5';
test('synthetic record, allowlisted numeric projection only', () => {
  assert.deepEqual(readSmokeRecord('loading\n'+row+'\r\n'), {version:'0.23.1',tree:'0_5',characterClass:'Witch',skill:'Chaos Bolt',life:100,dps:12.5});
});
test('missing and duplicate success markers fail', () => {
  for (const v of ['', 'loading', row+'\n'+row]) assert.throws(() => readSmokeRecord(v), /SMOKE_MARKER_COUNT/);
});
test('malformed, wrong skill/tree and nonfinite/zero stats fail', () => {
  for (const v of [row+'\textra', row.replace('Chaos Bolt','Fireball'),row.replace('0_5','3_30'),row.replace('12.5','NaN'),row.replace('12.5','1e999'),row.replace('12.5','0'),row.replace('12.5','-1'),row.replace('Witch','a/b')]) assert.throws(() => readSmokeRecord(v), /SMOKE_RECORD_INVALID/);
});
test('output bound checked before parsing', () => assert.throws(() => readSmokeRecord('x'.repeat(1024*1024+1)), /SMOKE_OUTPUT_LIMIT/));
test('repeat requires identical observed context and stats', () => {
  assert.equal(compareSmokeRecords(row,row.replace('12.5','1.25e1')).dps,12.5);
  for (const v of [row.replace('12.5','12.6'),row.replace('Witch','Warrior'),row.replace('0.23.1','0.23.2')]) assert.throws(() => compareSmokeRecords(row,v), /SMOKE_REPEAT_MISMATCH/);
});
