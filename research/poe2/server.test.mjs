// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createSession} from './server.mjs';
const req=(id,method,params)=>({jsonrpc:'2.0',id,method,...(params===undefined?{}:{params})});
const init=req(1,'initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'test',version:'1'}});
const initialized={jsonrpc:'2.0',method:'notifications/initialized'};
const ready=()=>{const s=createSession();s(init);s(initialized);return s;};
const run=input=>spawnSync(process.execPath,[fileURLToPath(new URL('./server.mjs',import.meta.url))],{input,encoding:'utf8',timeout:5000,maxBuffer:1048576});
const frames=(...messages)=>messages.map(x=>JSON.stringify(x)+'\n').join('');
test('initialize and only research status advertised',()=>{const s=createSession();assert.equal(s(req(0,'tools/list')).error.code,-32002);assert.equal(s(init).result.protocolVersion,'2025-03-26');assert.equal(s(req(2,'tools/list')).error.code,-32002);assert.equal(s(initialized),null);assert.deepEqual(s(req(3,'tools/list')).result.tools.map(t=>t.name),['pob2_status']);const v=JSON.parse(s(req(4,'tools/call',{name:'pob2_status',arguments:{}})).result.content[0].text);assert.deepEqual(v,{game:'poe2',stage:'RESEARCH',engineReady:false,calculation:'UNAVAILABLE',reason:'ENGINE_NOT_QUALIFIED',supportedGamePatch:null});});
test('no arbitrary tool, path, game or arguments',()=>{const s=ready();for(const p of [{name:'pob_simulate'},{name:'pob2_status',arguments:{path:'x'}},{name:'pob2_status',arguments:{game:'poe1'}},{name:'pob2_status',arguments:null},{name:'pob2_status',extra:1}])assert.equal(s(req(5,'tools/call',p)).error.code,-32602);assert.equal(s(req(6,'shell')).error.code,-32601);});
test('bad envelopes and duplicate initialization rejected',()=>{const s=ready();assert.equal(s(init).error.code,-32602);for(const x of [null,[],{},req({},'ping'),{...req(1,'ping'),extra:true}])assert.equal(s(x).error.code,-32600);assert.equal(s({jsonrpc:'2.0',method:'unknown'}),null);});
test('actual stdio handshake and status, no stderr',()=>{const p=run(frames(init,initialized,req(2,'tools/list'),req(3,'tools/call',{name:'pob2_status'})));assert.equal(p.status,0);assert.equal(p.stderr,'');const r=p.stdout.trim().split('\n').map(JSON.parse);assert.equal(r.length,3);assert.equal(r[2].id,3);assert.equal(JSON.parse(r[2].result.content[0].text).engineReady,false);});
test('parse failures recover; unterminated input ignored',()=>{const p=run('{bad}\n'+frames(req(1,'ping'))+JSON.stringify(req(2,'ping')));assert.equal(p.status,0);const r=p.stdout.trim().split('\n').map(JSON.parse);assert.equal(r.length,2);assert.equal(r[0].error.code,-32700);assert.equal(r[1].id,1);});
test('oversize frame terminates without dispatch',()=>{const p=run('x'.repeat(16385)+'\n'+frames(req(1,'ping')));assert.equal(p.status,0);assert.equal(p.stdout,'');});
test('message quota bounds even empty lines',()=>{const p=run('\n'.repeat(257)+frames(req(1,'ping')));assert.equal(p.status,0);assert.equal(p.stdout.trim().split('\n').length,256);});
