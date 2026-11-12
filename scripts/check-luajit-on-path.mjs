// Verify the spawn contract of the pinned upstream bridge smoke, which uses
// the literal command "luajit" even when POB_CMD is configured separately.
// Reads environment; does not modify PoB or user builds.
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { existsSync } from 'node:fs';

const expected = process.env.POB_CMD;
if (!expected || !existsSync(expected)) {
  throw new Error('POB_CMD must refer to the existing project-local LuaJIT executable');
}
const firstPath = (process.env.Path ?? process.env.PATH ?? '').split(';')[0].replace(/^"|"$/g, '');
if (process.platform === 'win32' && resolve(firstPath).toLowerCase() !== resolve(dirname(expected)).toLowerCase()) {
  throw new Error('Local LuaJIT directory must be the first PATH entry');
}
const probe = spawnSync('luajit', ['-v'], {
  encoding: 'utf8',
  windowsHide: true,
  timeout: 15000,
});
if (probe.error) throw new Error('Cannot spawn luajit by name: ' + probe.error.message);
if (probe.status !== 0) throw new Error('luajit -v failed with exit ' + probe.status);
const combined = (probe.stdout || '') + (probe.stderr || '');
if (!/LuaJIT/i.test(combined)) throw new Error('Unexpected luajit -v output');
console.log('RESULT: LUAJIT_SPAWN_BY_NAME_OK');
