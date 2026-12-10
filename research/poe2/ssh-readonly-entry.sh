#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-only
# Candidate forced command, installed outside releases only after approval.
# The key must independently disallow PTY/forwarding/agent/user-rc. No general
# shell, revision/path argument, installation or CI command is accepted here.
set -euo pipefail
umask 077
case ${SSH_ORIGINAL_COMMAND:-} in
  probe-v1|inspect-v1|probe-build-lab-v1|build-lab-v1) pob_readonly_command=$SSH_ORIGINAL_COMMAND ;;
  *) exit 64 ;;
esac
[[ $(/usr/bin/id -un) == pobreadonly && $(/usr/bin/id -u) != 0 ]] || exit 77
exec /usr/bin/env -i PATH=/usr/bin:/bin LC_ALL=C \
 /usr/bin/timeout --signal=KILL --kill-after=5 180 \
 /usr/bin/node /opt/pob-lab-poe2/controller/research/poe2/ssh-readonly-entry.mjs "$pob_readonly_command"
