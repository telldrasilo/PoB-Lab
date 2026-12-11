import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const helper=fileURLToPath(new URL('./offline-network.sh',import.meta.url));
function shell(body){
 const r=spawnSync('/bin/bash',['-c','set -eu; source "$1"; shift; '+body,'fixture',helper],{encoding:'utf8'});
 assert.equal(r.status,0,r.stderr||r.error?.message);
 return r.stdout.trim();
}
test('R1 network backend prefers working unshare and uses bwrap only for failed readiness',{skip:process.platform!=='linux'},()=>{
 assert.equal(shell('offline_unshare(){ return 0; }; offline_bwrap(){ return 99; }; offline_init; printf "%s" "$offline_backend"'),'unshare');
 assert.equal(shell('offline_unshare(){ return 1; }; offline_bwrap(){ return 0; }; offline_init; printf "%s" "$offline_backend"'),'bwrap');
});
test('R1 network backend refuses both unavailable; no fallback during payload execution',{skip:process.platform!=='linux'},()=>{
 assert.equal(shell('offline_unshare(){ return 1; }; offline_bwrap(){ return 1; }; if offline_init; then exit 10; fi; if offline /usr/bin/true; then exit 11; fi; echo refused'),'refused');
 assert.equal(shell('offline_unshare(){ return 7; }; offline_bwrap(){ echo unexpected; return 0; }; offline_backend=unshare; if offline /usr/bin/true; then exit 12; else test "$?" = 7; fi; echo stopped'),'stopped');
});
test('R1 net guard refuses same network namespace before starting payload',{skip:process.platform!=='linux'},()=>{
 assert.equal(shell('parent=$(/usr/bin/readlink /proc/self/ns/net); if /bin/sh -c "$offline_guard" guard "$parent" /bin/echo unexpected; then exit 13; else test "$?" = 78; fi; echo refused'),'refused');
});
