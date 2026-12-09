#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-only
# Fixed two-public-fixture qualification. Separate opt-in CI recipe or
# approved operator-local run; never an arbitrary-input engine service.
set -euo pipefail
umask 077
[[ $# == 0 && $(id -u) != 0 ]] || { echo 'Public qualification requires an isolated non-root user and no arguments' >&2; exit 1; }
root=$(cd -- "$(dirname -- "$0")/../.." && pwd)
node=$(command -v node)
revision=$(git -C "$root" rev-parse HEAD)
[[ -z $(git -C "$root" status --porcelain) ]] || { echo 'Public qualification requires a clean research checkout' >&2; exit 1; }
profile=campaign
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
    # A top-level EXIT trap also observes failures inside fetch/archive
    # functions. No ERR inheritance or duplicate subshell envelopes.
    "$node" "$emitter" prepare "$profile" "$work" "$revision" "$pob" "$jit" "$utf" "$stage" "$status" "$completed"
    if (( status != 124 && status != 125 && status < 128 )); then status=1; fi
  fi
  if [[ $cleanup_allowed == 1 && -n $work ]]; then
    rm -rf -- "$work"
  elif [[ -n $work ]]; then
    # The outer CI dispatcher retains its own independent cleanup contract.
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
    # Populate the index for the existing full tracked-file diff without
    # materializing an unused fourth engine working tree.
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
# Keep the original UTF8 smoke search path, using only its exact pinned Lua
# module directory here. Every native trial below still gets the full archive.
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
# Reuse the identical approved upstream pins and offline preparation above.
# Only these two already published fixed fixtures; no caller inputs or URLs.
printf 'POB2_PUBLIC_QUALIFICATION_REVISION %s %s %s %s\n' "$revision" "$pob" "$jit" "$utf"
# Fixed immutable project release for the isolated worker, without a .git
# checkout, owner data or ambient dependencies. Test admission comes from this
# clean exact revision; production admission remains independently enrolled.
stage=PROJECT_ARCHIVE
mkdir "$work/project"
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
for fixture in oracle25 mercenary41; do
  phase=prepare stage=BASELINE_ARCHIVE
  mkdir "$work/$fixture-scratch" "$work/$fixture-state"
  stage_trial first
  stage_trial second
  rc=0
  phase=native cleanup_allowed=0
  (
    ulimit -f 2048
    offline timeout --kill-after=5 200 "$node" "$root/research/poe2/public-campaign-engine-check.mjs" "$work" "$offline_parent" "$(id -u)" "$fixture"
  ) >"$work/$fixture-baseline-case.json" 2>&1 || rc=$?
  phase=evidence
  "$node" "$emitter" case "$profile" "$work" "$fixture" baseline "$rc" || exit 1
  cleanup_allowed=1
  verify_trial first
  verify_trial second
  if [[ $rc == 0 ]]; then
    # Both independent native trials are closed and their complete source
    # and runtime bytes are unchanged. Only owned temporary copies go away.
    rm -rf -- "$work/$fixture-first" "$work/$fixture-second"
    phase=prepare stage=WORKER_ARCHIVE
    stage_trial worker
    # The new supervisor owns its fresh OS boundary. Launch it from the
    # ordinary host, not from inside the legacy offline/bwrap namespace.
    # Copy preparation is outside the native per-file limit; the executor
    # applies the same native limits inside its own read-only sandbox.
    phase=native cleanup_allowed=0
    "${baseenv[@]}" timeout --kill-after=5 240 "$node" \
      "$root/research/poe2/public-readonly-runtime-check.mjs" "$work" "$fixture" \
      >"$work/$fixture-case.json" 2>&1 || rc=$?
    phase=evidence
    "$node" "$emitter" case "$profile" "$work" "$fixture" case "$rc" || exit 1
    cleanup_allowed=1
    verify_trial worker
    if [[ $rc == 0 ]]; then rm -rf -- "$work/$fixture-worker"; fi
  else
    cp -- "$work/$fixture-baseline-case.json" "$work/$fixture-case.json"
  fi
  printf '%s\n' "$rc" >"$work/$fixture-exit"
  if [[ $rc != 0 ]]; then
    printf 'POB2_PUBLIC_CASE_FAILED %s\n' "$fixture" >&2
  fi
  completed=$((completed+1))
done
phase=evidence
[[ -z $(git -C "$root" status --porcelain) ]] || {
  echo 'Public qualification: tracked repository changed' >&2
  exit 1
}
# Only after both case runs and all source/runtime invariance checks, emit
# one compact typed envelope. No raw case logs ever leave this process.
"$node" "$emitter" complete "$profile" "$work" "$revision" "$pob" "$jit" "$utf"
phase=complete
echo 'POB2_PUBLIC_CAMPAIGN_QUALIFICATION_PASS_PARTIAL'
