#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-only
# Installed outside the checkout, as a restricted SSH forced command for pobrunner.
set -euo pipefail
umask 077
export PATH=/usr/local/bin:/usr/bin:/bin
[[ $(id -un) == pobrunner && $(id -u) != 0 ]] || exit 77
[[ ${SSH_ORIGINAL_COMMAND:-} =~ ^run\ ([a-f0-9]{40})$ ]] || exit 64
revision=${BASH_REMATCH[1]}
state="$HOME/.pob-ci"
mkdir -p "$state"
receipt() { printf 'POB_CI_RESULT\t%s\t%s\t%s\n' "$revision" "$1" "$2"; }
exec 9>"$state/run.lock"
if ! flock -n 9; then receipt busy 75; exit 0; fi
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
mkdir "$work/home" "$work/tmp"
log="$state/last.log"
: > "$log"
clean=(env -i "PATH=$PATH" "HOME=$work/home" "TMPDIR=$work/tmp" LC_ALL=C GIT_CONFIG_NOSYSTEM=1 GIT_TERMINAL_PROMPT=0)
run() { (ulimit -f 16384; nice -n 10 timeout --kill-after=10 "$1" "${clean[@]}" "${@:2}"); }
stage=fetch
if ! run 120 git init -q "$work/repo" >>"$log" 2>&1; then receipt "$stage" 1; exit 0; fi
if ! run 180 git -C "$work/repo" -c credential.helper= -c core.hooksPath=/dev/null fetch -q --depth=1 https://github.com/telldrasilo/PoB-Lab.git refs/heads/research/poe2-engine >>"$log" 2>&1; then receipt "$stage" 1; exit 0; fi
if [[ $(git -C "$work/repo" rev-parse FETCH_HEAD) != "$revision" ]]; then receipt revision 1; exit 0; fi
if ! run 120 git -C "$work/repo" -c core.hooksPath=/dev/null checkout -q --detach "$revision" >>"$log" 2>&1; then receipt "$stage" 1; exit 0; fi
cd "$work/repo"
if run 120 node --test research/poe2/*.test.mjs tests/local-ci.test.mjs >>"$log" 2>&1; then :; else rc=$?; receipt unit "$rc"; exit 0; fi
if run 1200 bash research/poe2/run-r1-linux.sh >"$work/engine.log" 2>&1; then :; else rc=$?; cat "$work/engine.log" >>"$log"; receipt engine "$rc"; exit 0; fi
cat "$work/engine.log" >>"$log"
# Only the structured, synthetic success receipt crosses SSH. Host validates every field.
grep '^\{"result":"R1_LINUX_SYNTHETIC_REPEAT_PASS"' "$work/engine.log" || { receipt evidence 1; exit 0; }
receipt complete 0
