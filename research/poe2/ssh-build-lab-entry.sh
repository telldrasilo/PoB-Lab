#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-only
# Root-managed forced entry for the dedicated PoE2 Build Lab SSH identity.
set -euo pipefail
umask 077
case ${SSH_ORIGINAL_COMMAND:-} in
  probe-build-lab-v1|build-lab-v1)
    controller=/opt/pob-lab-poe2/build-lab-controller/research/poe2/ssh-readonly-entry.mjs ;;
  probe-experiment-v1|experiment-v1)
    controller=/opt/pob-lab-poe2/experiment-controller/research/poe2/ssh-readonly-entry.mjs ;;
  probe-migration-1_0-v1|migration-1_0-v1|probe-knight-76a451c-v1|knight-76a451c-v1)
    controller=/opt/pob-lab-poe2/migration-1_0-controller/research/poe2/ssh-readonly-entry.mjs ;;
  *) exit 64 ;;
esac
[[ $(/usr/bin/id -un) == pobbuildlab && $(/usr/bin/id -u) != 0 ]] || exit 77
exec /usr/bin/env -i PATH=/usr/bin:/bin LC_ALL=C \
 /usr/bin/timeout --signal=KILL --kill-after=5 180 \
 /usr/bin/node "$controller" "$SSH_ORIGINAL_COMMAND"
