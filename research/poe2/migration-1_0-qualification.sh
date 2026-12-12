# SPDX-License-Identifier: GPL-3.0-only
# Fixed candidate case appended to the existing research R1 suite.
# Reuse the enrolled runner's offline namespace, exact-source staging and
# dedicated VM/account. No new CI recipe, host service or production pin.
qualify_migration_1_0() {
  local migration_pin=9a094f80853e72e5ca4a71530363dd5ea478dcb0
  local base="$work/migration-1_0" stage trial name rc input script
  mkdir "$base"
  fetch "$base/pob" https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2.git "$migration_pin" objects
  for trial in capture reimport gem-baseline gem-edit gem-repeat gem-cold gem-refuse gem-import gem-import-repeat gem-import-cold \
    gem-ranger-design gem-ranger-baseline gem-ranger-edit gem-ranger-repeat gem-ranger-cold \
    gem-dot-baseline gem-dot-edit gem-dot-repeat gem-dot-cold gem-dot-refuse \
    gem-support-baseline gem-support-edit gem-support-repeat gem-support-cold \
    gem-support-noop-baseline gem-support-noop-edit gem-support-noop-repeat gem-opaque-item \
    gem-summoner-fixture gem-zombie-baseline gem-zombie-edit gem-zombie-repeat gem-zombie-cold gem-empty-meta gem-third-set; do
    input=/dev/null
    script=migration-1_0-smoke.lua
    if [[ $trial == gem-* ]]; then
      "$node" "$root/research/poe2/migration-1_0-gem-qualification.mjs" "$base" "${trial#gem-}"
      input="$base/$trial.in"
      script=migration-1_0-gem-worker.lua
      if [[ $trial == gem-summoner-fixture ]]; then
        input=/dev/null
        script=migration-1_0-minion-fixture.lua
      fi
    fi
    stage="$base/$trial"
    mkdir -p "$stage/engine" "$stage/home" "$stage/tmp" "$stage/native"
    git -C "$base/pob" archive "$migration_pin" | tar -xf - -C "$stage/engine"
    "$node" "$root/research/poe2/migration-1_0-evidence.mjs" source "$stage/engine" "$migration_pin"
    cp -- "$cli" "$stage/native/luajit"
    cp -- "$work/modules/lua-utf8.so" "$stage/native/lua-utf8.so"
    if [[ $trial == reimport ]]; then
      for name in witch duelist shadow; do cp -- "$base/migration-$name.xml" "$stage/engine/src/"; done
    fi
    cleanup_allowed=0
    rc=0
    (
      cd "$stage/engine/src"
      local -a baseenv=(env -i "PATH=/usr/bin:/bin" "HOME=$stage/home" "TMPDIR=$stage/tmp" LC_ALL=C)
      ulimit -f 2048
      offline timeout --kill-after=5 120 env CI=true "POB2_MIGRATION_TRIAL=$trial" \
        "LUA_PATH=$stage/engine/src/?.lua;$stage/engine/src/?/init.lua;$stage/engine/runtime/lua/?.lua;$stage/engine/runtime/lua/?/init.lua" \
        "LUA_CPATH=$stage/native/?.so" "LUA_INIT=@$root/scripts/lua/headless-compat.lua" \
        "$stage/native/luajit" "$root/research/poe2/$script" \
        <"$input" >"$base/$trial.out" 2>"$base/$trial.err"
    ) || rc=$?
    if (( rc != 0 )); then
      # The fixed synthetic probe emits only synthetic build/phase diagnostics.
      tail -c 4096 "$base/$trial.err" >&2
      if (( rc == 1 )) && git --git-dir="$base/pob/.git" --work-tree="$stage/engine" diff --quiet "$migration_pin" -- \
        && cmp -- "$cli" "$stage/native/luajit" \
        && cmp -- "$work/modules/lua-utf8.so" "$stage/native/lua-utf8.so"; then
        cleanup_allowed=1
      fi
      return "$rc"
    fi
    git --git-dir="$base/pob/.git" --work-tree="$stage/engine" diff --quiet "$migration_pin" --
    "$node" "$root/research/poe2/migration-1_0-evidence.mjs" source "$stage/engine" "$migration_pin"
    cmp -- "$cli" "$stage/native/luajit"
    cmp -- "$work/modules/lua-utf8.so" "$stage/native/lua-utf8.so"
    if [[ $trial == capture || $trial == reimport ]]; then
      for name in witch duelist shadow; do
        [[ -f $stage/engine/src/migration-$name.xml && ! -L $stage/engine/src/migration-$name.xml ]]
        if [[ $trial == capture ]]; then
          cp -- "$stage/engine/src/migration-$name.xml" "$base/"
        else
          cmp -- "$base/migration-$name.xml" "$stage/engine/src/migration-$name.xml"
        fi
      done
      if [[ $trial == reimport ]]; then
        "$node" "$root/research/poe2/migration-1_0-evidence.mjs" compare "$base"
      fi
    fi
    cleanup_allowed=1
    # Never retain two complete candidate engine trees at once.
    rm -rf -- "$stage"
  done
  "$node" "$root/research/poe2/migration-1_0-gem-qualification.mjs" "$base" finish
  rm -rf -- "$base"
}
