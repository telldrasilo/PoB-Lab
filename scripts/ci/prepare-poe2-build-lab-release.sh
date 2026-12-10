#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-only
# Operator staging on Ubuntu. Everything here is unprivileged and disposable.
set -euo pipefail
umask 077
archive=0
if [[ $# == 2 && $1 == --archive ]]; then archive=1; shift; fi
[[ $# == 1 && $1 =~ ^[a-f0-9]{40}$ && $(id -u) != 0 ]] || exit 64
revision=$1
stage_name=pob-build-lab-release
qualification=build-lab-linux-qualification
pob=473b801a0c64ab8d735f92077334e49134c4c8c5
prepared=POE2_BUILD_LAB_RELEASE_PREPARED
archive_code=
if (( archive )); then
  [[ $revision == 392f2e02c518470d4c006a8a9a98ba7c02683189 ]] || exit 65
  stage_name=pob-archive-release
  qualification=archive-linux-qualification
  pob=7d6f530cbdab20389ff8bc6ba97a37ac27f74e41
  prepared=POE2_ARCHIVE_RELEASE_PREPARED
  archive_code=7594d69146099e98d81350ddfe9da5c6f82943f25ae1761ba5a9b2c672642ff5
fi
/usr/bin/node -e 'const [major,minor]=process.versions.node.split(".").map(Number);if(major<22||(major===22&&minor<13))process.exit(65)'
source_dir=$(git rev-parse --show-toplevel)
[[ $(git -C "$source_dir" rev-parse HEAD) == "$revision" ]] || exit 65
[[ -z $(git -C "$source_dir" status --porcelain --untracked-files=all) ]] || exit 65

work=$(mktemp -d "$HOME/$stage_name.XXXXXXXX")
printf 'PoE2 private staging %s\n' "$work" >&2
mkdir "$work/home" "$work/tmp"
baseenv=(env -i "PATH=/usr/bin:/bin" "HOME=$work/home" "TMPDIR=$work/tmp" LC_ALL=C)
git_env=("${baseenv[@]}" GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null GIT_TERMINAL_PROMPT=0)
# The checkout is the exact PoE2 project being qualified.
source "$source_dir/research/poe2/offline-network.sh"
offline_init
fetch() {
  local dir=$1 url=$2 pin=$3
  "${git_env[@]}" git init -q "$dir"
  "${git_env[@]}" timeout --kill-after=5 240 git -C "$dir" -c credential.helper= \
    -c core.hooksPath=/dev/null fetch -q --depth=1 "$url" "$pin"
  [[ $(git -C "$dir" rev-parse FETCH_HEAD) == "$pin" ]] || exit 65
}
jit=2460b3ff93a1c955de3d62cfc825de7d68dc272e
utf=1bb70d45208d4033dcc75efee968be70534dd3ab
fetch "$work/pob" https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2.git "$pob"
fetch "$work/jit" https://github.com/LuaJIT/LuaJIT.git "$jit"
fetch "$work/utf" https://github.com/starwing/luautf8.git "$utf"
"${git_env[@]}" git -C "$work/jit" -c core.hooksPath=/dev/null checkout -q --detach "$jit"
"${git_env[@]}" git -C "$work/utf" -c core.hooksPath=/dev/null checkout -q --detach "$utf"
current="$work/candidate"
mkdir -p "$current/project" "$current/scratch" "$current/state" \
  "$current/artifact/inspect" "$current/artifact/jit/src" "$current/artifact/modules" \
  "$current/artifact/home" "$current/artifact/tmp"
if (( archive )); then
  corpus=457b2320a7602de1f64fcc63c67c0bb930e542bd
  fixtures=research/build-encyclopedia/0.5.5-forbidden-rites
  mkdir "$current/corpus"
  fetch "$work/encyclopedia" https://github.com/telldrasilo/PoB-Lab.git "$corpus"
  git -C "$work/encyclopedia" archive "$corpus" "$fixtures/pob" "$fixtures/timeline/pob" \
    | tar -xf - -C "$current/corpus"
fi
offline timeout --kill-after=5 300 make -C "$work/jit" -j2
offline timeout --kill-after=5 60 cc -O2 -shared -fPIC -I"$work/jit/src" \
  "$work/utf/lutf8lib.c" -o "$current/artifact/modules/lua-utf8.so"
install -m 0755 "$work/jit/src/luajit" "$current/artifact/jit/src/luajit"
git -C "$work/pob" archive "$pob" | tar --same-permissions -xf - -C "$current/artifact/inspect"
git -C "$source_dir" -c core.autocrlf=false -c core.eol=lf archive "$revision" \
  LICENSE THIRD_PARTY_NOTICES.md package.json docs research/poe2 scripts/lua src \
  | tar --same-permissions -xf - -C "$current/project"
# Normalize execute bits before verifying the image copied to the production account.
chmod -R a+rX,go-w "$current/project" "$current/artifact"
"${baseenv[@]}" timeout --kill-after=5 300 /usr/bin/node \
  "$current/project/research/poe2/$qualification.mjs" "$current" "$pob"
"${baseenv[@]}" /usr/bin/node --input-type=module - "$current" "$revision" "$prepared" "$archive_code" <<'JS'
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const [root, projectRevision, result, expectedCode] = process.argv.slice(2);
const {inspectPreparedArtifact} = await import(pathToFileURL(join(root, 'project/research/poe2/readonly-snapshot-supervisor.mjs')));
const codeDigest = (await inspectPreparedArtifact(join(root, 'project'), { profile: 'project' })).digest;
const runtimeDigest = (await inspectPreparedArtifact(join(root, 'artifact'))).digest;
if (expectedCode && codeDigest !== expectedCode) throw Error('ARCHIVE_RELEASE_CODE_DIGEST');
console.log(JSON.stringify({ result, root, projectRevision, codeDigest, runtimeDigest }));
JS
