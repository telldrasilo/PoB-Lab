#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-only
"""One reviewed operator installation, never an SSH/MCP command.

Default is read-only Check. --approved-install requires the separately approved
root operator transition. No queue recovery, runtime update, signal or cleanup.
"""
from contextlib import ExitStack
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
MANAGED_DISPATCHER = "pob-ci-ssh.before-vm-ci"
MANAGED_BACKUP = "pob-ci-ssh.before-vm-ci.pre-diagnostics-v1"
SUPERVISOR_HASHES = {
    DISPATCHER: "b0469cc0ea2aee4ca1efa950ffe2382e533b2c1dc6acb82d009b5202855c5601",
    "vm-ci-supervisor-v1": "a02135ba5d6b6337543f497bb9b20c992c42406651226f3aaf6dade22989401e",
    "vm-ci-supervisor-v1.serial": "cd8e4274391f7e8726ae196f307dea74f2d3ab58902e39a5c26e9ec057f6cc9a",
}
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


def verify_managed_supervisors(root, owner_uid):
    for name, expected in SUPERVISOR_HASHES.items():
        mode = 0o755 if name == DISPATCHER else 0o644
        if digest(read_file(root / name, owner_uid, mode)[0]) != expected:
            refuse("SUPERVISOR_REVIEW")


def install_files(root, dispatcher_bytes, helper_bytes, approved=False, owner_uid=0, managed=False):
    """Fixture-testable file transaction. CLI fixes root/uid and verifies locks."""
    ordinary_directory(root, owner_uid)
    dispatcher = root / (MANAGED_DISPATCHER if managed else DISPATCHER)
    backup_path = root / (MANAGED_BACKUP if managed else BACKUP)
    if managed:
        verify_managed_supervisors(root, owner_uid)
    if digest(dispatcher_bytes) != NEW_DISPATCHER or digest(helper_bytes) != NEW_HELPER:
        refuse("SOURCE_HASH_MISMATCH")
    # Parse the exact helper without executing it or creating bytecode files.
    compile(helper_bytes, "pob-ci-diagnostics.py", "exec", dont_inherit=True)
    current = read_file(dispatcher, owner_uid, 0o755)
    current_hash = digest(current[0])
    if current_hash not in (OLD_DISPATCHER, NEW_DISPATCHER):
        refuse("PREVIOUS_DISPATCHER_REVIEW")
    helper = optional_file(root / HELPER, owner_uid, 0o644)
    if helper is not None and digest(helper[0]) != NEW_HELPER:
        refuse("HELPER_REVIEW")
    backup = optional_file(backup_path, owner_uid, 0o600)
    if backup is not None and digest(backup[0]) != OLD_DISPATCHER:
        refuse("BACKUP_REVIEW")
    if current_hash == NEW_DISPATCHER and (helper is None or backup is None):
        refuse()
    changed = False
    if approved:
        if backup is None:
            write_exclusive(backup_path, current[0], 0o600)
            if read_file(backup_path, owner_uid, 0o600)[0] != current[0]:
                refuse()
            changed = True
        if helper is None:
            replace_known(root / HELPER, helper_bytes, 0o644, None, owner_uid)
            changed = True
        if current_hash == OLD_DISPATCHER:
            replace_known(dispatcher, dispatcher_bytes, 0o755, current, owner_uid)
            changed = True
        if (digest(read_file(dispatcher, owner_uid, 0o755)[0]) != NEW_DISPATCHER
                or digest(read_file(root / HELPER, owner_uid, 0o644)[0]) != NEW_HELPER
                or digest(read_file(backup_path, owner_uid, 0o600)[0]) != OLD_DISPATCHER):
            refuse()
        if managed:
            verify_managed_supervisors(root, owner_uid)
    return {"schema": "POB_CI_DIAGNOSTICS_GUEST_INSTALL_V1",
            "state": "VERIFIED_INSTALLED" if approved else "CHECK_READY",
            "dispatcherSha256": NEW_DISPATCHER, "helperSha256": NEW_HELPER,
            "previousDispatcherSha256": OLD_DISPATCHER,
            "recordedUtcMs": time.time_ns() // 1000000, "changed": changed,
            "operation": "MANAGED_VM_CI_DIAGNOSTICS_ONLY" if managed else "DIAGNOSTICS_ONLY",
            "hostRuntimeChanged": False}


def restore_managed_dispatcher(root, owner_uid=0):
    verify_managed_supervisors(root, owner_uid)
    dispatcher = root / MANAGED_DISPATCHER
    current = read_file(dispatcher, owner_uid, 0o755)
    backup = read_file(root / MANAGED_BACKUP, owner_uid, 0o600)[0]
    if digest(backup) != OLD_DISPATCHER or digest(current[0]) not in (OLD_DISPATCHER, NEW_DISPATCHER):
        refuse("PREVIOUS_DISPATCHER_REVIEW")
    if digest(read_file(root / HELPER, owner_uid, 0o644)[0]) != NEW_HELPER:
        refuse("HELPER_REVIEW")
    changed = current[0] != backup
    if changed:
        replace_known(dispatcher, backup, 0o755, current, owner_uid)
    verify_managed_supervisors(root, owner_uid)
    return {"schema": "POB_CI_DIAGNOSTICS_GUEST_INSTALL_V1", "state": "VERIFIED_RESTORED",
            "dispatcherSha256": OLD_DISPATCHER, "helperSha256": NEW_HELPER,
            "previousDispatcherSha256": NEW_DISPATCHER, "recordedUtcMs": time.time_ns() // 1000000,
            "changed": changed, "operation": "MANAGED_VM_CI_DIAGNOSTICS_ONLY",
            "hostRuntimeChanged": False}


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


def acquire_supervisor_lock(path, flags, owner_uid=0):
    before = path.lstat()
    if not stat.S_ISREG(before.st_mode) or before.st_uid != owner_uid or before.st_nlink != 1 or before.st_mode & 0o022:
        refuse("SUPERVISOR_LOCK_REVIEW")
    fd = os.open(path, os.O_RDONLY | os.O_CLOEXEC | os.O_NOFOLLOW | os.O_NONBLOCK)
    try:
        if identity(os.fstat(fd)) != identity(before):
            refuse("SUPERVISOR_LOCK_REVIEW")
        try:
            fcntl.flock(fd, flags | fcntl.LOCK_NB)
        except BlockingIOError:
            refuse("CI_BUSY")
        if identity(path.lstat()) != identity(before):
            refuse("SUPERVISOR_LOCK_REVIEW")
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
    args = sys.argv[1:]
    if os.getuid() != 0 or os.geteuid() != 0 or args not in (
            [], ["--approved-install"], ["--managed-vm-ci"], ["--managed-vm-ci", "--approved-install"],
            ["--managed-vm-ci", "--restore"]):
        refuse("ROOT_OPERATOR_REQUIRED")
    approved = "--approved-install" in args
    managed = "--managed-vm-ci" in args
    restore = "--restore" in args
    root = pathlib.Path("/usr/local/libexec")
    protected_chain(root)
    if not restore:
        dispatcher_bytes, helper_bytes = source_payloads()
    runner = pwd.getpwnam("pobrunner")
    if runner.pw_uid != 1001 or not pathlib.Path(runner.pw_dir).is_absolute():
        refuse("CI_ACCOUNT_REVIEW")
    # Check must not make a concurrent run fail with lock-busy. Its result is
    # metadata/source readiness only. The approved install acquires the lock;
    # its operator must first close host admission and verify stopped/idle.
    with ExitStack() as locks:
        if (approved or restore) and managed:
            # Match the parallel supervisor's lock order. The shared global
            # lock excludes the serial path and allows another project's lane.
            locks.callback(os.close, acquire_supervisor_lock(root / "vm-ci.lock", fcntl.LOCK_SH))
            locks.callback(os.close, acquire_supervisor_lock(root / "vm-ci-pobrunner.lock", fcntl.LOCK_EX))
        fd = acquire_existing_lock(pathlib.Path(runner.pw_dir) / ".pob-ci", runner.pw_uid, exclusive=approved or restore)
        locks.callback(os.close, fd)
        if restore:
            receipt = restore_managed_dispatcher(root)
        else:
            receipt = install_files(root, dispatcher_bytes, helper_bytes, approved=approved, managed=managed)
        raw = json.dumps(receipt, separators=(",", ":")) + "\n"
        if len(raw.encode("ascii")) > 1024:
            refuse()
        sys.stdout.write(raw)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        text = str(error)
        if not text.startswith("POB_CI_DIAGNOSTICS_GUEST_") or any(c not in "ABCDEFGHIJKLMNOPQRSTUVWXYZ_" for c in text):
            text = "POB_CI_DIAGNOSTICS_GUEST_STATE_REVIEW"
        sys.stderr.write(text + "\n")
        sys.exit(1)
