#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-only
# Fixed one-public-endgame qualification. Only the opt-in dedicated recipe
# or explicitly approved isolated operator run; no caller payloads.
set -euo pipefail
umask 077
[[ $# == 0 && $(id -u) != 0 ]] || { echo 'Public qualification requires an isolated non-root user and no arguments' >&2; exit 1; }
root=$(cd -- "$(dirname -- "$0")/../.." && pwd)
node=$(command -v node)
revision=$(git -C "$root" rev-parse HEAD)
[[ -z $(git -C "$root" status --porcelain) ]] || { echo 'Public qualification requires a clean research checkout' >&2; exit 1; }
profile=endgame
pob=7d6f530cbdab20389ff8bc6ba97a37ac27f74e41
jit=2460b3ff93a1c955de3d62cfc825de7d68dc272e
utf=1bb70d45208d4033dcc75efee968be70534dd3ab
emitter="$root/research/poe2/public-linux-qualification.mjs"
work= phase=prepare stage=WORKSPACE completed=0 cleanup_allowed=1
finish() {
  local status=$?
  trap - EXIT
  set +e
  if [[ $status != 0 && $phase == prepare ]]; then
    if (( status == 124 || status == 125 || status >= 128 )); then cleanup_allowed=0; fi
    "$node" "$emitter" prepare "$profile" "$work" "$revision" "$pob" "$jit" "$utf" "$stage" "$status" "$completed"
    if (( status != 124 && status != 125 && status < 128 )); then status=1; fi
  fi
  if [[ $cleanup_allowed == 1 && -n $work ]]; then
    rm -rf -- "$work"
  elif [[ -n $work ]]; then
    # This does not override the outer dispatcher's cleanup policy.
    echo 'POB2_PUBLIC_LINUX_INNER_CLEANUP_WITHHELD_UNCERTAIN' >&2
  fi
  exit "$status"
}
trap finish EXIT
for cmd in git make cc unshare timeout tar; do command -v "$cmd" >/dev/null; done
work=$(mktemp -d)
mkdir "$work/home" "$work/tmp"
baseenv=(env -i "PATH=/usr/bin:/bin" "HOME=$work/home" "TMPDIR=$work/tmp" LC_ALL=C)
source "$root/research/poe2/offline-network.sh"
stage=OFFLINE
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
stage=FETCH_POB
fetch "$work/pob" https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2.git "$pob" objects
stage=FETCH_JIT
fetch "$work/jit" https://github.com/LuaJIT/LuaJIT.git "$jit"
stage=FETCH_UTF
fetch "$work/utf" https://github.com/starwing/luautf8.git "$utf"
# The smoke module path is retained; native trials still use full archives.
stage=RUNTIME_LUA
git -C "$work/pob" archive "$pob" runtime/lua | tar -xf - -C "$work/pob"
# Build and run only in a separate verified network namespace.
# The dedicated VM/user remains the primary filesystem boundary.
stage=BUILD_JIT
offline timeout --kill-after=5 300 make -C "$work/jit" -j2
stage=BUILD_UTF
mkdir "$work/modules"
offline timeout --kill-after=5 60 cc -O2 -shared -fPIC -I"$work/jit/src" "$work/utf/lutf8lib.c" -o "$work/modules/lua-utf8.so"
cli="$work/jit/src/luajit"
stage=RUNTIME_SMOKE
offline /usr/bin/env "LUA_PATH=$work/pob/runtime/lua/?.lua;$work/pob/runtime/lua/?/init.lua" "LUA_CPATH=$work/modules/?.so" "$cli" -e 'local u=require("lua-utf8");assert(u.len("\195\169x")==2)'
# No request input or new runtime pin; only the exact original Gemling file.
printf 'POB2_PUBLIC_ENDGAME_REVISION %s %s %s %s\n' "$revision" "$pob" "$jit" "$utf"
fixture=gemling100
stage=PROJECT_ARCHIVE
mkdir "$work/project" "$work/$fixture-scratch" "$work/$fixture-state"
git -C "$root" archive "$revision" LICENSE THIRD_PARTY_NOTICES.md package.json docs research/poe2 scripts/lua src | tar -xf - -C "$work/project"
stage_trial() {
  local private="$work/$fixture-$1"
  mkdir -p "$private/inspect" "$private/home" "$private/tmp" "$private/jit/src" "$private/modules"
  git -C "$work/pob" archive "$pob" | tar -xf - -C "$private/inspect"
  cp -- "$cli" "$private/jit/src/luajit"
  cp -- "$work/modules/lua-utf8.so" "$private/modules/lua-utf8.so"
}
verify_trial() {
  local private="$work/$fixture-$1"
  git --git-dir="$work/pob/.git" --work-tree="$private/inspect" diff --quiet "$pob" --
  cmp -- "$cli" "$private/jit/src/luajit"
  cmp -- "$work/modules/lua-utf8.so" "$private/modules/lua-utf8.so"
}
stage=BASELINE_ARCHIVE
stage_trial first
stage_trial second
rc=0
phase=native cleanup_allowed=0
(
  ulimit -f 2048
  offline timeout --kill-after=5 200 "$node" "$root/research/poe2/public-endgame-engine-check.mjs" "$work" "$offline_parent" "$(id -u)"
) >"$work/$fixture-baseline-case.json" 2>&1 || rc=$?
phase=evidence
"$node" "$emitter" case "$profile" "$work" "$fixture" baseline "$rc" || exit 1
cleanup_allowed=1
verify_trial first
verify_trial second
if [[ $rc == 0 ]]; then
  # Reclaim only closed, verified owned trials before preparing the worker.
  rm -rf -- "$work/$fixture-first" "$work/$fixture-second"
  phase=prepare stage=WORKER_ARCHIVE
  stage_trial worker
  # The production-style supervisor creates its own complete native sandbox
  # from the ordinary host; never nest it inside the old offline bwrap route.
  phase=native cleanup_allowed=0
  "${baseenv[@]}" timeout --kill-after=5 240 "$node" \
    "$root/research/poe2/public-readonly-runtime-check.mjs" "$work" "$fixture" \
    >"$work/endgame-case.json" 2>&1 || rc=$?
  phase=evidence
  "$node" "$emitter" case "$profile" "$work" "$fixture" case "$rc" || exit 1
  cleanup_allowed=1
  verify_trial worker
  if [[ $rc == 0 ]]; then rm -rf -- "$work/$fixture-worker"; fi
else
  cp -- "$work/$fixture-baseline-case.json" "$work/endgame-case.json"
fi
printf '%s\n' "$rc" >"$work/$fixture-exit"
completed=1 phase=evidence
[[ -z $(git -C "$root" status --porcelain) ]]
# Only compact fixed-case output after source/runtime invariance. Keep the
# existing host receipt and the two-case campaign recipe entirely unchanged.
"$node" "$emitter" complete "$profile" "$work" "$revision" "$pob" "$jit" "$utf"
phase=complete
echo 'POB2_PUBLIC_ENDGAME_QUALIFICATION_PASS_PARTIAL'
