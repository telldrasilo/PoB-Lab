#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-only
# Stage a separately qualified experiment controller beside the working
# Build Lab. Run only in the owner-authenticated Ubuntu operator session.
set -euo pipefail
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
umask 022
[[ ( $# == 5 || ( $# == 6 && $6 == --restore-entry ) ) && $EUID == 0 && ${SUDO_USER:-} == pobadmin ]] || exit 64
archive=$1 revision=$2 archive_sha=$3 runtime_digest=$4 old_entry_sha=$5
operation=install
if [[ $# == 6 ]]; then operation=restore; fi
[[ $revision =~ ^[a-f0-9]{40}$ && $archive_sha =~ ^[a-f0-9]{64}$ &&
   $runtime_digest =~ ^[a-f0-9]{64}$ && $old_entry_sha =~ ^[a-f0-9]{64}$ ]] || exit 65
root=/opt/pob-lab-poe2
state=/var/lib/pob-lab-poe2
etc=/etc/pob-lab-poe2
account=pobbuildlab
entry=$root/build-lab-controller/research/poe2/ssh-build-lab-entry.sh
old_manifest=$etc/build-lab-runtime.json
manifest=$etc/experiment-runtime.json
release=$root/releases/$revision
controller=$root/experiment-controller
artifact=$root/artifacts/$runtime_digest
fail(){ printf 'POE2_EXPERIMENT_INSTALL_%s\n' "$1" >&2; exit 1; }
sha(){ sha256sum -- "$1" | cut -d' ' -f1; }
matching_file(){
  [[ -f $1 && ! -L $1 && $(realpath -e -- "$1") == "$1" &&
     $(stat -c '%u:%h' -- "$1") == 0:1 && $((8#$(stat -c %a -- "$1") & 022)) == 0 ]]
}
root_dir(){
  [[ -d $1 && ! -L $1 && $(realpath -e -- "$1") == "$1" &&
     $(stat -c %u -- "$1") == 0 && $((8#$(stat -c %a -- "$1") & 022)) == 0 ]]
}
for p in /opt "$root" "$root/releases" "$root/artifacts" "$artifact" \
    /etc "$etc" /var /var/lib "$state" "$state/build-lab" \
    "$root/build-lab-controller" "$root/build-lab-controller/research" "$root/build-lab-controller/research/poe2"; do
  root_dir "$p" || fail PROTECTED_PATH
done
matching_file "$entry" && matching_file "$old_manifest" || fail PREVIOUS_BINDING
legacy_digest=$(sha "$old_manifest")
locked=$(getent shadow "$account" | cut -d: -f2)
[[ $(id -u "$account") != 0 && $(id -nG "$account") == "$account" &&
   ( $locked == '!'* || $locked == '*'* ) ]] || fail ACCOUNT
admin_home=$(getent passwd pobadmin | cut -d: -f6)
archive_dir=$(dirname -- "$archive")
[[ -f $archive && ! -L $archive && $(realpath -e -- "$archive") == "$archive" &&
   $(dirname -- "$archive_dir") == "$admin_home" &&
   $(basename -- "$archive_dir") =~ ^pob-experiment-release\.[a-zA-Z0-9]{8}$ &&
   $(basename -- "$archive") == project.tar &&
   $(stat -c '%u:%a' -- "$archive_dir") == "$(id -u pobadmin):700" &&
   $(stat -c '%u:%h' -- "$archive") == "$(id -u pobadmin):1" &&
   $(stat -c %s -- "$archive") -le $((65 * 1024**2)) ]] || fail ARCHIVE_PATH

lock=$etc/.experiment-install.lock
if [[ -e $lock || -L $lock ]]; then matching_file "$lock" || fail LOCK_UNVERIFIED; fi
exec 9>>"$lock"
flock -n 9 || fail INSTALL_BUSY
scratch=$(mktemp -d "$root/.experiment-install.XXXXXXXX")
chmod 755 -- "$scratch"
cleanup() {
  if [[ $scratch == "$root"/.experiment-install.* && -d $scratch && ! -L $scratch &&
        $(realpath -e -- "$scratch") == "$scratch" && $(stat -c %u -- "$scratch") == 0 ]]; then
    rm -rf --one-file-system -- "$scratch"
  fi
}
trap cleanup EXIT
# Copy only the ordinary archive to trusted storage, then match the
# externally qualified checksum before parsing or running any code.
install -m 0600 -- "$archive" "$scratch/project.tar"
[[ $(sha "$scratch/project.tar") == "$archive_sha" ]] || fail ARCHIVE_DIGEST
python3 -I -B - "$scratch/project.tar" <<'PY'
from pathlib import PurePosixPath
import sys, tarfile
with tarfile.open(sys.argv[1], 'r:') as archive:
    seen=set()
    size=0
    for entry in archive:
        segments=PurePosixPath(entry.name).parts
        if (not segments or entry.name.startswith('/') or '..' in segments or
            entry.name in seen or len(seen)>=4096 or
            len(entry.name.encode())>512 or not (entry.isfile() or entry.isdir()) or
            entry.mode & 0o7022):
            raise SystemExit(65)
        seen.add(entry.name)
        size+=entry.size
        if size>64*1024**2:
            raise SystemExit(65)
PY
mkdir -m 0755 "$scratch/project"
tar --no-same-owner --same-permissions -xf "$scratch/project.tar" -C "$scratch/project"
# Compute the project identity with a root-owned, independent verifier.
# The Node runtime check below executes staged source only as pobbuildlab.
project_digest() {
  python3 -I -B - "$1" <<'PY'
import hashlib, json, os, stat, sys
root=os.path.realpath(sys.argv[1])
if root != sys.argv[1]:
    raise SystemExit(65)
entries=[]
total=0
def walk(path):
    global total
    for name in sorted(os.listdir(path)):
        item=os.path.join(path,name)
        path_key=os.path.relpath(item,root)
        info=os.stat(item,follow_symlinks=False)
        if (len(entries)>=4096 or len(path_key.encode())>512 or info.st_uid!=0 or
                info.st_mode & 0o022):
            raise SystemExit(65)
        if stat.S_ISDIR(info.st_mode):
            entries.append(dict(path=path_key,kind='dir'))
            walk(item)
        elif stat.S_ISREG(info.st_mode) and info.st_nlink==1 and total+info.st_size<=64*1024**2:
            with open(item,'rb') as contents:
                data=contents.read(info.st_size+1)
            if len(data)!=info.st_size:
                raise SystemExit(65)
            total+=len(data)
            entries.append(dict(path=path_key,kind='file',size=len(data),
                                sha256=hashlib.sha256(data).hexdigest(),executable=info.st_mode & 0o111))
        else:
            raise SystemExit(65)
walk(root)
print(hashlib.sha256(json.dumps(entries,separators=(',',':'),ensure_ascii=False).encode()).hexdigest())
PY
}
code_digest=$(project_digest "$scratch/project")
[[ $code_digest =~ ^[a-f0-9]{64}$ ]] || fail PROJECT_INVENTORY
verified_runtime=$(/usr/sbin/runuser -u "$account" -- /usr/bin/env -i PATH=/usr/bin:/bin \
  /usr/bin/timeout --kill-after=5 30 /usr/bin/node --input-type=module - "$scratch/project" "$artifact" "$old_manifest" <<'JS'
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
const [project, runtime, oldManifest] = process.argv.slice(2);
const load = name => import(pathToFileURL(join(project,'research','poe2',name+'.mjs')));
const {inspectPreparedArtifact} = await load('readonly-snapshot-supervisor');
const {readTrustedGuestManifest} = await load('ssh-readonly-entry');
const saved = await readTrustedGuestManifest(oldManifest);
const actual = await inspectPreparedArtifact(runtime);
if(saved.runtimeDigest !== actual.digest) process.exit(65);
console.log(actual.digest);
JS
)
[[ $verified_runtime == "$runtime_digest" ]] || fail RUNTIME_INVENTORY
new_entry=$scratch/project/research/poe2/ssh-build-lab-entry.sh
matching_file "$new_entry" && [[ -x $new_entry ]] || fail ENTRY
bash -n "$new_entry"
new_entry_sha=$(sha "$new_entry")
observed_entry=$(sha "$entry")
[[ $observed_entry == "$old_entry_sha" || $observed_entry == "$new_entry_sha" ]] || fail PREVIOUS_BINDING
backup=$(dirname -- "$entry")/ssh-build-lab-entry.before-experiment
if [[ $observed_entry == "$new_entry_sha" ]]; then
  matching_file "$backup" && [[ $(sha "$backup") == "$old_entry_sha" ]] || fail BACKUP
fi
if [[ $operation == restore ]]; then
  if [[ $observed_entry == "$new_entry_sha" ]]; then
    [[ ! -e $state/experiment/state/active && ! -L $state/experiment/state/active ]] || fail ACTIVE_SCOPE
    legacy=$(/usr/sbin/runuser -u "$account" -- /usr/bin/env -i SSH_ORIGINAL_COMMAND=probe-build-lab-v1 "$backup")
    [[ $legacy == POB2_BUILD_LAB_CONFIG_V1\ * && $(sha "$entry") == "$new_entry_sha" ]] || fail PROBE
    replacement=$(mktemp "$(dirname -- "$entry")/.experiment-entry.XXXXXXXX")
    install -m 0755 -- "$backup" "$replacement"
    mv -T -- "$replacement" "$entry"
  fi
  [[ $(sha "$entry") == "$old_entry_sha" && $(sha "$old_manifest") == "$legacy_digest" ]] || fail READBACK
  printf '%s\n' 'POE2_EXPERIMENT_GUEST_ENTRY_RESTORED'
  exit 0
fi
for dest in "$release" "$controller"; do
  if [[ ! -e $dest && ! -L $dest ]]; then
    cp -a -- "$scratch/project" "$scratch/copy"
    mv -T -- "$scratch/copy" "$dest"
  fi
  root_dir "$dest" || fail PROTECTED_PATH
  [[ $(project_digest "$dest") == "$code_digest" ]] || fail PROJECT_INVENTORY
done
if [[ ! -e $state/experiment && ! -L $state/experiment ]]; then
  install -d -m 0755 -- "$state/experiment"
fi
root_dir "$state/experiment" || fail PROTECTED_PATH
for p in "$state/experiment/scratch" "$state/experiment/state"; do
  if [[ ! -e $p && ! -L $p ]]; then install -d -m 0700 -o "$account" -g "$account" -- "$p"; fi
  [[ -d $p && ! -L $p && $(stat -c '%u:%a' -- "$p") == "$(id -u "$account"):700" ]] || fail PRIVATE_STATE
done
[[ ! -e $state/experiment/state/active && ! -L $state/experiment/state/active ]] || fail ACTIVE_SCOPE
printf '{"version":1,"projectRevision":"%s","codeDigest":"%s","runtimeDigest":"%s"}\n' \
  "$revision" "$code_digest" "$runtime_digest" > "$scratch/manifest"
if [[ ! -e $manifest && ! -L $manifest ]]; then
  staged_manifest=$(mktemp "$etc/.experiment-runtime.XXXXXXXX")
  install -m 0644 -- "$scratch/manifest" "$staged_manifest"
  ln -T -- "$staged_manifest" "$manifest"
  unlink -- "$staged_manifest"
fi
matching_file "$manifest" && cmp -s -- "$scratch/manifest" "$manifest" || fail MANIFEST
# Verify both probes against the still staged wrapper. Replacing the old
# entry is the last operation and does not change the existing SSH key.
legacy_before=$(/usr/sbin/runuser -u "$account" -- /usr/bin/env -i SSH_ORIGINAL_COMMAND=probe-build-lab-v1 "$entry")
legacy_after=$(/usr/sbin/runuser -u "$account" -- /usr/bin/env -i SSH_ORIGINAL_COMMAND=probe-build-lab-v1 "$new_entry")
experiment=$(/usr/sbin/runuser -u "$account" -- /usr/bin/env -i SSH_ORIGINAL_COMMAND=probe-experiment-v1 "$new_entry")
[[ $legacy_before == POB2_BUILD_LAB_CONFIG_V1\ * && $legacy_before == "$legacy_after" &&
   $experiment == "POB2_EXPERIMENT_CONFIG_V1 $revision $code_digest $runtime_digest" &&
   $(sha "$entry") == "$observed_entry" && $(sha "$old_manifest") == "$legacy_digest" ]] || fail PROBE
if [[ $observed_entry != "$new_entry_sha" ]]; then
  if [[ ! -e $backup && ! -L $backup ]]; then cp -a -- "$entry" "$backup"; fi
  matching_file "$backup" && [[ $(sha "$backup") == "$old_entry_sha" ]] || fail BACKUP
  replacement=$(mktemp "$(dirname -- "$entry")/.experiment-entry.XXXXXXXX")
  install -m 0755 -- "$new_entry" "$replacement"
  mv -T -- "$replacement" "$entry"
fi
[[ $(sha "$entry") == "$new_entry_sha" ]] || fail READBACK
printf '{"result":"POE2_EXPERIMENT_GUEST_INSTALLED","projectRevision":"%s","codeDigest":"%s","runtimeDigest":"%s"}\n' \
  "$revision" "$code_digest" "$runtime_digest"
