#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-only
# Fixed PoE2 R1 research recipe. Run only as an unprivileged, isolated CI user.
set -euo pipefail
umask 077
[[ $(id -u) != 0 ]] || { echo 'R1 requires an isolated non-root user' >&2; exit 1; }
case $# in
  0) ;;
  1) [[ $1 == --build-lab-only || $1 == --migration-only ]] || exit 64 ;;
  2) [[ $1 == --migration-only && ($2 == early || $2 == late) &&
        ${GITHUB_ACTIONS:-} == true && ${RUNNER_ENVIRONMENT:-} == github-hosted ]] || exit 64 ;;
  *) exit 64 ;;
esac
shard=${2:-all}
root=$(cd -- "$(dirname -- "$0")/../.." && pwd)
node=$(command -v node)
revision=$(git -C "$root" rev-parse HEAD)
[[ -z $(git -C "$root" status --porcelain) ]] || { echo 'R1 requires a clean research checkout' >&2; exit 1; }
for cmd in git make cc unshare timeout tar; do command -v "$cmd" >/dev/null; done
work=$(mktemp -d)
cleanup_allowed=1
finish() {
  if [[ $cleanup_allowed == 1 ]]; then
    rm -rf -- "$work"
  else
    echo 'POE2_BUILD_LAB_INNER_CLEANUP_WITHHELD_UNCERTAIN' >&2
  fi
}
trap finish EXIT
mkdir "$work/home" "$work/tmp"
baseenv=(env -i "PATH=/usr/bin:/bin" "HOME=$work/home" "TMPDIR=$work/tmp" LC_ALL=C)
source "$root/research/poe2/offline-network.sh"
source "$root/research/poe2/ci-batch.sh"
# Local timing only: existing dispatcher still forwards only the fixed
# typed result. All durations are elapsed whole seconds.
profile_end() { printf 'POB2_CI_TIMING %s %s\n' "$1" "$((SECONDS-$2))" >&2; }
phase_start=$SECONDS
offline_init || { echo 'R1 offline namespace unavailable' >&2; exit 1; }
fetch() {
  local dest=$1 url=$2 pin=$3 mode=${4:-checkout}
  "${baseenv[@]}" git init -q "$dest"
  "${baseenv[@]}" GIT_CONFIG_NOSYSTEM=1 GIT_TERMINAL_PROMPT=0 git -C "$dest" -c credential.helper= fetch -q --depth=1 "$url" "$pin"
  [[ $(git -C "$dest" rev-parse FETCH_HEAD) == "$pin" ]]
  if [[ $mode == objects ]]; then
    "${baseenv[@]}" git -C "$dest" read-tree "$pin"
  else
    "${baseenv[@]}" git -C "$dest" checkout -q --detach FETCH_HEAD
    [[ $(git -C "$dest" rev-parse HEAD) == "$pin" ]]
  fi
}
pob=7d6f530cbdab20389ff8bc6ba97a37ac27f74e41
jit=2460b3ff93a1c955de3d62cfc825de7d68dc272e
utf=1bb70d45208d4033dcc75efee968be70534dd3ab
profile_end isolation "$phase_start"
phase_start=$SECONDS
fetch "$work/pob" https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2.git "$pob" objects
fetch "$work/jit" https://github.com/LuaJIT/LuaJIT.git "$jit"
fetch "$work/utf" https://github.com/starwing/luautf8.git "$utf"
profile_end pinned-fetch "$phase_start"
phase_start=$SECONDS
git -C "$work/pob" archive "$pob" runtime/lua | tar -xf - -C "$work/pob"
# Build and run only in a separate verified network namespace.
# The dedicated VM/user remains the primary filesystem boundary.
offline timeout --kill-after=5 300 make -C "$work/jit" -j2
mkdir "$work/modules"
offline timeout --kill-after=5 60 cc -O2 -shared -fPIC -I"$work/jit/src" "$work/utf/lutf8lib.c" -o "$work/modules/lua-utf8.so"
cli="$work/jit/src/luajit"
offline /usr/bin/env "LUA_PATH=$work/pob/runtime/lua/?.lua;$work/pob/runtime/lua/?/init.lua" "LUA_CPATH=$work/modules/?.so" "$cli" -e 'local u=require("lua-utf8");assert(u.len("\195\169x")==2)'
profile_end runtime-build "$phase_start"
# Run the existing 1.0 qualification alone on an isolated hosted CI runner.
# Default R1 and the existing build-lab-only invocation retain their checks.
if [[ ${1:-} == --migration-only ]]; then
  source "$root/research/poe2/migration-1_0-qualification.sh"
  if [[ $shard != late ]]; then qualify_migration_1_0; fi
  # Extend only the existing hosted migration check. Never change enrolled R1 recipes.
  if [[ ${GITHUB_ACTIONS:-} == true && ${RUNNER_ENVIRONMENT:-} == github-hosted ]]; then
    base="$work/knight"
    mkdir -p "$base/native"
    fetch "$base/pob" https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2.git 76a451c47424c483ed5efb1e90d8ce1db524119a objects
    cp -- "$cli" "$base/native/luajit"
    cp -- "$work/modules/lua-utf8.so" "$base/native/lua-utf8.so"
    cleanup_allowed=0
    # Full replay by default; hosted shards preserve the same child and outer ceilings.
    offline timeout --kill-after=5 1300 "$node" "$root/research/poe2/knight-qualification.mjs" "$base" "$revision" "$shard"
    cleanup_allowed=1
  fi
  if [[ $shard == all ]]; then
    printf 'POB2_CI_MIGRATION_ONLY_PASS %s\n' "$revision"
  else
    printf 'POB2_CI_MIGRATION_SHARD_PASS %s %s\n' "$revision" "$shard"
  fi
  exit 0
fi
qualify_archive() {
  local corpus=457b2320a7602de1f64fcc63c67c0bb930e542bd
  local archive="$work/build-archive"
  local fixtures=research/build-encyclopedia/0.5.5-forbidden-rites
  mkdir -p "$archive/project" "$archive/scratch" "$archive/state" "$archive/corpus" \
   "$archive/artifact/inspect" "$archive/artifact/jit/src" "$archive/artifact/modules" \
   "$archive/artifact/home" "$archive/artifact/tmp"
  fetch "$work/encyclopedia" https://github.com/telldrasilo/PoB-Lab.git "$corpus" objects
  git -C "$work/encyclopedia" archive "$corpus" "$fixtures/pob" "$fixtures/timeline/pob" | tar -xf - -C "$archive/corpus"
  stage_engine "$archive/artifact/inspect"
  git -C "$root" archive "$revision" LICENSE THIRD_PARTY_NOTICES.md package.json docs research/poe2 scripts/lua src \
   | tar -xf - -C "$archive/project"
  cp -- "$cli" "$archive/artifact/jit/src/luajit"
  cp -- "$work/modules/lua-utf8.so" "$archive/artifact/modules/lua-utf8.so"
  cleanup_allowed=0
  local rc=0
  "${baseenv[@]}" timeout --kill-after=5 300 "$node" \
   "$root/research/poe2/archive-linux-qualification.mjs" "$archive" "$pob" || rc=$?
  if (( rc == 0 || rc == 1 )); then cleanup_allowed=1; fi
  (( rc == 0 )) || exit "$rc"
  rm -rf -- "$archive"
}
# The owner-local diagnostic uses the same artifact and sandbox as the enrolled recipe.
qualify_build_lab() {
  local current_pob=473b801a0c64ab8d735f92077334e49134c4c8c5
  local current="$work/build-lab-current"
  # Bubblewrap mounts private tmpfs over these directories after mounting
  # the artifact read-only at /work. It cannot create them under that bind.
  mkdir -p "$current/project" "$current/scratch" "$current/state" \
   "$current/artifact/inspect" "$current/artifact/jit/src" "$current/artifact/modules" \
   "$current/artifact/home" "$current/artifact/tmp"
  # Keep the already verified historical index and worktree intact.
  local -a git_env=("${baseenv[@]}" GIT_CONFIG_NOSYSTEM=1 GIT_TERMINAL_PROMPT=0)
  "${git_env[@]}" git -C "$work/pob" update-ref refs/heads/historical "$pob"
  "${git_env[@]}" timeout --kill-after=5 240 git -C "$work/pob" -c credential.helper= fetch -q --depth=1 \
   https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2.git "$current_pob"
  [[ $(git -C "$work/pob" rev-parse FETCH_HEAD) == "$current_pob" ]]
  git -C "$work/pob" archive "$current_pob" | tar -xf - -C "$current/artifact/inspect"
  git -C "$root" archive "$revision" LICENSE THIRD_PARTY_NOTICES.md package.json docs research/poe2 scripts/lua src \
   | tar -xf - -C "$current/project"
  cp -- "$cli" "$current/artifact/jit/src/luajit"
  cp -- "$work/modules/lua-utf8.so" "$current/artifact/modules/lua-utf8.so"
  # The composed worker establishes its own OS namespace from the ordinary
  # guest. If closure is uncertain, retain the private admission evidence.
  cleanup_allowed=0
  local rc=0
  "${baseenv[@]}" timeout --kill-after=5 210 "$node" \
   "$root/research/poe2/build-lab-linux-qualification.mjs" "$current" "$current_pob" || rc=$?
  if (( rc == 0 || rc == 1 )); then cleanup_allowed=1; fi
  (( rc == 0 )) || exit "$rc"
}
if [[ $# == 1 ]]; then
  qualify_build_lab
  exit 0
fi
# Each trial is extracted directly from the exact pinned objects. The paired
# schedule therefore holds at most two complete engine trees.
phase_start=$SECONDS
pob_objects="$work/pob"
stage_engine() {
  [[ -d $1 && ! -L $1 && -z $(ls -A -- "$1") ]]
  git -C "$pob_objects" archive "$pob" | tar -xf - -C "$1"
}
profile_end source-staging "$phase_start"
phase_start=$SECONDS
offline timeout --kill-after=5 30 "$node" "$root/research/poe2/build-lab-ci.mjs" plan >"$work/build-lab-plan.json"
for trial in 1 2; do
  stage="$work/trial$trial"
  mkdir "$stage"
  stage_engine "$stage"
  cp -- "$work/build-lab-plan.json" "$stage/src/build-lab-plan.json"
  lab_files=(build-lab-{1,2,3}.xml build-lab-capture.json)
  if [[ $trial == 2 ]]; then
    for fixture in r1 r2 r3s r3w; do
      cp -- "$work/decoded-$fixture-synthetic.xml" "$stage/src/$fixture-synthetic.xml"
    done
    for name in "${lab_files[@]}"; do cp -- "$work/$name" "$stage/src/$name"; done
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
  git --git-dir="$work/pob/.git" --work-tree="$stage" diff --quiet "$pob" -- || { echo 'R1 tracked engine source changed' >&2; exit 1; }
  cmp -- "$work/build-lab-plan.json" "$stage/src/build-lab-plan.json"
  if [[ $trial == 1 ]]; then
    for name in "${lab_files[@]}"; do
      [[ -f "$stage/src/$name" && ! -L "$stage/src/$name" ]]
      cp -- "$stage/src/$name" "$work/$name"
    done
    offline timeout --kill-after=5 30 "$node" "$root/research/poe2/build-lab-ci.mjs" check "$work" >"$work/build-lab-digests.json"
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
    for name in "${lab_files[@]}"; do cmp -- "$work/$name" "$stage/src/$name"; done
    cat "$work/build-lab-digests.json"
  fi
  rm -rf -- "$stage"
done
profile_end initial-native-trials "$phase_start"
phase_start=$SECONDS
# Each case owns a private mutable root, input copies, interpreter/module
# copies and scratch. Original checks and one-shot behavior stay inside it.
mkdir "$work/cases"
run_managed_case() {
  local fixture=$1 master=$work
  local work="$master/cases/$fixture"
  local stage="$work/inspect" source f start
  local -a baseenv=(env -i "PATH=/usr/bin:/bin" "HOME=$work/home" "TMPDIR=$work/tmp" LC_ALL=C)
  mkdir "$work"
  mkdir -p "$stage" "$work/home" "$work/tmp" "$work/jit/src" "$work/modules"
  shopt -s nullglob
  local -a seeds=("$master/out1" "$master"/*.xml "$master"/*-expected.txt
    "$master"/compare-*-result.json "$master"/candidate-*-expected.json)
  start=$SECONDS
  for f in "${seeds[@]}"; do
    [[ -f $f && ! -L $f ]]
    cp -- "$f" "$work/"
  done
  stage_engine "$stage"
  cp -- "$master/jit/src/luajit" "$work/jit/src/luajit"
  cp -- "$master/modules/lua-utf8.so" "$work/modules/lua-utf8.so"
  profile_end "$fixture-stage" "$start"
  start=$SECONDS
  (
    ulimit -f 2048
    offline timeout --kill-after=5 110 "$node" "$root/research/poe2/inspect-ci.mjs" "$work" "$offline_parent" "$(id -u)" "$fixture"
  )
  profile_end "$fixture-engine" "$start"
  start=$SECONDS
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
  git --git-dir="$master/pob/.git" --work-tree="$stage" diff --quiet "$pob" -- || { echo 'R1 tracked engine source changed' >&2; return 1; }
  for f in "${seeds[@]}"; do cmp -- "$f" "$work/${f##*/}"; done
  cmp -- "$master/jit/src/luajit" "$work/jit/src/luajit"
  cmp -- "$master/modules/lua-utf8.so" "$work/modules/lua-utf8.so"
  profile_end "$fixture-verify" "$start"
}
harvest_managed_case() {
  local fixture=$1 private="$work/cases/$1" f
  local -a outputs=()
  case "$fixture" in
    weak|strong) outputs=("compare-$fixture-result.json");;
    sequence-apply|sequence-weapon|sequence-rare)
      outputs=("candidate-$fixture.xml" "candidate-$fixture-expected.json");;
  esac
  # Only the exact predecessor artifacts consumed by later cases survive.
  for f in "${outputs[@]}"; do
    [[ -f "$private/$f" && ! -L "$private/$f" && ! -e "$work/$f" && ! -L "$work/$f" ]]
    cp -- "$private/$f" "$work/$f"
    cmp -- "$private/$f" "$work/$f"
  done
  rm -rf -- "$private"
}
run_managed_batches
profile_end managed-batches "$phase_start"
phase_start=$SECONDS
# R3: parallel requests with separate archived roots, one-shot contention,
# rejected temporary mutation and cold reload of the actual concurrent winner.
stage_parallel() {
  local name=$1 parallel="$work/parallel-$1"
  mkdir "$parallel"
  mkdir -p "$parallel/inspect" "$parallel/home" "$parallel/tmp" "$parallel/jit/src" "$parallel/modules"
  stage_engine "$parallel/inspect"
  cp -- "$cli" "$parallel/jit/src/luajit"
  cp -- "$work/modules/lua-utf8.so" "$parallel/modules/lua-utf8.so"
}
stage_parallel accepted
stage_parallel refused
capture_started=$SECONDS
(
  ulimit -f 2048
  offline timeout --kill-after=5 200 "$node" "$root/research/poe2/inspect-isolation-ci.mjs" "$work" "$offline_parent" "$(id -u)" capture
) || { echo 'PoE2 parallel isolation failed; no PASS' >&2; exit 1; }
reload_seconds=$((200-SECONDS+capture_started))
(( reload_seconds > 0 )) || { echo 'PoE2 parallel isolation budget exhausted; no PASS' >&2; exit 1; }
for name in accepted refused; do
  parallel="$work/parallel-$name"
  git --git-dir="$work/pob/.git" --work-tree="$parallel/inspect" diff --quiet "$pob" -- || { echo 'R3 tracked engine source changed' >&2; exit 1; }
  cmp -- "$cli" "$parallel/jit/src/luajit"
  cmp -- "$work/modules/lua-utf8.so" "$parallel/modules/lua-utf8.so"
done
# Preserve the actual winning candidate and its bounded reference outside
# these verified, closed trees. Prepare the cold reload outside ulimit.
rm -rf -- "$work/parallel-accepted" "$work/parallel-refused"
stage_parallel reload
(
  ulimit -f 2048
  offline timeout --kill-after=5 "$reload_seconds" "$node" "$root/research/poe2/inspect-isolation-ci.mjs" "$work" "$offline_parent" "$(id -u)" reload
) || { echo 'PoE2 parallel cold reload failed; no PASS' >&2; exit 1; }
git --git-dir="$work/pob/.git" --work-tree="$work/parallel-reload/inspect" diff --quiet "$pob" -- || { echo 'R3 tracked engine source changed' >&2; exit 1; }
cmp -- "$cli" "$work/parallel-reload/jit/src/luajit"
cmp -- "$work/modules/lua-utf8.so" "$work/parallel-reload/modules/lua-utf8.so"
profile_end parallel-isolation "$phase_start"
phase_start=$SECONDS

rm -rf -- "$work/parallel-reload"
qualify_archive
profile_end archive-readonly "$phase_start"
phase_start=$SECONDS
source "$root/research/poe2/migration-1_0-qualification.sh"
qualify_migration_1_0
profile_end migration-1_0 "$phase_start"
phase_start=$SECONDS
qualify_build_lab
profile_end build-lab-current "$phase_start"
phase_start=$SECONDS
# Verify the index used for each source comparison still matches the pin.
git -C "$work/pob" diff --cached --quiet "$pob" --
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
profile_end final-evidence "$phase_start"
