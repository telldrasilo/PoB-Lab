// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {openWindowsQualificationRuntime} from './windows-qualification-runtime.mjs';
test('Windows qualification runtime refuses invalid revision before filesystem/native execution',async()=>{
 await assert.rejects(openWindowsQualificationRuntime('invalid'),/POB2_WIN_ENV_INVALID/);
 if(process.platform!=='win32')await assert.rejects(openWindowsQualificationRuntime('a'.repeat(40)),/POB2_WIN_ENV_INVALID/);
});
