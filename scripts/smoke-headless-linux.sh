#!/usr/bin/env bash
# Fresh private scratch only; never installs system packages or uses owner builds.
set -euo pipefail
umask 077
[[ $(uname -s) == Linux ]] || { echo LINUX_REQUIRED; exit 1; }
for tool in git node npm make cc tar timeout; do command -v "$tool" >/dev/null || { echo "MISSING_TOOL: $tool"; exit 1; }; done
repo=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)
root=$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/poblab-linux.XXXXXXXX")
trap 'rm -rf -- "$root"' EXIT
trap 'exit 143' TERM
trap 'exit 130' INT
mkdir -p "$root/project" "$root/home" "$root/tmp" "$root/builds"
# Exact checked-out revision, no persistent variant storage or local untracked files.
git -C "$repo" archive HEAD | tar -x -C "$root/project"
project="$root/project"
export HOME="$root/home" TMPDIR="$root/tmp"
export XDG_CONFIG_HOME="$HOME/.config" XDG_CACHE_HOME="$HOME/.cache" XDG_DATA_HOME="$HOME/.local/share"
export GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null GIT_TERMINAL_PROMPT=0
export npm_config_cache="$root/npm-cache" npm_config_userconfig=/dev/null
unset POB_ARGS POE_SESSION_ID POBLAB_API_TOKEN CONTROL_PLANE_API_KEY POB_DEBUG LUA_INIT LUA_PATH LUA_CPATH
export POE_TRADE_ENABLED=false POB_DIRECTORY="$root/builds" POB_API_STDIO=0
lock="$project/docs/UPSTREAM_LOCK.json"
linux_lock="$project/docs/LINUX_ENGINE_LOCK.json"
field(){ node -e 'const x=require(process.argv[1]);const v=x[process.argv[2]][process.argv[3]];if(typeof v!=="string")process.exit(1);console.log(v)' "$1" "$2" "$3"; }
checkout(){
  local lockfile=$1 key=$2 dest=$3 url sha
  url=$(field "$lockfile" "$key" url); sha=$(field "$lockfile" "$key" commit)
  [[ $url == https://github.com/* && $sha =~ ^[0-9a-f]{40}$ ]] || { echo INVALID_LOCK; return 1; }
  git init -q "$dest"
  git -C "$dest" remote add origin "$url"
  git -C "$dest" fetch --depth=1 --no-tags origin "$sha"
  git -C "$dest" checkout --quiet --detach FETCH_HEAD
  [[ $(git -C "$dest" rev-parse HEAD) == "$sha" ]] || { echo PIN_MISMATCH; return 1; }
  echo "LINUX_PIN_VERIFIED: $key $sha"
}
checkout "$lock" pob_engine "$root/PoB"
checkout "$lock" pob_mcp "$root/pob-mcp"
checkout "$lock" luajit "$root/LuaJIT"
checkout "$linux_lock" luautf8 "$root/luautf8"
for f in lutf8lib.c unidata.h; do
  key=lutf8lib_blob; [[ $f == unidata.h ]] && key=unidata_blob
  [[ $(git -C "$root/luautf8" hash-object "$f") == $(field "$linux_lock" luautf8 "$key") ]] || { echo LUAUTF8_BLOB_MISMATCH; exit 1; }
done
echo LINUX_BUILD_LUAJIT
make -C "$root/LuaJIT" -j2 PREFIX="$root/luajit-install"
make -C "$root/LuaJIT" install PREFIX="$root/luajit-install"
export POB_CMD="$root/luajit-install/bin/luajit"
export PATH="$root/luajit-install/bin:$PATH"
native="$HOME/.luarocks/lib/lua/5.1"
mkdir -p "$native"
cc -O2 -shared -fPIC -I"$root/LuaJIT/src" "$root/luautf8/lutf8lib.c" -o "$native/lua-utf8.so"
LUA_CPATH="$native/?.so;;" "$POB_CMD" -e 'local u=require("lua-utf8"); assert(u.len("abc")==3); local ffi=require("ffi"); assert(ffi.load("libz.so.1")); print("LINUX_NATIVE_MODULES_PASSED")'
"$POB_CMD" -v
echo LINUX_BUILD_PINNED_BRIDGE
(cd "$root/pob-mcp" && npm ci --ignore-scripts --no-audit --no-fund && npm run build)
export POB_PATH="$root/PoB/src" POBLAB_UPSTREAM_ROOT="$root/pob-mcp"
export LUA_INIT="@$project/scripts/lua/headless-compat.lua"
export POB_LUA_ENABLED=true
cd "$root/pob-mcp"
# Reuse the actual Windows acceptance scripts unchanged, not a mock bridge.
echo LINUX_STAGE_CORE
timeout 240s node "$project/scripts/verify-headless-core.mjs"
echo LINUX_STAGE_CURRENT_TREE
timeout 300s node "$project/scripts/verify-current-tree.mjs"
echo LINUX_STAGE_CURRENT_MASTERIES
# Expanded synthetic transformations exceeded 600s on hosted Linux (exit 124).
# Bound the complete suite separately from individual engine/request deadlines.
# Preserve all acceptance cases and the workflow's 35-minute total cap.
timeout 900s node "$project/scripts/verify-current-masteries.mjs"
echo LINUX_STAGE_ITEMS_AND_BASELINE
timeout 900s node "$project/scripts/verify-item-simulation.mjs"
git -C "$root/PoB" diff --exit-code --quiet
git -C "$root/pob-mcp" diff --exit-code --quiet
echo 'RESULT: LINUX_PINNED_ENGINE_REIMPORT_PASSED'
