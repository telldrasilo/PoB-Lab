#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-only
# Fixed PoE2 R1 research recipe. Run only as an unprivileged, isolated CI user.
set -euo pipefail
umask 077
[[ $# == 0 && $(id -u) != 0 ]] || { echo 'R1 requires an isolated non-root user and no arguments' >&2; exit 1; }
root=$(cd -- "$(dirname -- "$0")/../.." && pwd)
node=$(command -v node)
revision=$(git -C "$root" rev-parse HEAD)
[[ -z $(git -C "$root" status --porcelain) ]] || { echo 'R1 requires a clean research checkout' >&2; exit 1; }
for cmd in git make cc unshare timeout tar; do command -v "$cmd" >/dev/null; done
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
mkdir "$work/home" "$work/tmp"
baseenv=(env -i "PATH=/usr/bin:/bin" "HOME=$work/home" "TMPDIR=$work/tmp" LC_ALL=C)
source "$root/research/poe2/offline-network.sh"
offline_init || { echo 'R1 offline namespace unavailable' >&2; exit 1; }
fetch() {
  local dest=$1 url=$2 pin=$3
  "${baseenv[@]}" git init -q "$dest"
  "${baseenv[@]}" GIT_CONFIG_NOSYSTEM=1 GIT_TERMINAL_PROMPT=0 git -C "$dest" -c credential.helper= fetch -q --depth=1 "$url" "$pin"
  "${baseenv[@]}" git -C "$dest" checkout -q --detach FETCH_HEAD
  [[ $(git -C "$dest" rev-parse HEAD) == "$pin" ]]
}
pob=7d6f530cbdab20389ff8bc6ba97a37ac27f74e41
jit=2460b3ff93a1c955de3d62cfc825de7d68dc272e
utf=1bb70d45208d4033dcc75efee968be70534dd3ab
fetch "$work/pob" https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2.git "$pob"
fetch "$work/jit" https://github.com/LuaJIT/LuaJIT.git "$jit"
fetch "$work/utf" https://github.com/starwing/luautf8.git "$utf"
# Build and run only in a separate verified network namespace.
# The dedicated VM/user remains the primary filesystem boundary.
offline timeout --kill-after=5 300 make -C "$work/jit" -j2
mkdir "$work/modules"
offline timeout --kill-after=5 60 cc -O2 -shared -fPIC -I"$work/jit/src" "$work/utf/lutf8lib.c" -o "$work/modules/lua-utf8.so"
cli="$work/jit/src/luajit"
offline /usr/bin/env "LUA_PATH=$work/pob/runtime/lua/?.lua;$work/pob/runtime/lua/?/init.lua" "LUA_CPATH=$work/modules/?.so" "$cli" -e 'local u=require("lua-utf8");assert(u.len("\195\169x")==2)'
for trial in 1 2; do
  stage="$work/trial$trial"
  mkdir "$stage"
  git -C "$work/pob" archive "$pob" | tar -xf - -C "$stage"
  if [[ $trial == 2 ]]; then
    for fixture in r1 r2 r3s r3w; do
      cp -- "$work/decoded-$fixture-synthetic.xml" "$stage/src/$fixture-synthetic.xml"
    done
  fi
  (
    cd "$stage/src"
    ulimit -f 2048
    offline timeout --kill-after=5 180 env CI=true "POB2_R1_TRIAL=$trial" \
      "LUA_PATH=$stage/src/?.lua;$stage/src/?/init.lua;$stage/runtime/lua/?.lua;$stage/runtime/lua/?/init.lua" \
      "LUA_CPATH=$work/modules/?.so" \
      "LUA_INIT=@$root/scripts/lua/headless-compat.lua" \
      "$cli" "$root/research/poe2/r1-startup.lua" </dev/null >"$work/out$trial" 2>"$work/err$trial"
  ) || { echo "R1 engine process failed (trial $trial); no PASS" >&2; tail -c 4096 "$work/err$trial" >&2; tail -c 4096 "$work/out$trial" >&2; grep -E '^POB_CI_PHASE (ENGINE_PHASE_BOOTSTRAP|ENGINE_PHASE_BASELINE|ENGINE_PHASE_IMPORT|ENGINE_PHASE_GEM|ENGINE_PHASE_EQUIPMENT|ENGINE_PHASE_PASSIVE|ENGINE_PHASE_REIMPORT|ENGINE_PHASE_EVIDENCE)$' "$work/err$trial" | tail -n1 >&2 || true; exit 1; }
  git --git-dir="$work/pob/.git" --work-tree="$stage" diff --quiet HEAD -- || { echo 'R1 tracked engine source changed' >&2; exit 1; }
  if [[ $trial == 1 ]]; then
    for fixture in r1 r2 r3s r3w; do
      [[ -f "$stage/src/$fixture-synthetic.xml" && ! -L "$stage/src/$fixture-synthetic.xml" ]]
      cp -- "$stage/src/$fixture-synthetic.xml" "$work/$fixture-synthetic.xml"
    done
    for fixture in weak strong; do
      for suffix in .xml -expected.txt; do
        name="compare-$fixture$suffix"
        [[ -f "$stage/src/$name" && ! -L "$stage/src/$name" ]]
        cp -- "$stage/src/$name" "$work/$name"
      done
    done
    for name in primary-ascendancy.xml primary-ascendancy-expected.txt attribute-{str,dex,int}.xml attribute-{str,dex,int}-expected.txt jewel-{magic,rare,heart}.xml jewel-{magic,rare,heart}-expected.txt jewel-heart-duplicate.xml jewel-radius.xml jewel-radius-expected.txt jewel-mixed.xml jewel-mixed-expected.txt; do
      [[ -f "$stage/src/$name" && ! -L "$stage/src/$name" ]]
      cp -- "$stage/src/$name" "$work/$name"
    done
    # Decode the real engine's XML through the exact proposed share-code preflight.
    # Original bytes remain unchanged; only the decoded copies enter trial 2.
    offline timeout --kill-after=5 30 "$node" --input-type=module - "$root" "$work" <<'JS'
import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const [root,work]=process.argv.slice(2);
const {prepareNativeFixture}=await import(pathToFileURL(root+'/research/poe2/native-import-check.mjs'));
for(const phase of ['r1','r2','r3s','r3w']){
 const bytes=readFileSync(work+'/'+phase+'-synthetic.xml');
 const prepared=prepareNativeFixture(bytes);
 writeFileSync(work+'/decoded-'+phase+'-synthetic.xml',prepared.xml,{flag:'wx',mode:0o600});
}
JS
  else
    for fixture in r1 r2 r3s r3w; do
      cmp -- "$work/$fixture-synthetic.xml" "$stage/src/$fixture-synthetic.xml"
    done
  fi
  rm -rf -- "$stage"
done
# Separate fresh managed inspection processes for the original R2 and a
# controlled before/after attack pair. The trusted supervisor selects fixed
# synthetic fixtures, never an external path or arbitrary command.
for fixture in jewel-magic jewel-rare jewel-non-socket jewel-heart jewel-heart-duplicate jewel-heart-bad-roll jewel-heart-bad-limit jewel-radius jewel-radius-bad-roll jewel-radius-bad-upgrade jewel-mixed jewel-mixed-bad-heart r2 weak strong bad-node bad-variant bad-item gem-level gem-illegal passive-allocate passive-refund passive-refuse equipment-replace equipment-illegal new-weapon new-weapon-roll new-weapon-requirement rare-weapon rare-weapon-roll rare-weapon-ilvl sequence-apply sequence-refuse sequence-restore sequence-weapon sequence-rare reimport-sequence-apply reimport-sequence-weapon reimport-sequence-rare reimport-divergent ascendancy ascendancy-unknown ascendancy-cross multi-set attribute-str attribute-dex attribute-int attribute-invalid; do
  stage="$work/inspect"
  mkdir "$stage"
  git -C "$work/pob" archive "$pob" | tar -xf - -C "$stage"
  (
    ulimit -f 2048
    offline timeout --kill-after=5 110 "$node" "$root/research/poe2/inspect-ci.mjs" "$work" "$offline_parent" "$(id -u)" "$fixture"
  ) || { echo 'PoE2 managed inspection failed; no PASS' >&2; exit 1; }
  if [[ $fixture == r2 || $fixture == gem-* || $fixture == passive-* || ( $fixture == sequence-* && $fixture != sequence-weapon && $fixture != sequence-rare ) ]]; then source="$work/r2-synthetic.xml"
  elif [[ $fixture == bad-* ]]; then source="$work/$fixture-synthetic.xml"
  elif [[ $fixture == equipment-replace ]]; then source="$work/compare-strong.xml"
  elif [[ $fixture == equipment-illegal ]]; then source="$work/equipment-illegal.xml"
  elif [[ $fixture == new-weapon* || $fixture == rare-weapon* || $fixture == sequence-weapon || $fixture == sequence-rare ]]; then source="$work/compare-weak.xml"
  elif [[ $fixture == attribute-* || $fixture == jewel-* ]]; then source="$work/$fixture.xml"
  elif [[ $fixture == multi-set ]]; then source="$work/multi-set.xml"
  elif [[ $fixture == ascendancy ]]; then source="$work/primary-ascendancy.xml"
  elif [[ $fixture == ascendancy-* ]]; then source="$work/$fixture.xml"
  elif [[ $fixture == reimport-divergent ]]; then source="$work/candidate-divergent.xml"
  elif [[ $fixture == reimport-sequence-* ]]; then source="$work/candidate-${fixture#reimport-}.xml"
  else source="$work/compare-$fixture.xml"; fi
  cmp -- "$source" "$stage/src/pob2-inspect.xml"
  git --git-dir="$work/pob/.git" --work-tree="$stage" diff --quiet HEAD -- || { echo 'R1 tracked engine source changed' >&2; exit 1; }
  rm -rf -- "$stage"
done
# R3: parallel requests with separate archived roots, one-shot contention,
# rejected temporary mutation and cold reload of the actual concurrent winner.
for name in accepted refused reload; do
  parallel="$work/parallel-$name"
  mkdir "$parallel"
  mkdir -p "$parallel/inspect" "$parallel/home" "$parallel/tmp" "$parallel/jit/src" "$parallel/modules"
  git -C "$work/pob" archive "$pob" | tar -xf - -C "$parallel/inspect"
  cp -- "$cli" "$parallel/jit/src/luajit"
  cp -- "$work/modules/lua-utf8.so" "$parallel/modules/lua-utf8.so"
done
(
  ulimit -f 2048
  offline timeout --kill-after=5 200 "$node" "$root/research/poe2/inspect-isolation-ci.mjs" "$work" "$offline_parent" "$(id -u)"
) || { echo 'PoE2 parallel isolation failed; no PASS' >&2; exit 1; }
for name in accepted refused reload; do
  parallel="$work/parallel-$name"
  git --git-dir="$work/pob/.git" --work-tree="$parallel/inspect" diff --quiet HEAD -- || { echo 'R3 tracked engine source changed' >&2; exit 1; }
done
"$node" --input-type=module - "$root" "$work" "$revision" "$pob" "$jit" "$utf" <<'JS'
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const [root,work,revision,pob,jit,utf]=process.argv.slice(2);
const {compareSmokeRecords}=await import(pathToFileURL(root+'/research/poe2/smoke-result.mjs'));
const first=readFileSync(work+'/out1','utf8'),second=readFileSync(work+'/out2','utf8');
const observed=compareSmokeRecords(first,second);
const {verifyNativeFixture}=await import(pathToFileURL(root+'/research/poe2/native-import-check.mjs'));
for(const phase of ['R1','R2','R3S','R3W'])verifyNativeFixture(readFileSync(work+'/'+phase.toLowerCase()+'-synthetic.xml'),first,second,phase);
const {compareObservedInspections}=await import(pathToFileURL(root+'/research/poe2/compare-inspections.mjs'));
const before=JSON.parse(readFileSync(work+'/compare-weak-result.json','utf8'));
const after=JSON.parse(readFileSync(work+'/compare-strong-result.json','utf8'));
const comparison=compareObservedInspections(before,after);
function requireComparison(ok,code){
 if(!ok){console.error('CI assertion: '+code);process.exit(1);}
}
requireComparison(comparison.context.status==='OBSERVED_CONTEXT_MATCH_PARTIAL'&&comparison.beforeSha256!==comparison.afterSha256,'SMOKE_REPEAT_MISMATCH');
requireComparison(comparison.stats.TotalDPS.absolute>0&&comparison.stats.AverageDamage.absolute>0,'R2_ITEM_BASE_DELTA');
requireComparison(comparison.stats.Life.absolute===0&&comparison.stats.ManaCost.absolute===0,'R2_ITEM_POOL_CONTEXT');
requireComparison(comparison.structure.nodes.length===0,'SMOKE_REPEAT_MISMATCH');
requireComparison(comparison.structure.skillGroups.length===0,'R2_GEM_READBACK');
requireComparison(comparison.structure.equipment.length===1&&comparison.structure.equipment[0].key==='Weapon 1'&&
 comparison.structure.equipment[0].before?.base==='Felled Greatclub'&&
 comparison.structure.equipment[0].after?.base==='Oak Greathammer','R2_ITEM_READBACK');
requireComparison(comparison.ranking==='NOT_PERFORMED','SMOKE_REPEAT_MISMATCH');
console.log(JSON.stringify({result:'R1_LINUX_SYNTHETIC_REPEAT_PASS',revision,pob,jit,utf,observed,independentReimport:'NOT_RUN',game1_0:'UNVERIFIED'}));
JS
