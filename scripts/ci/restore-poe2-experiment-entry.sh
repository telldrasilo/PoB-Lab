#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-only
# Restore the old forced entry from its independently protected record.
# Stop admission of experiment calls before invoking the rollback.
set -euo pipefail
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
umask 022
[[ $# == 0 && $EUID == 0 && ${SUDO_USER:-} == pobadmin ]] || exit 64
etc=/etc/pob-lab-poe2
root=/opt/pob-lab-poe2
owner=pobbuildlab
entry=$root/build-lab-controller/research/poe2/ssh-build-lab-entry.sh
backup=$etc/ssh-build-lab-entry.before-experiment
journal=$etc/experiment-entry-rollback.json
legacy=$etc/build-lab-runtime.json
active=/var/lib/pob-lab-poe2/experiment/state/active
fail(){ printf 'POE2_EXPERIMENT_RESTORE_%s\n' "$1" >&2; exit 1; }
sha(){ sha256sum -- "$1" | cut -d' ' -f1; }
for dir in /etc "$etc" /opt "$root" "$root/build-lab-controller" \
  "$root/build-lab-controller/research" "$(dirname -- "$entry")"; do
  [[ -d $dir && ! -L $dir && $(realpath -e -- "$dir") == "$dir" &&
     $(stat -c %u -- "$dir") == 0 && $((8#$(stat -c %a -- "$dir") & 022)) == 0 ]] || fail PROTECTED_PATH
done
for file in "$etc/.experiment-install.lock" "$entry" "$backup" "$journal" "$legacy"; do
  [[ -f $file && ! -L $file && $(realpath -e -- "$file") == "$file" &&
     $(stat -c '%u:%h' -- "$file") == 0:1 && $((8#$(stat -c %a -- "$file") & 022)) == 0 ]] || fail PROTECTED_FILE
done
exec 9<"$etc/.experiment-install.lock"
flock -n 9 || fail INSTALL_BUSY
[[ ! -e $active && ! -L $active ]] || fail ACTIVE_SCOPE
mapfile -t fields < <(python3 -I -B - "$journal" <<'PY'
import json,re,sys
with open(sys.argv[1],encoding='utf8') as file:
    data=json.loads(file.read(2049))
keys=['oldEntrySha256','newEntrySha256','legacyManifestSha256']
if not isinstance(data,dict) or sorted(data)!=sorted(keys):
    raise SystemExit(65)
for key in keys:
    if not isinstance(data[key],str) or not re.fullmatch('[a-f0-9]{64}',data[key]):
        raise SystemExit(65)
for key in keys:
    print(data[key])
PY
)
[[ ${#fields[@]} == 3 && $(sha "$backup") == "${fields[0]}" && $(sha "$legacy") == "${fields[2]}" ]] || fail RECORD
current=$(sha "$entry")
if [[ $current != "${fields[0]}" ]]; then
  [[ $current == "${fields[1]}" ]] || fail ENTRY
  probe=$(/usr/sbin/runuser -u "$owner" -- /usr/bin/env -i SSH_ORIGINAL_COMMAND=probe-build-lab-v1 "$backup")
  [[ $probe == POB2_BUILD_LAB_CONFIG_V1\ * && $(sha "$entry") == "$current" ]] || fail PROBE
  replacement=$(mktemp "$(dirname -- "$entry")/.experiment-restore.XXXXXXXX")
  install -m 0755 -- "$backup" "$replacement"
  mv -T -- "$replacement" "$entry"
fi
[[ $(sha "$entry") == "${fields[0]}" && $(sha "$legacy") == "${fields[2]}" ]] || fail READBACK
printf '%s\n' 'POE2_EXPERIMENT_GUEST_ENTRY_RESTORED'
