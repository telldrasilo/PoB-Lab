# SPDX-License-Identifier: GPL-3.0-only
# Internal fixed synthetic CI schedule, not a caller-facing recipe.
# Each wave contains independent cases; producer artifacts are published
# only after both processes in a pair have exited successfully.
run_managed_wave() {
  local -a cases=("$@")
  local i first second pid1 pid2 failed
  for ((i=0; i<${#cases[@]}; i+=2)); do
    first=${cases[i]}
    second=${cases[i+1]-}
    ( run_managed_case "$first" ) >"$work/managed-$first.log" 2>&1 &
    pid1=$!
    if [[ -n $second ]]; then
      ( run_managed_case "$second" ) >"$work/managed-$second.log" 2>&1 &
      pid2=$!
    fi
    failed=0
    wait "$pid1" || failed=1
    if [[ -n $second ]]; then wait "$pid2" || failed=1; fi
    cat -- "$work/managed-$first.log"
    if [[ -n $second ]]; then cat -- "$work/managed-$second.log"; fi
    if (( failed )); then
      echo 'PoE2 managed inspection failed; no PASS' >&2
      return 1
    fi
    harvest_managed_case "$first"
    if [[ -n $second ]]; then harvest_managed_case "$second"; fi
  done
}
run_managed_batches() {
  # Original fixtures in original order. Baselines first, then mutations
  # producing candidates, then independent reimports and multiset readback.
  run_managed_wave jewel-magic jewel-rare jewel-non-socket jewel-heart jewel-heart-duplicate jewel-heart-bad-roll jewel-heart-bad-limit jewel-radius jewel-radius-bad-roll jewel-radius-bad-upgrade jewel-mixed jewel-mixed-bad-heart r2 weak strong bad-node bad-variant bad-item gem-level gem-illegal passive-allocate passive-refund passive-refuse
  run_managed_wave equipment-replace equipment-illegal new-weapon new-weapon-roll new-weapon-requirement rare-weapon rare-weapon-roll rare-weapon-ilvl sequence-apply sequence-refuse sequence-restore sequence-weapon sequence-rare
  run_managed_wave reimport-sequence-apply reimport-sequence-weapon reimport-sequence-rare reimport-divergent ascendancy ascendancy-unknown ascendancy-cross multi-set attribute-str attribute-dex attribute-int attribute-invalid
}
