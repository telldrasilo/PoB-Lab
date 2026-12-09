#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-only
# Installed outside the checkout, as a restricted SSH forced command for pobrunner.
set -euo pipefail
umask 077
export PATH=/usr/local/bin:/usr/bin:/bin
[[ $(id -un) == pobrunner && $(id -u) != 0 ]] || exit 77
# Optional owner-enrolled read-only observation. Fixed helper is installed
# outside candidate checkouts; it never locks the runner or changes CI state.
if [[ ${SSH_ORIGINAL_COMMAND:-} == diagnostics-v1 ]]; then
  exec env -i PATH=/usr/bin:/bin LC_ALL=C /usr/bin/timeout --signal=TERM --kill-after=2s 10s \
    /usr/bin/python3 -I -B /usr/local/libexec/pob-ci-diagnostics.py
fi
# Readiness is not a test result. No build, checkout or privileged operation.
if [[ ${SSH_ORIGINAL_COMMAND:-} == probe || ${SSH_ORIGINAL_COMMAND:-} == probe-endgame ]]; then
  for tool in node git timeout flock tar; do
    command -v "$tool" >/dev/null || { echo 'POB_CI_PROBE_MISSING_COMPONENT'; exit 78; }
  done
  node -e 'const [m,n]=process.versions.node.split(".").map(Number);if(m<22||(m===22&&n<13))process.exit(1)' || { echo 'POB_CI_PROBE_NODE_VERSION'; exit 78; }
  if [[ $SSH_ORIGINAL_COMMAND == probe-endgame ]]; then
    printf 'POB_CI_PROBE_ENDGAME_OK pobrunner\n'
  else
    printf 'POB_CI_PROBE_OK pobrunner\n'
  fi
  exit 0
fi
[[ ${SSH_ORIGINAL_COMMAND:-} =~ ^run\ (linux-offline|linux-poe2-engine|linux-poe2-public-campaign|linux-poe2-public-endgame)\ ([a-f0-9]{40})$ ]] || exit 64
recipe=${BASH_REMATCH[1]}
revision=${BASH_REMATCH[2]}
state="$HOME/.pob-ci"
mkdir -p "$state"
receipt() { printf 'POB_CI_RESULT\t%s\t%s\t%s' "$revision" "$1" "$2"; if [[ $# == 3 ]]; then printf '\t%s' "$3"; fi; printf '\n'; }
exec 9>"$state/run.lock"
if ! flock -n 9; then receipt busy 75; exit 0; fi
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
mkdir "$work/home" "$work/tmp"
log="$state/last.log"
: > "$log"
# Revision/recipe observation only, not a unique attempt or acceptance proof.
printf 'POB_CI_ATTEMPT_V1\t%s\t%s\n' "$recipe" "$revision" >> "$log"
clean=(env -i "PATH=$PATH" "HOME=$work/home" "TMPDIR=$work/tmp" LC_ALL=C GIT_CONFIG_NOSYSTEM=1 GIT_TERMINAL_PROMPT=0)
diagnose() {
  local marker input="${1:-$log}"
  # Exact assertion token at the end of a Lua error line. Never return paths,
  # stack traces or arbitrary text; unknown diagnostics remain UNKNOWN.
  marker=$(grep -Eom1 ': (EXPECTED_IMPORT_REJECTION|INDEPENDENT_SYNTHETIC_IMPORT_MISMATCH|R2_BASELINE_RESTORE_FAILED|R2_BUILD_NOT_READY|R2_CLASS_MISSING|R2_EXPECTED_LOW_INT|R2_EXPECTED_REJECTION|R2_GEM_IDENTITY|R2_GEM_NO_EFFECT|R2_GEM_READBACK|R2_GEM_REQUIREMENT|R2_GEM_REQUIREMENT_UNKNOWN|R2_INVALID_GEM_INDEX|R2_INVALID_GEM_LEVEL|R2_INVALID_LEVEL|R2_ITEM_BASE_DELTA|R2_ITEM_CALC_SLOT|R2_ITEM_FIXTURE|R2_ITEM_IDENTITY|R2_ITEM_LIFE_DELTA|R2_ITEM_MOD_PARSE|R2_ITEM_POOL_CONTEXT|R2_ITEM_READBACK|R2_ITEM_REQUIREMENT|R2_ITEM_REQUIREMENT_UNKNOWN|R2_ITEM_SLOT|R2_ITEM_SLOT_OCCUPIED|R2_LEVEL_NO_EFFECT|R2_LEVEL_READBACK|R2_MUTATION_RELOAD_MISMATCH|R2_POSITIVE_FIXTURE_REQUIREMENT|R2_REJECTED_MUTATION_CHANGED_BUILD|R2_SCRIPT_PATH|R2_UNEXPECTED_FIXTURE|R2_UNSUPPORTED_GEM|REJECTED_IMPORT_LEFT_BUILD_ACTIVE|REJECTION_RECOVERY_FAILED)$' "$input" | head -n1 || true)
  if [[ -n $marker ]]; then printf '%s' "${marker#: }"; return; fi
  marker=$(grep -Eom1 'CI_LOG_LIMIT|NON_DISPOSABLE_SOURCE|UNEXPECTED_ARGUMENT|EXPECTED_HEADLESS_CI_MODE|UNEXPECTED_INTERACTIVE_READ|WRONG_ENGINE|STARTUP_FAILED|UNREVIEWED_VERSION|BUILD_API_UNAVAILABLE|UNEXPECTED_USER_PATH|BUILD_NOT_READY|WRONG_SKILL|INVALID_CLASS|UNKNOWN_TREE|INVALID_STATS|INVALID_SYNTHETIC_XML|IN_MEMORY_IMPORT_MISMATCH|SMOKE_OUTPUT_LIMIT|SMOKE_MARKER_COUNT|SMOKE_RECORD_INVALID|SMOKE_REPEAT_MISMATCH' "$input" | head -n1 || true)
  if [[ -n $marker ]]; then printf '%s' "$marker"
  elif grep -q 'offline namespace unavailable' "$input"; then printf 'OFFLINE_NAMESPACE_UNAVAILABLE'
  elif grep -Eq "module .* not found" "$input"; then printf 'LUA_MODULE_MISSING'
  elif grep -Eq 'No such file or directory|command not found' "$input"; then printf 'COMPONENT_MISSING'
  elif grep -Eq 'Could not resolve host|Connection timed out|Failed to connect' "$input"; then printf 'NETWORK_UNAVAILABLE'
  elif [[ $# == 1 ]]; then
    # Only the engine failure path supplies its own captured engine log.
    # Phase fallback is a location, not a claim about the underlying cause.
    marker=$(grep -E '^POB_CI_PHASE (ENGINE_PHASE_BOOTSTRAP|ENGINE_PHASE_BASELINE|ENGINE_PHASE_IMPORT|ENGINE_PHASE_GEM|ENGINE_PHASE_EQUIPMENT|ENGINE_PHASE_PASSIVE|ENGINE_PHASE_REIMPORT|ENGINE_PHASE_EVIDENCE)$' "$input" | tail -n1 || true)
    if [[ -n $marker ]]; then printf '%s' "${marker#POB_CI_PHASE }"; else printf 'UNKNOWN'; fi
  else printf 'UNKNOWN'; fi
}
# Bound captured output, not Git packs or compiler artifacts.
run() {
  local out="$work/step.log" rc=0 limit=16777216
  nice -n 10 timeout --kill-after=10 "$1" "${clean[@]}" "${@:2}" 2>&1 | head -c "$((limit+1))" > "$out" || rc=$?
  if (( $(wc -c < "$out") > limit )); then
    head -c "$limit" "$out"
    printf '\nCI_LOG_LIMIT\n' >&2
    return 125
  fi
  cat "$out"
  return "$rc"
}
stage=fetch
if run 120 git init -q "$work/repo" >>"$log" 2>&1; then :; else rc=$?; receipt "$stage" "$rc" "$(diagnose)"; exit 0; fi
if run 180 git -C "$work/repo" -c credential.helper= -c core.hooksPath=/dev/null fetch -q --depth=1 https://github.com/telldrasilo/PoB-Lab.git refs/heads/research/poe2-engine >>"$log" 2>&1; then :; else rc=$?; receipt "$stage" "$rc" "$(diagnose)"; exit 0; fi
if [[ $(git -C "$work/repo" rev-parse FETCH_HEAD) != "$revision" ]]; then receipt revision 1; exit 0; fi
if run 120 git -C "$work/repo" -c core.hooksPath=/dev/null checkout -q --detach "$revision" >>"$log" 2>&1; then :; else rc=$?; receipt "$stage" "$rc" "$(diagnose)"; exit 0; fi
cd "$work/repo"
if run 300 node scripts/check-source.mjs >>"$log" 2>&1; then :; else rc=$?; receipt unit "$rc" "$(diagnose)"; exit 0; fi
if run 300 node --test tests/*.test.mjs research/poe2/*.test.mjs >>"$log" 2>&1; then :; else rc=$?; receipt unit "$rc" "$(diagnose)"; exit 0; fi
if [[ $recipe == linux-offline ]]; then receipt unit-complete 0; exit 0; fi
if [[ $recipe == linux-poe2-public-campaign ]]; then
  # Explicit fixed recipe; no user-supplied command, path, input or fixture ID.
  rc=0
  run 1200 bash research/poe2/run-public-campaign-linux.sh >"$work/engine.log" 2>&1 || rc=$?
  cat "$work/engine.log" >>"$log"
  if [[ $rc != 0 && $rc != 1 ]]; then receipt engine "$rc" "$(diagnose "$work/engine.log")"; exit 0; fi
  # Only a single final typed envelope may cross SSH. Host checks the exact
  # revision, pins, both known fixtures, numeric fields and exit semantics.
  marker_count=$(grep -c '^{"result":"POB2_PUBLIC_CAMPAIGN_RECEIPT_V1",' "$work/engine.log" || true)
  if [[ $marker_count != 1 ]]; then receipt evidence 1; exit 0; fi
  if [[ $rc == 0 ]] && ! grep -qx 'POB2_PUBLIC_CAMPAIGN_QUALIFICATION_PASS_PARTIAL' "$work/engine.log"; then receipt evidence 1; exit 0; fi
  grep '^{"result":"POB2_PUBLIC_CAMPAIGN_RECEIPT_V1",' "$work/engine.log"
  receipt public-complete "$rc"
  exit 0
fi
if [[ $recipe == linux-poe2-public-endgame ]]; then
  # One exact already published fixture; fixed path and no request arguments.
  rc=0
  run 1200 bash research/poe2/run-public-endgame-linux.sh >"$work/engine.log" 2>&1 || rc=$?
  cat "$work/engine.log" >>"$log"
  if [[ $rc != 0 && $rc != 1 ]]; then receipt engine "$rc" "$(diagnose "$work/engine.log")"; exit 0; fi
  marker_count=$(grep -c '^{"result":"POB2_PUBLIC_ENDGAME_RECEIPT_V1",' "$work/engine.log" || true)
  if [[ $marker_count != 1 ]]; then receipt evidence 1; exit 0; fi
  pass_count=$(grep -c '^POB2_PUBLIC_ENDGAME_QUALIFICATION_PASS_PARTIAL$' "$work/engine.log" || true)
  if [[ ( $rc == 0 && $pass_count != 1 ) || ( $rc != 0 && $pass_count != 0 ) ]]; then receipt evidence 1; exit 0; fi
  # Strict bounded envelope validation before forwarding; the installed
  # Windows host independently checks the same contract with its own code.
  if ! grep '^{"result":"POB2_PUBLIC_ENDGAME_RECEIPT_V1",' "$work/engine.log" > "$work/endgame-envelope.json" ||
     (( $(wc -c < "$work/endgame-envelope.json") > 8192 )); then receipt evidence 1; exit 0; fi
  if ! run 30 node --input-type=module -e '
    import {readFileSync} from "node:fs";
    import {parsePublicEndgameCiReceipt} from "./src/public-endgame-ci-receipt.mjs";
    const [path,revision,rc]=process.argv.slice(1);
    parsePublicEndgameCiReceipt(revision,readFileSync(path,"utf8").trim()+"\nPOB_CI_RESULT\t"+revision+"\tendgame-complete\t"+rc);
  ' "$work/endgame-envelope.json" "$revision" "$rc" >>"$log" 2>&1; then receipt evidence 1; exit 0; fi
  cat "$work/endgame-envelope.json"
  receipt endgame-complete "$rc"
  exit 0
fi
if run 1200 bash research/poe2/run-r1-linux.sh >"$work/engine.log" 2>&1; then :; else rc=$?; cat "$work/engine.log" >>"$log"; receipt engine "$rc" "$(diagnose "$work/engine.log")"; exit 0; fi
cat "$work/engine.log" >>"$log"
# Only the structured, synthetic success receipt crosses SSH. Host validates every field.
grep '^\{"result":"R1_LINUX_SYNTHETIC_REPEAT_PASS"' "$work/engine.log" || { receipt evidence 1; exit 0; }
receipt complete 0
