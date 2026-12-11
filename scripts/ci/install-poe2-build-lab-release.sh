#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-only
# Root operator installation of one qualified PoE2 release.
set -euo pipefail
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
umask 022
archive=0
if [[ $# == 5 && $1 == --archive ]]; then archive=1; shift; fi
[[ $# == 4 && $EUID == 0 && ${SUDO_USER:-} == pobadmin ]] || exit 64
stage=$1
runtime_digest=$2
public_key=$3
ssh_client=$4
revision=b15c5f4a308d25ef04d4189ac593d054d3ee3464
code_digest=0176d8e7f34315276abc4744c390e79c42b99e89698861e460b4981c89dc729c
account=pobbuildlab
install_root=/opt/pob-lab-poe2
state_root=/var/lib/pob-lab-poe2/build-lab
guest_home=$state_root/home
configuration=/etc/pob-lab-poe2/build-lab-runtime.json
controller=$install_root/build-lab-controller
entry_file=ssh-build-lab-entry.sh
stage_name=pob-build-lab-release
temporary_name=.build-lab-enrollment
key_name=pob2-build-lab-host
probe_command=probe-build-lab-v1
probe_marker=POB2_BUILD_LAB_CONFIG_V1
receipt=POE2_BUILD_LAB_GUEST_INSTALLED
category=POE2_BUILD_LAB
if (( archive )); then
  revision=19669ca0d3c6ed1f17c162f0f4e48934e96c51ae
  code_digest=d72d8dc00ca722a55a62544481ac710e6030d6202fd39e1d11a0bde74f98d189
  account=pobreadonly
  state_root=/var/lib/pob-lab-poe2
  guest_home=$state_root/readonly-home
  configuration=/etc/pob-lab-poe2/runtime.json
  controller=$install_root/controller
  entry_file=ssh-readonly-entry.sh
  stage_name=pob-archive-release
  temporary_name=.archive-enrollment
  key_name=pob2-readonly-host
  probe_command=probe-v1
  probe_marker=POB2_READONLY_CONFIG_V1
  receipt=POE2_ARCHIVE_GUEST_INSTALLED
  category=POE2_ARCHIVE
fi
entry=$controller/research/poe2/$entry_file
forced_command=$entry
probe_argv=("$entry")
if (( archive )); then
  # This pinned entry is a 0644 source file. Use the fixed interpreter
  # without changing the reviewed project tree or its executable inventory.
  forced_command="/bin/bash $entry"
  probe_argv=(/bin/bash "$entry")
fi
release=$install_root/releases/$revision
artifact=$install_root/artifacts/$runtime_digest
[[ $runtime_digest =~ ^[a-f0-9]{64}$ && $public_key =~ ^ssh-ed25519\ [a-zA-Z0-9+/]{68}$ &&
   $ssh_client =~ ^172\.(1[6-9]|2[0-9]|3[01])\.[0-9]{1,3}\.[0-9]{1,3}$ ]] || exit 65
/usr/bin/node -e 'const [major,minor]=process.versions.node.split(".").map(Number);if(major<22||(major===22&&minor<13))process.exit(65)'

fail() { printf '%s_ENROLLMENT_%s\n' "$category" "$1" >&2; exit 1; }
admin_home=$(getent passwd pobadmin | cut -d: -f6)
[[ $(realpath -e -- "$stage") == "$stage" &&
   $(dirname -- "$(dirname -- "$stage")") == "$admin_home" &&
   $(basename -- "$(dirname -- "$stage")") =~ ^$stage_name\.[a-zA-Z0-9]{8}$ &&
   $(basename -- "$stage") == candidate ]] || fail STAGING_PATH
admin_uid=$(id -u pobadmin)
for dir in "$(dirname -- "$stage")" "$stage" "$stage/artifact" "$stage/project"; do
  [[ -d $dir && ! -L $dir && $(stat -c %u -- "$dir") == "$admin_uid" &&
    $((8#$(stat -c %a -- "$dir") & 022)) == 0 ]] || fail STAGING_PERMISSIONS
done
[[ $(stat -c %a -- "$(dirname -- "$stage")") == 700 ]] || fail STAGING_PERMISSIONS
[[ -z $(find "$stage/project" "$stage/artifact" -xdev ! \( -type f -o -type d \) -print -quit) ]] || fail STAGING_STRUCTURE
project_bytes=$(du -sbx -- "$stage/project" | cut -f1)
artifact_bytes=$(du -sbx -- "$stage/artifact" | cut -f1)
[[ $project_bytes =~ ^[0-9]+$ && $artifact_bytes =~ ^[0-9]+$ &&
   $project_bytes -le $((65 * 1024**2)) && $artifact_bytes -le $((775 * 1024**2)) ]] || fail STAGING_SIZE
available=$(df -B1 --output=avail /opt | tail -n 1)
(( available >= project_bytes * 2 + artifact_bytes + 128 * 1024**2 )) || fail STAGING_DISK

root_directory() {
  local path=$1
  if [[ ! -e $path && ! -L $path ]]; then mkdir -m 755 -- "$path"; fi
  [[ -d $path && ! -L $path && $(realpath -e -- "$path") == "$path" &&
    $(stat -c %u -- "$path") == 0 && $((8#$(stat -c %a -- "$path") & 022)) == 0 ]] ||
    fail PROTECTED_PATH
}
for dir in /opt "$install_root" "$install_root/releases" "$install_root/artifacts" \
  /var /var/lib /var/lib/pob-lab-poe2 "$state_root" "$guest_home" "$guest_home/.ssh" /etc /etc/pob-lab-poe2; do
  root_directory "$dir"
done

# A failed attempt leaves only a locked, unprivileged account until the
# exact authorized_keys line and manifest are admitted at the end.
if ! getent passwd "$account" >/dev/null; then
  /usr/sbin/useradd --system --user-group --no-create-home --home-dir "$guest_home" --shell /bin/bash "$account"
fi
IFS=: read -r name _ uid _ _ home shell < <(getent passwd "$account")
[[ $name == "$account" && $uid != 0 && $home == "$guest_home" &&
   $shell == /bin/bash && $(id -nG "$account") == "$account" ]] || fail ACCOUNT
locked=$(getent shadow "$account" | cut -d: -f2)
[[ $locked == '!'* || $locked == '*'* ]] || fail ACCOUNT_PASSWORD
ssh_policy=$(/usr/sbin/sshd -T -C "user=$account,host=$ssh_client,addr=$ssh_client") || fail SSH_POLICY
for rule in 'authorizedkeyscommand none' 'trustedusercakeys none' 'pubkeyauthentication yes'   'forcecommand none' 'chrootdirectory none'; do
  grep -Fxq "$rule" <<< "$ssh_policy" || fail SSH_POLICY
done
if (( archive )); then
  for rule in 'hostbasedauthentication no' 'gssapiauthentication no'; do
    grep -Fxq "$rule" <<< "$ssh_policy" || fail SSH_POLICY
  done
fi
grep -Eq '^authorizedkeysfile \.ssh/authorized_keys( \.ssh/authorized_keys2)?$' <<< "$ssh_policy" || fail SSH_POLICY
[[ ! -e $guest_home/.ssh/authorized_keys2 && ! -L $guest_home/.ssh/authorized_keys2 ]] || fail SSH_POLICY
for dir in "$state_root/scratch" "$state_root/state"; do
  if [[ ! -e $dir && ! -L $dir ]]; then install -d -m 0700 -o "$account" -g "$account" -- "$dir"; fi
  [[ -d $dir && ! -L $dir && $(stat -c '%u:%a' -- "$dir") == "$uid:700" ]] || fail PRIVATE_STATE
done
[[ ! -e $state_root/state/active && ! -L $state_root/state/active ]] || fail ACTIVE_SCOPE

scratch=$(mktemp -d "$install_root/$temporary_name.XXXXXXXX")
cleanup() {
  if [[ $scratch == "$install_root/$temporary_name".* &&
        -d $scratch && ! -L $scratch && $(realpath -e -- "$scratch") == "$scratch" &&
        $(stat -c %u -- "$scratch") == 0 ]]; then
    rm -rf --one-file-system -- "$scratch"
  fi
}
trap cleanup EXIT
chmod 755 -- "$scratch"
# Explicit --no-preserve=mode resets regular files to non-executable
# permissions in GNU cp. Default copy modes retain the qualified execute bits
# while omitting special bits; the staged copies still receive root ownership.
cp -R --no-preserve=ownership,timestamps -- "$stage/project" "$scratch/project"
cp -R --no-preserve=ownership,timestamps -- "$stage/artifact" "$scratch/artifact"
chmod -R go-w,a-s -- "$scratch/project" "$scratch/artifact"
# Code from the independently pinned project is executed only as the
# calculation account. Do not execute anything staged with root privileges.
inspect() {
  local source=$1 runtime=$2
  /usr/sbin/runuser -u "$account" -- /usr/bin/env -i PATH=/usr/bin:/bin LC_ALL=C \
    /usr/bin/timeout --kill-after=5 120 /usr/bin/node --input-type=module - "$source" "$runtime" "$code_digest" "$runtime_digest" <<'JS'
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const [project, runtime, code, engine] = process.argv.slice(2);
const { inspectPreparedArtifact } = await import(pathToFileURL(join(project, 'research/poe2/readonly-snapshot-supervisor.mjs')));
if ((await inspectPreparedArtifact(project, { profile: 'project' })).digest !== code ||
    (await inspectPreparedArtifact(runtime)).digest !== engine) process.exitCode=1;
JS
}
# Compare a pinned project without running its JS first.
verify_project() {
python3 -I -B - "$1" "$code_digest" <<'PY'
import hashlib, json, os, stat, sys
from pathlib import Path
root, expected = Path(sys.argv[1]), sys.argv[2]
rows, total = [], 0
def walk(directory):
    global total
    for path in sorted(directory.iterdir(), key=lambda p: p.name):
        info = path.lstat()
        name = path.relative_to(root).as_posix()
        if len(rows) >= 4096 or len(name.encode()) > 512 or info.st_uid or info.st_mode & 0o022:
            raise SystemExit(65)
        if stat.S_ISDIR(info.st_mode):
            rows.append(dict(path=name, kind="dir"))
            walk(path)
        elif stat.S_ISREG(info.st_mode) and info.st_nlink == 1 and total + info.st_size <= 64 * 1024**2:
            data = path.read_bytes()
            total += len(data)
            if len(data) != info.st_size:
                raise SystemExit(65)
            rows.append(dict(path=name, kind="file", size=len(data), sha256=hashlib.sha256(data).hexdigest(),
                             executable=info.st_mode & 0o111))
        else:
            raise SystemExit(65)
walk(root)
if hashlib.sha256(json.dumps(rows, separators=(",",":"), ensure_ascii=False).encode()).hexdigest() != expected:
    raise SystemExit(65)
PY
}
verify_project "$scratch/project" || fail PROJECT_DIGEST
inspect "$scratch/project" "$scratch/artifact" || fail RELEASE_DIGEST
if [[ ! -e $release && ! -L $release ]]; then mv -T -- "$scratch/project" "$release"; fi
if [[ ! -e $artifact && ! -L $artifact ]]; then mv -T -- "$scratch/artifact" "$artifact"; fi
root_directory "$release"
root_directory "$artifact"
verify_project "$release" || fail INSTALLED_PROJECT_DIGEST
# Unprivileged snapshots are isolated with a private HOME and state.
inspect "$release" "$artifact" || fail INSTALLED_DIGEST
if [[ ! -e $controller && ! -L $controller ]]; then
  cp -R --no-preserve=ownership,timestamps -- "$release" "$scratch/controller"
  mv -T -- "$scratch/controller" "$controller"
fi
root_directory "$controller"
verify_project "$controller" || fail CONTROLLER_PROJECT_DIGEST
inspect "$controller" "$artifact" || fail CONTROLLER_DIGEST

# Match secure defaults and never replace any other key or config.
authorize_file() {
  local file=$1 payload=$2 phase=${3:-publish}
  if [[ -e $file || -L $file ]]; then
    [[ -f $file && ! -L $file && $(stat -c '%u:%h:%a' -- "$file") == 0:1:644 ]] ||
      fail PREVIOUS_BINDING
    cmp -s -- "$payload" "$file" || fail PREVIOUS_BINDING
  elif [[ $phase == publish ]]; then
    local temporary
    temporary=$(mktemp "$(dirname -- "$file")/.$key_name-admit.XXXXXXXX")
    install -m 0644 -- "$payload" "$temporary"
    ln -T -- "$temporary" "$file" || fail BINDING_COLLISION
    unlink -- "$temporary"
  fi
}
printf '{"version":1,"projectRevision":"%s","codeDigest":"%s","runtimeDigest":"%s"}\n' \
  "$revision" "$code_digest" "$runtime_digest" > "$scratch/manifest"
printf 'restrict,command="%s" %s %s\n' "$forced_command" "$public_key" "$key_name" > "$scratch/authorized_keys"
printf '%s\n' "$public_key" > "$scratch/key.pub"
ssh-keygen -lf "$scratch/key.pub" >/dev/null || fail PUBLIC_KEY
authorize_file "$configuration" "$scratch/manifest" check
authorize_file "$guest_home/.ssh/authorized_keys" "$scratch/authorized_keys" check
if (( archive )); then
  existing_key=$state_root/build-lab/home/.ssh/authorized_keys
  if [[ -e $existing_key || -L $existing_key ]]; then
    [[ -f $existing_key && ! -L $existing_key && $(stat -c '%u:%h:%a' -- "$existing_key") == 0:1:644 ]] ||
      fail PEER_BINDING
    if grep -Fq -- " $public_key " "$existing_key"; then fail DUPLICATE_KEY; fi
  fi
fi
authorize_file "$configuration" "$scratch/manifest"
probe=$(/usr/sbin/runuser -u "$account" -- /usr/bin/env -i "SSH_ORIGINAL_COMMAND=$probe_command" "${probe_argv[@]}")
[[ $probe == "$probe_marker $revision $code_digest $runtime_digest" ]] || fail LOCAL_PROBE
authorize_file "$guest_home/.ssh/authorized_keys" "$scratch/authorized_keys"
printf '{"result":"%s","projectRevision":"%s","codeDigest":"%s","runtimeDigest":"%s"}\n' \
  "$receipt" "$revision" "$code_digest" "$runtime_digest"
