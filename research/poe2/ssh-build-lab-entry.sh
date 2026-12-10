#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-only
# Root-managed forced entry for the dedicated PoE2 Build Lab SSH identity.
set -euo pipefail
umask 077
case ${SSH_ORIGINAL_COMMAND:-} in
  probe-build-lab-v1|build-lab-v1) pob_build_lab_command=$SSH_ORIGINAL_COMMAND ;;
  *) exit 64 ;;
esac
[[ $(/usr/bin/id -un) == pobbuildlab && $(/usr/bin/id -u) != 0 ]] || exit 77
exec /usr/bin/env -i PATH=/usr/bin:/bin LC_ALL=C \
 /usr/bin/timeout --signal=KILL --kill-after=5 180 \
 /usr/bin/node /opt/pob-lab-poe2/build-lab-controller/research/poe2/ssh-readonly-entry.mjs "$pob_build_lab_command"
