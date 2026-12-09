// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PUBLIC_CAMPAIGN_PINS} from '../../src/public-ci-receipt.mjs';
import {windowsQualificationEnvironment} from './windows-qualification-config.mjs';
const base={work:'C:\\Isolated Lab\\case-a',systemRoot:'C:\\Windows',
 compatLoader:'C:\\Isolated Lab\\repo\\scripts\\lua\\headless-compat.lua'};
test('fixed Windows child env contains only isolated paths and fixed flags',()=>{
 const a=windowsQualificationEnvironment(base),b=windowsQualificationEnvironment({...base,trial:'1'});
 assert.equal(a.CI,'true');assert.equal(a.POE_TRADE_ENABLED,'false');
 assert.equal(a.HOME,base.work+'\\home');
 assert.equal(a.LUA_CPATH,base.work+'\\native\\?.dll');
 assert.equal(a.PATH,base.work+'\\native;C:\\Windows\\System32;C:\\Windows');
 assert.equal(a.LUA_PATH.endsWith(';;'),false);
 assert.equal(b.POB2_R1_TRIAL,'1');
 assert.equal(Object.hasOwn(a,'POB2_R1_TRIAL'),false);
 assert.equal(Object.hasOwn(a,'POB2_FIXED_MAIN_SKILL_PROOF'),false);
 assert.equal(windowsQualificationEnvironment({...base,fixedGemling:true}).POB2_FIXED_MAIN_SKILL_PROOF,'1');
 for(const k of ['POBLAB_TOKEN','SSH_AUTH_SOCK','LUA_INIT_5_1','NODE_OPTIONS','POB2_CANDIDATE_CAPTURE'])
  assert.equal(Object.hasOwn(a,k),false);
 for(const bad of [{work:'relative'},{work:'C:\\test;inject'},{systemRoot:'\\\\remote\\share'},
  {compatLoader:'C:\\test\nx'},{trial:'3'},{trial:'1',fixedGemling:true},{fixedGemling:1}])
  assert.throws(()=>windowsQualificationEnvironment({...base,...bad}),/POB2_WIN_ENV_INVALID/);
});
test('operator candidate keeps exact existing approved research pins and fixed scope',()=>{
 const ps=readFileSync(new URL('./run-public-windows.ps1',import.meta.url),'utf8');
 for(const [name,pin] of Object.entries(PUBLIC_CAMPAIGN_PINS)){
  assert.ok(ps.includes("Name='"+name+"'"));
  assert.equal(ps.split(pin).length-1,1);
 }
 assert.ok(ps.includes('/EXPORT:luaopen_utf8'));
 assert.ok(ps.includes('AttachCurrentWorker'));
 assert.ok(ps.includes('POB2_WIN_NETWORK_PRESENT'));
 // Source review/model only, not actual PowerShell or native Windows run.
});
