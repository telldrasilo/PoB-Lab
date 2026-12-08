// SPDX-License-Identifier: GPL-3.0-only
// R1 synthetic smoke evidence only. Never treats a record as runtime attestation.
const marker = 'POB2_R1_SYNTHETIC';
const positive = s => /^(?:\d+(?:\.\d+)?)(?:[eE][+-]?\d+)?$/.test(s) && Number.isFinite(Number(s)) && Number(s) > 0;
export function readSmokeRecord(stdout) {
  if (typeof stdout !== 'string' || Buffer.byteLength(stdout) > 1024 * 1024) throw Error('SMOKE_OUTPUT_LIMIT');
  const lines = stdout.split(/\r?\n/).filter(s => s.startsWith(marker));
  if (lines.length !== 1) throw Error('SMOKE_MARKER_COUNT');
  const fields = lines[0].split('\t');
  const [tag, version, tree, characterClass, skill, life, dps] = fields;
  if (fields.length !== 7 || tag !== marker || !/^\d+\.\d+\.\d+$/.test(version) || !/^0_[1-5]$/.test(tree) || !/^[A-Za-z][A-Za-z ]{0,39}$/.test(characterClass) || skill !== 'Chaos Bolt' || !positive(life) || !positive(dps)) throw Error('SMOKE_RECORD_INVALID');
  return {version, tree, characterClass, skill, life: Number(life), dps: Number(dps)};
}
export function compareSmokeRecords(first, second) {
  const a = readSmokeRecord(first), b = readSmokeRecord(second);
  if (Object.keys(a).some(key => a[key] !== b[key])) throw Error('SMOKE_REPEAT_MISMATCH');
  return a;
}
