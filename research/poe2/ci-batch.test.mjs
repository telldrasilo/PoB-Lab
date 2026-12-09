// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const helper=fileURLToPath(new URL('./ci-batch.sh',import.meta.url));
const runner=fileURLToPath(new URL('./run-r1-linux.sh',import.meta.url));
const originalCases=["jewel-magic","jewel-rare","jewel-non-socket","jewel-heart","jewel-heart-duplicate","jewel-heart-bad-roll","jewel-heart-bad-limit","jewel-radius","jewel-radius-bad-roll","jewel-radius-bad-upgrade","jewel-mixed","jewel-mixed-bad-heart","r2","weak","strong","bad-node","bad-variant","bad-item","gem-level","gem-illegal","passive-allocate","passive-refund","passive-refuse","equipment-replace","equipment-illegal","new-weapon","new-weapon-roll","new-weapon-requirement","rare-weapon","rare-weapon-roll","rare-weapon-ilvl","sequence-apply","sequence-refuse","sequence-restore","sequence-weapon","sequence-rare","reimport-sequence-apply","reimport-sequence-weapon","reimport-sequence-rare","reimport-divergent","ascendancy","ascendancy-unknown","ascendancy-cross","multi-set","attribute-str","attribute-dex","attribute-int","attribute-invalid"];
function shell(body){
 const work=mkdtempSync(join(tmpdir(),'pob2-ci-batch-'));
 try{return spawnSync('/bin/bash',['-c','set -euo pipefail; source "$1"; work=$2; '+body,'fixture',helper,work],{encoding:'utf8',timeout:15000});}
 finally{rmSync(work,{recursive:true,force:true});}
}
test('fixed full suite retains every original case exactly once and producer dependencies',{skip:process.platform!=='linux'},()=>{
 const r=shell('run_managed_wave(){ printf "%s\\n" "$*"; }; run_managed_batches');
 assert.equal(r.status,0,r.stderr);
 const groups=r.stdout.trim().split('\n').map(x=>x.split(' '));
 assert.deepEqual(groups.map(x=>x.length),[23,13,12]);
 assert.deepEqual(groups.flat(),originalCases);
 assert.ok(groups[0].includes('weak')&&groups[0].includes('strong'));
 assert.ok(['sequence-apply','sequence-weapon','sequence-rare'].every(x=>groups[1].includes(x)));
 assert.ok(['multi-set','reimport-sequence-apply','reimport-sequence-weapon','reimport-sequence-rare','reimport-divergent'].every(x=>groups[2].includes(x)));
 const script=readFileSync(runner,'utf8');
 assert.equal((script.match(/git -C "\\$work\\/pob" archive "\\$pob"/g)||[]).length,1);
 for(const path of [helper,runner]){
  const syntax=spawnSync('/bin/bash',['-n',path],{encoding:'utf8'});
  assert.equal(syntax.status,0,syntax.stderr);
 }
});
test('pair genuinely overlaps, joins both before publishing and handles odd tail',{skip:process.platform!=='linux'},()=>{
 const r=shell(`run_managed_case(){
  if [[ $1 == first ]]; then
    for ((i=0;i<500;i++)); do [[ -f "$work/second-started" ]] && break; sleep .01; done
    [[ -f "$work/second-started" ]]
  elif [[ $1 == second ]]; then
    touch "$work/second-started"
  else
    [[ -f "$work/harvested-first" && -f "$work/harvested-second" ]]
  fi
  touch "$work/done-$1"
 }
 harvest_managed_case(){
   [[ -f "$work/done-first" && -f "$work/done-second" && -f "$work/done-$1" ]]
   touch "$work/harvested-$1"; printf '%s\\n' "$1"
 }
 run_managed_wave first second third`);
 assert.equal(r.status,0,r.stderr||r.error?.message);
 assert.equal(r.stdout.trim(),'first\nsecond\nthird');
});
test('failed pair waits for peer, never harvests or starts subsequent cases',{skip:process.platform!=='linux'},()=>{
 const r=shell(`run_managed_case(){
  case $1 in first) false;; second) sleep .1; echo PEER_EXITED;; *) echo UNEXPECTED_CASE; exit 2;; esac
 }
 harvest_managed_case(){ echo UNEXPECTED_HARVEST; }
 run_managed_wave first second third`);
 assert.equal(r.status,1,r.stderr);
 assert.match(r.stdout,/PEER_EXITED/);
 assert.doesNotMatch(r.stdout,/UNEXPECTED_/);
 assert.match(r.stderr,/no PASS/);
});
