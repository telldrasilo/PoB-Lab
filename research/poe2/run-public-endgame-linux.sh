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
# No request input or new runtime pin; only the exact original Gemling file.
printf 'POB2_PUBLIC_ENDGAME_REVISION %s %s %s %s\n' "$revision" "$pob" "$jit" "$utf"
fixture=gemling100
mkdir "$work/project" "$work/$fixture-scratch" "$work/$fixture-state"
git -C "$root" archive "$revision" LICENSE THIRD_PARTY_NOTICES.md package.json docs research/poe2 scripts/lua src | tar -xf - -C "$work/project"
for trial in first second worker; do
  private="$work/$fixture-$trial"
  mkdir -p "$private/inspect" "$private/home" "$private/tmp" "$private/jit/src" "$private/modules"
  git -C "$work/pob" archive "$pob" | tar -xf - -C "$private/inspect"
  cp -- "$cli" "$private/jit/src/luajit"
  cp -- "$work/modules/lua-utf8.so" "$private/modules/lua-utf8.so"
done
rc=0
(
  ulimit -f 2048
  offline timeout --kill-after=5 200 "$node" "$root/research/poe2/public-endgame-engine-check.mjs" "$work" "$offline_parent" "$(id -u)"
) >"$work/$fixture-baseline-case.json" 2>&1 || rc=$?
if [[ $rc == 0 ]]; then
  # The production-style supervisor creates its own complete native sandbox
  # from the ordinary host; never nest it inside the old offline bwrap route.
  "${baseenv[@]}" timeout --kill-after=5 240 "$node" \
    "$root/research/poe2/public-readonly-runtime-check.mjs" "$work" "$fixture" \
    >"$work/endgame-case.json" 2>&1 || rc=$?
else
  cp -- "$work/$fixture-baseline-case.json" "$work/endgame-case.json"
fi
for trial in first second worker; do
  private="$work/$fixture-$trial"
  git --git-dir="$work/pob/.git" --work-tree="$private/inspect" diff --quiet HEAD --
  cmp -- "$cli" "$private/jit/src/luajit"
  cmp -- "$work/modules/lua-utf8.so" "$private/modules/lua-utf8.so"
done
[[ -z $(git -C "$root" status --porcelain) ]]
# Only compact fixed-case output after source/runtime invariance. Keep the
# existing host receipt and the two-case campaign recipe entirely unchanged.
"$node" --input-type=module - "$root" "$work" "$revision" "$pob" "$jit" "$utf" "$rc" <<'JS'
import {readFileSync,statSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const [root,work,revision,pob,jit,utf,rc]=process.argv.slice(2);
const {createPublicEndgameEnvelope}=await import(pathToFileURL(root+'/src/public-endgame-ci-receipt.mjs'));
const {PUBLIC_CAMPAIGN_PINS}=await import(pathToFileURL(root+'/src/public-ci-receipt.mjs'));
try{
 const path=work+'/endgame-case.json';
 if(statSync(path).size>8192||!['0','1'].includes(rc)||!(/^[a-f0-9]{40}$/).test(revision)||
  pob!==PUBLIC_CAMPAIGN_PINS.pob||jit!==PUBLIC_CAMPAIGN_PINS.jit||utf!==PUBLIC_CAMPAIGN_PINS.utf)throw Error();
 const line=readFileSync(path,'utf8').trim(),row=JSON.parse(line);
 if(JSON.stringify(row)!==line)throw Error();
 const envelope=createPublicEndgameEnvelope(revision,row);
 if(rc==='0'?row.result!=='VERIFIED_PUBLIC_ENDGAME_REPEAT_PARTIAL':row.result!=='FAIL')throw Error();
 console.log(JSON.stringify(envelope));
}catch{
 console.error('POB2_PUBLIC_ENDGAME_EVIDENCE_UNVERIFIED');
 process.exitCode=1;
}
JS
[[ $rc == 0 ]] || exit 1
echo 'POB2_PUBLIC_ENDGAME_QUALIFICATION_PASS_PARTIAL'
