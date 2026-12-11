#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-only
"""One reviewed operator installation, never an SSH/MCP command.

Default is read-only Check. --approved-install requires the separately approved
root operator transition. No queue recovery, runtime update, signal or cleanup.
"""
import fcntl
import hashlib
import json
import os
import pathlib
import pwd
import stat
import sys
import tempfile
import time

OLD_DISPATCHER = "148f999042dfab4e695d70e9257d2bc9223731b9d899af0fecfcdaa2640d2a15"
NEW_DISPATCHER = "eb8cc783b99d035985fb1ef1a0e864818311a23990c7aed1d6058ae71dda1888"
NEW_HELPER = "50e21e566325c2f37ac507150f8af1bad3ed26729826525940df9a3dae2d8ff4"
DISPATCHER = "pob-ci-ssh"
HELPER = "pob-ci-diagnostics.py"
BACKUP = "pob-ci-ssh.before-diagnostics-v1"
LIMIT = 32768


def refuse(code="STATE_REVIEW"):
    raise RuntimeError("POB_CI_DIAGNOSTICS_GUEST_" + code)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def identity(info):
    return (info.st_dev, info.st_ino, info.st_uid, info.st_gid, info.st_mode,
            info.st_nlink, info.st_size, info.st_mtime_ns, info.st_ctime_ns)


def ordinary_directory(path, uid):
    info = path.lstat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != uid or info.st_mode & 0o022:
        refuse("PATH_REVIEW")
    return info


def protected_chain(path):
    for entry in (path, *path.parents):
        ordinary_directory(entry, 0)


def read_file(path, uid, mode=None, maximum=LIMIT):
    before = path.lstat()
    if (not stat.S_ISREG(before.st_mode) or before.st_uid != uid or before.st_nlink != 1
            or before.st_mode & 0o022 or not 0 < before.st_size <= maximum
            or mode is not None and stat.S_IMODE(before.st_mode) != mode):
        refuse("PATH_REVIEW")
    fd = os.open(path, os.O_RDONLY | os.O_CLOEXEC | os.O_NOFOLLOW | os.O_NONBLOCK)
    try:
        if identity(os.fstat(fd)) != identity(before):
            refuse()
        chunks, size = [], 0
        while True:
            data = os.read(fd, min(8192, maximum + 1 - size))
            if not data:
                break
            chunks.append(data)
            size += len(data)
            if size > maximum:
                refuse()
        if size != before.st_size or identity(os.fstat(fd)) != identity(before) or identity(path.lstat()) != identity(before):
            refuse()
        return b"".join(chunks), identity(before)
    finally:
        os.close(fd)


def optional_file(path, uid, mode):
    try:
        return read_file(path, uid, mode)
    except FileNotFoundError:
        return None


def sync_directory(path):
    fd = os.open(path, os.O_RDONLY | os.O_DIRECTORY | os.O_CLOEXEC | os.O_NOFOLLOW)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def write_exclusive(path, data, mode):
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW | os.O_CLOEXEC, mode)
    try:
        os.fchmod(fd, mode)
        with os.fdopen(fd, "wb", closefd=False) as output:
            output.write(data)
            output.flush()
            os.fsync(fd)
    finally:
        os.close(fd)
    sync_directory(path.parent)


def replace_known(path, data, mode, previous, uid):
    """Internal trusted transaction; production callers hold the existing lock."""
    current = optional_file(path, uid, mode)
    if current != previous:
        refuse()
    fd, name = tempfile.mkstemp(prefix=".pob-ci-diagnostics-", dir=path.parent)
    temporary = pathlib.Path(name)
    try:
        os.fchmod(fd, mode)
        with os.fdopen(fd, "wb", closefd=False) as output:
            output.write(data)
            output.flush()
            os.fsync(fd)
        os.close(fd)
        fd = None
        if optional_file(path, uid, mode) != previous:
            refuse()
        if read_file(temporary, uid, mode)[0] != data:
            refuse()
        os.replace(temporary, path)
        sync_directory(path.parent)
        if read_file(path, uid, mode)[0] != data:
            refuse()
    finally:
        if fd is not None:
            os.close(fd)
        # Only this invocation's exclusive staging file; never a CI workspace.
        try:
            temporary.unlink()
        except FileNotFoundError:
            pass


def install_files(root, dispatcher_bytes, helper_bytes, approved=False, owner_uid=0):
    """Fixture-testable file transaction. CLI fixes root/uid and verifies lock."""
    ordinary_directory(root, owner_uid)
    if digest(dispatcher_bytes) != NEW_DISPATCHER or digest(helper_bytes) != NEW_HELPER:
        refuse("SOURCE_HASH_MISMATCH")
    # Parse the exact helper without executing it or creating bytecode files.
    compile(helper_bytes, "pob-ci-diagnostics.py", "exec", dont_inherit=True)
    current = read_file(root / DISPATCHER, owner_uid, 0o755)
    current_hash = digest(current[0])
    if current_hash not in (OLD_DISPATCHER, NEW_DISPATCHER):
        refuse("PREVIOUS_DISPATCHER_REVIEW")
    helper = optional_file(root / HELPER, owner_uid, 0o644)
    if helper is not None and digest(helper[0]) != NEW_HELPER:
        refuse("HELPER_REVIEW")
    backup = optional_file(root / BACKUP, owner_uid, 0o600)
    if backup is not None and digest(backup[0]) != OLD_DISPATCHER:
        refuse("BACKUP_REVIEW")
    if current_hash == NEW_DISPATCHER and (helper is None or backup is None):
        refuse()
    changed = False
    if approved:
        if backup is None:
            write_exclusive(root / BACKUP, current[0], 0o600)
            if read_file(root / BACKUP, owner_uid, 0o600)[0] != current[0]:
                refuse()
            changed = True
        if helper is None:
            replace_known(root / HELPER, helper_bytes, 0o644, None, owner_uid)
            changed = True
        if current_hash == OLD_DISPATCHER:
            replace_known(root / DISPATCHER, dispatcher_bytes, 0o755, current, owner_uid)
            changed = True
        if (digest(read_file(root / DISPATCHER, owner_uid, 0o755)[0]) != NEW_DISPATCHER
                or digest(read_file(root / HELPER, owner_uid, 0o644)[0]) != NEW_HELPER
                or digest(read_file(root / BACKUP, owner_uid, 0o600)[0]) != OLD_DISPATCHER):
            refuse()
    return {"schema": "POB_CI_DIAGNOSTICS_GUEST_INSTALL_V1",
            "state": "VERIFIED_INSTALLED" if approved else "CHECK_READY",
            "dispatcherSha256": NEW_DISPATCHER, "helperSha256": NEW_HELPER,
            "previousDispatcherSha256": OLD_DISPATCHER,
            "recordedUtcMs": time.time_ns() // 1000000, "changed": changed,
            "operation": "DIAGNOSTICS_ONLY", "hostRuntimeChanged": False}


def acquire_existing_lock(state, uid, exclusive=True):
    before = state.lstat()
    if not stat.S_ISDIR(before.st_mode) or before.st_uid != uid or stat.S_IMODE(before.st_mode) != 0o700:
        refuse("CI_STATE_REVIEW")
    for path in state.parents:
        info = path.lstat()
        if not stat.S_ISDIR(info.st_mode) or info.st_uid not in (0, uid) or info.st_mode & 0o022:
            refuse("CI_STATE_REVIEW")
    path = state / "run.lock"
    lock = path.lstat()
    if not stat.S_ISREG(lock.st_mode) or lock.st_uid != uid or lock.st_nlink != 1 or stat.S_IMODE(lock.st_mode) != 0o600 or lock.st_size != 0:
        refuse("CI_STATE_REVIEW")
    fd = os.open(path, os.O_RDONLY | os.O_CLOEXEC | os.O_NOFOLLOW | os.O_NONBLOCK)
    try:
        if identity(os.fstat(fd)) != identity(lock):
            refuse("CI_STATE_REVIEW")
        if exclusive:
            try:
                fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                refuse("CI_BUSY")
        if identity(path.lstat()) != identity(lock) or (state.lstat().st_dev, state.lstat().st_ino) != (before.st_dev, before.st_ino):
            refuse("CI_STATE_REVIEW")
        return fd
    except BaseException:
        os.close(fd)
        raise


def source_payloads():
    source = pathlib.Path(__file__).absolute().parent
    sudo_uid = os.environ.get("SUDO_UID", "0")
    if not sudo_uid.isascii() or not sudo_uid.isdecimal():
        refuse("SOURCE_REVIEW")
    owners = {0, int(sudo_uid)}
    for parent in (source, *source.parents):
        info = parent.lstat()
        # Administrator-created staging under the ordinary root-owned /tmp is
        # allowed; all other ancestors must resist unrelated users' writes.
        sticky_tmp = parent == pathlib.Path("/tmp") and info.st_uid == 0 and stat.S_IMODE(info.st_mode) == 0o1777
        if not stat.S_ISDIR(info.st_mode) or info.st_uid not in owners or info.st_mode & 0o022 and not sticky_tmp:
            refuse("SOURCE_REVIEW")
    result = []
    for name in ("pob-ci-ssh.sh", HELPER):
        path = source / name
        owner = path.lstat().st_uid
        if owner not in owners:
            refuse("SOURCE_REVIEW")
        result.append(read_file(path, owner)[0])
    return result


def main():
    if os.getuid() != 0 or os.geteuid() != 0 or sys.argv[1:] not in ([], ["--approved-install"]):
        refuse("ROOT_OPERATOR_REQUIRED")
    root = pathlib.Path("/usr/local/libexec")
    protected_chain(root)
    dispatcher_bytes, helper_bytes = source_payloads()
    runner = pwd.getpwnam("pobrunner")
    if runner.pw_uid != 1001 or not pathlib.Path(runner.pw_dir).is_absolute():
        refuse("CI_ACCOUNT_REVIEW")
    # Check must not make a concurrent run fail with lock-busy. Its result is
    # metadata/source readiness only. The approved install acquires the lock;
    # its operator must first close host admission and verify stopped/idle.
    fd = acquire_existing_lock(pathlib.Path(runner.pw_dir) / ".pob-ci", runner.pw_uid, exclusive=len(sys.argv) == 2)
    try:
        receipt = install_files(root, dispatcher_bytes, helper_bytes, approved=len(sys.argv) == 2)
        raw = json.dumps(receipt, separators=(",", ":")) + "\n"
        if len(raw.encode("ascii")) > 1024:
            refuse()
        sys.stdout.write(raw)
    finally:
        os.close(fd)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        text = str(error)
        if not text.startswith("POB_CI_DIAGNOSTICS_GUEST_") or any(c not in "ABCDEFGHIJKLMNOPQRSTUVWXYZ_" for c in text):
            text = "POB_CI_DIAGNOSTICS_GUEST_STATE_REVIEW"
        sys.stderr.write(text + "\n")
        sys.exit(1)
