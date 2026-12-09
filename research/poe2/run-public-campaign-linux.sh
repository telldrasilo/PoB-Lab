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
# Reuse the identical approved upstream pins and offline preparation above.
# Only these two already published fixed fixtures; no caller inputs or URLs.
printf 'POB2_PUBLIC_QUALIFICATION_REVISION %s %s %s %s\n' "$revision" "$pob" "$jit" "$utf"
# Fixed immutable project release for the isolated worker, without a .git
# checkout, owner data or ambient dependencies. Test admission comes from this
# clean exact revision; production admission remains independently enrolled.
mkdir "$work/project"
git -C "$root" archive "$revision" LICENSE THIRD_PARTY_NOTICES.md package.json docs research/poe2 scripts/lua src | tar -xf - -C "$work/project"
failed=0
for fixture in oracle25 mercenary41; do
  trials=(first second worker)
  mkdir "$work/$fixture-scratch" "$work/$fixture-state"
  for trial in "${trials[@]}"; do
    private="$work/$fixture-$trial"
    mkdir -p "$private/inspect" "$private/home" "$private/tmp" "$private/jit/src" "$private/modules"
    git -C "$work/pob" archive "$pob" | tar -xf - -C "$private/inspect"
    cp -- "$cli" "$private/jit/src/luajit"
    cp -- "$work/modules/lua-utf8.so" "$private/modules/lua-utf8.so"
  done
  rc=0
  (
    ulimit -f 2048
    offline timeout --kill-after=5 200 "$node" "$root/research/poe2/public-campaign-engine-check.mjs" "$work" "$offline_parent" "$(id -u)" "$fixture"
  ) >"$work/$fixture-baseline-case.json" 2>&1 || rc=$?
  if [[ $rc == 0 ]]; then
    # The new supervisor owns its fresh OS boundary. Launch it from the
    # ordinary host, not from inside the legacy offline/bwrap namespace.
    # Copy preparation is outside the native per-file limit; the executor
    # applies the same native limits inside its own read-only sandbox.
    "${baseenv[@]}" timeout --kill-after=5 240 "$node" \
      "$root/research/poe2/public-readonly-runtime-check.mjs" "$work" "$fixture" \
      >"$work/$fixture-case.json" 2>&1 || rc=$?
  else
    cp -- "$work/$fixture-baseline-case.json" "$work/$fixture-case.json"
  fi
  printf '%s\n' "$rc" >"$work/$fixture-exit"
  if [[ $rc != 0 ]]; then
    printf 'POB2_PUBLIC_CASE_FAILED %s\n' "$fixture" >&2
    failed=1
  fi
  for trial in "${trials[@]}"; do
    private="$work/$fixture-$trial"
    git --git-dir="$work/pob/.git" --work-tree="$private/inspect" diff --quiet HEAD -- || {
      echo 'Public qualification: tracked engine source changed' >&2
      exit 1
    }
    cmp -- "$cli" "$private/jit/src/luajit"
    cmp -- "$work/modules/lua-utf8.so" "$private/modules/lua-utf8.so"
  done
done
[[ -z $(git -C "$root" status --porcelain) ]] || {
  echo 'Public qualification: tracked repository changed' >&2
  exit 1
}
# Only after both case runs and all source/runtime invariance checks, emit
# one compact typed envelope. No raw case logs ever leave this process.
"$node" --input-type=module - "$root" "$work" "$revision" "$pob" "$jit" "$utf" <<'JS'
import {readFileSync,statSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const [root,work,revision,pob,jit,utf]=process.argv.slice(2);
const {PUBLIC_CAMPAIGN_PINS,createPublicCampaignEnvelope}=await import(pathToFileURL(root+'/src/public-ci-receipt.mjs'));
try{
 if(pob!==PUBLIC_CAMPAIGN_PINS.pob||jit!==PUBLIC_CAMPAIGN_PINS.jit||utf!==PUBLIC_CAMPAIGN_PINS.utf)throw Error();
 const cases=['oracle25','mercenary41'].map(key=>{
  const path=work+'/'+key+'-case.json';
  if(statSync(path).size>8192)throw Error();
  const line=readFileSync(path,'utf8').trim(),row=JSON.parse(line);
  if(JSON.stringify(row)!==line)throw Error();
  const rc=readFileSync(work+'/'+key+'-exit','utf8').trim();
  if(!['0','1'].includes(rc)||(rc==='0')!==(row.result==='VERIFIED_PUBLIC_CAMPAIGN_REPEAT_PARTIAL'))throw Error();
  return row;
 });
 console.log(JSON.stringify(createPublicCampaignEnvelope(revision,cases)));
}catch{
 console.error('POB2_PUBLIC_EVIDENCE_UNVERIFIED');
 process.exitCode=1;
}
JS
[[ $failed == 0 ]] || exit 1
echo 'POB2_PUBLIC_CAMPAIGN_QUALIFICATION_PASS_PARTIAL'
