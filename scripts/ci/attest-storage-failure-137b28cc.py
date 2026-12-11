#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-only
"""Read-only owner attestation for one failed CI attempt; no arguments.

No signals to other processes, cleanup, queue writes or installation. A fresh
receipt supports separately approved host reconciliation, never native PASS.
"""
import errno
import fcntl
import hashlib
import json
import os
import pwd
import re
import signal
import stat
import sys
import time

JOB = "137b28cc-3511-4373-9fe0-b0e9f4f38c23"
REVISION = "515097ea77c55b8172e2ce7e380e93ef519f407f"
UID = 1001
FINISHED = 1796845345279
MAX_LOG = 16 * 1024 * 1024
MAX_PROCESSES = 65536
PINS = ("7d6f530cbdab20389ff8bc6ba97a37ac27f74e41",
        "2460b3ff93a1c955de3d62cfc825de7d68dc272e",
        "1bb70d45208d4033dcc75efee968be70534dd3ab")
UNIT = {"tests": 410, "suites": 0, "pass": 410, "fail": 0,
        "cancelled": 0, "skipped": 0, "todo": 0}
SYSTEMD = ("/usr/lib/systemd/systemd", "/lib/systemd/systemd")


class Refused(Exception):
    def __init__(self, reason):
        super().__init__("POB_CI_STORAGE_ATTESTATION_REFUSED")
        self.reason = reason


class Deadline(BaseException):
    pass


def refuse(reason="PROCESS_REVIEW"):
    raise Refused(reason)


def snapshot(info):
    return tuple(getattr(info, key) for key in ("st_dev", "st_ino", "st_uid", "st_gid", "st_mode",
                                               "st_nlink", "st_size", "st_mtime_ns", "st_ctime_ns"))


def read_bounded(path, maximum):
    fd = os.open(path, os.O_RDONLY | os.O_CLOEXEC | os.O_NONBLOCK)
    try:
        parts, length = [], 0
        while True:
            part = os.read(fd, min(65536, maximum + 1 - length))
            if not part:
                return b"".join(parts)
            parts.append(part)
            length += len(part)
            if length > maximum:
                refuse()
    finally:
        os.close(fd)


def private_existing(path, directory=False, directory_fd=None):
    flags = os.O_RDONLY | os.O_CLOEXEC | os.O_NOFOLLOW | os.O_NONBLOCK
    if directory:
        flags |= os.O_DIRECTORY
    fd = os.open(path, flags, dir_fd=directory_fd)
    info = os.fstat(fd)
    valid = stat.S_ISDIR(info.st_mode) if directory else stat.S_ISREG(info.st_mode) and info.st_nlink == 1
    if not valid or info.st_uid != UID or info.st_mode & 0o077:
        os.close(fd)
        refuse("PRIVATE_STATE_REVIEW")
    return fd


def verify_log(raw):
    if not 0 < len(raw) <= MAX_LOG:
        refuse("LOG_REVIEW")
    lines = raw.splitlines()
    marker = ("POB2_PUBLIC_QUALIFICATION_REVISION " + REVISION + " " + " ".join(PINS)).encode()
    markers = [index for index, line in enumerate(lines) if line.startswith(b"POB2_PUBLIC_") and b"_REVISION " in line]
    if len(markers) != 1 or lines[markers[0]] != marker:
        refuse("LOG_REVIEW")
    marker_index = markers[0]
    plans = [index for index, line in enumerate(lines) if re.fullmatch(rb"1\.\.[0-9]+", line)]
    if len(plans) != 1 or lines[plans[0]] != b"1..410" or plans[0] >= marker_index:
        refuse("LOG_REVIEW")
    prior = plans[0]
    for key, expected in UNIT.items():
        matching = [(index, line) for index, line in enumerate(lines)
                    if re.fullmatch(rb"# " + key.encode() + rb" [0-9]+", line)]
        if len(matching) != 1 or matching[0][1] != ("# " + key + " " + str(expected)).encode() or \
                not prior < matching[0][0] < marker_index:
            refuse("LOG_REVIEW")
        prior = matching[0][0]
    if any(re.match(rb"not ok [0-9]+", line) for line in lines):
        refuse("LOG_REVIEW")
    quota = [index for index, line in enumerate(lines)
             if re.fullmatch(rb"tar: runtime/[^:\r\n]{1,512}: Cannot write: Disk quota exceeded", line)]
    if not quota or min(quota) <= marker_index:
        refuse("LOG_REVIEW")
    # At this old revision, successful individual case JSON stayed in private
    # temporary files. Absence here is only missing completion evidence, not
    # proof that no native calls happened before the archive failure.
    forbidden = (b"POB2_PUBLIC_CAMPAIGN_RECEIPT_V1", b"POB2_PUBLIC_ENDGAME_RECEIPT_V1",
                 b"VERIFIED_PUBLIC_CAMPAIGN_REPEAT_PARTIAL", b"VERIFIED_PUBLIC_ENDGAME_REPEAT_PARTIAL",
                 b"POB2_PUBLIC_CAMPAIGN_QUALIFICATION_PASS_PARTIAL", b"POB2_PUBLIC_CASE_FAILED")
    if any(value in raw for value in forbidden):
        refuse("LOG_REVIEW")
    return {"unit": dict(UNIT), "storageFailure": "EDQUOT", "completionEvidence": "ABSENT_FROM_LOG"}


def fields(raw):
    result = {}
    for line in raw.splitlines():
        if b":" in line:
            key, value = line.split(b":", 1)
            if key in (b"Uid", b"Name", b"NSpid"):
                if key in result:
                    refuse()
                result[key] = value.strip()
    return result


def process_stat(raw, pid):
    end = raw.rfind(b")")
    if not raw.startswith(str(pid).encode() + b" (") or end < 0:
        refuse()
    value = raw[end + 2:].split()
    if len(value) < 20 or value[0] in (b"Z", b"X") or \
            any(not re.fullmatch(rb"[0-9]{1,20}", value[index]) for index in (1, 2, 3, 19)):
        refuse()
    return {"ppid": int(value[1]), "pgid": int(value[2]), "sid": int(value[3]), "startTicks": int(value[19])}


def gone(pid):
    try:
        os.stat("/proc/" + str(pid), follow_symlinks=False)
    except OSError as error:
        if error.errno in (errno.ENOENT, errno.ESRCH):
            return True
        raise
    return False


def inspect_systemd(pid, row):
    if row["ppid"] != 1 or row["pgid"] != pid or row["sid"] != pid:
        refuse()
    prefix = "/proc/" + str(pid)
    args = read_bounded(prefix + "/cmdline", 4096)
    allowed = [path.encode() + b"\0--user\0" for path in SYSTEMD]
    if args not in allowed:
        refuse()
    named = args.split(b"\0")[0].decode("ascii")
    target = os.path.realpath(named)
    if target not in SYSTEMD or os.readlink(prefix + "/exe") != target:
        refuse()
    installed, process = os.stat(target), os.stat(prefix + "/exe")
    if not stat.S_ISREG(installed.st_mode) or installed.st_uid != 0 or installed.st_mode & 0o022 or \
            not installed.st_mode & 0o111 or snapshot(installed) != snapshot(process):
        refuse()
    parent = os.path.dirname(target)
    while True:
        item = os.stat(parent)
        if not stat.S_ISDIR(item.st_mode) or item.st_uid != 0 or item.st_mode & 0o022:
            refuse()
        next_parent = os.path.dirname(parent)
        if next_parent == parent:
            break
        parent = next_parent
    if read_bounded(prefix + "/cmdline", 4096) != args or snapshot(os.stat(prefix + "/exe")) != snapshot(process):
        refuse()
    return (process.st_dev, process.st_ino)


def census():
    self_pid = os.getpid()
    own = {}
    with os.scandir("/proc") as scan:
        names = []
        for entry in scan:
            if entry.name.isascii() and entry.name.isdecimal():
                names.append(int(entry.name))
                if len(names) > MAX_PROCESSES:
                    refuse()
    for pid in sorted(names):
        prefix = "/proc/" + str(pid)
        try:
            before = fields(read_bounded(prefix + "/status", 16384))
            uids = before.get(b"Uid", b"").split()
            if len(uids) != 4 or any(not re.fullmatch(rb"[0-9]{1,10}", value) for value in uids):
                refuse()
            if str(UID).encode() not in uids:
                continue
            if uids != [str(UID).encode()] * 4 or before.get(b"NSpid", b"").split() != [str(pid).encode()]:
                refuse()
            first = process_stat(read_bounded(prefix + "/stat", 8192), pid)
            name = before.get(b"Name")
            if pid != self_pid and name not in (b"systemd", b"(sd-pam)"):
                refuse()
            executable = inspect_systemd(pid, first) if pid != self_pid and name == b"systemd" else None
            after = fields(read_bounded(prefix + "/status", 16384))
            second = process_stat(read_bounded(prefix + "/stat", 8192), pid)
            if before != after or first != second:
                refuse()
            own[pid] = {**first, "name": name, "executable": executable}
            if len(own) > 3:
                refuse()
        except OSError as error:
            if error.errno not in (errno.ENOENT, errno.ESRCH) or not gone(pid):
                raise
    if self_pid not in own:
        refuse()
    managers = [(pid, row) for pid, row in own.items() if pid != self_pid and row["name"] == b"systemd"]
    pam = [(pid, row) for pid, row in own.items() if pid != self_pid and row["name"] == b"(sd-pam)"]
    if len(managers) > 1 or len(pam) > 1 or pam and not managers:
        refuse()
    if managers:
        pid, manager = managers[0]
        if manager["startTicks"] >= own[self_pid]["startTicks"]:
            refuse()
        if pam:
            _, child = pam[0]
            # sd-pam can be non-dumpable even to the same UID. Its exception
            # depends on this verified parent, exact family/session and age;
            # never on its comm name alone. No exe/argv permission fallback.
            if child["ppid"] != pid or child["pgid"] != pid or child["sid"] != pid or \
                    not manager["startTicks"] <= child["startTicks"] < own[self_pid]["startTicks"]:
                refuse()
    return own


def emit(receipt):
    line = json.dumps(receipt, ensure_ascii=True, separators=(",", ":"))
    if len(line) > 8192:
        refuse()
    sys.stdout.write(line + "\n")
    sys.stdout.flush()


def make_receipt(raw, evidence, boot, now):
    return {"schema": "POB_CI_STORAGE_FAILURE_IDLE_V1", "jobId": JOB, "revision": REVISION,
            "uid": UID, "bootId": boot, "recordedUtcMs": now, "runLock": "HELD_EXCLUSIVE",
            "logSha256": hashlib.sha256(raw).hexdigest(), "logBytes": len(raw), **evidence,
            "census": "COMPLETE_UID_1001", "remainingCalculationProcesses": 0, "method": "READ_ONLY"}


def attest():
    if len(sys.argv) != 1 or sys.platform != "linux" or os.getuid() != UID or os.geteuid() != UID:
        refuse("IDENTITY_REVIEW")
    owner = pwd.getpwuid(UID)
    if owner.pw_name != "pobrunner" or not os.path.isabs(owner.pw_dir):
        refuse("IDENTITY_REVIEW")
    root = os.path.join(owner.pw_dir, ".pob-ci")
    if os.path.realpath(root) != root:
        refuse("PRIVATE_STATE_REVIEW")
    descriptors = []
    try:
        root_fd = private_existing(root, directory=True)
        descriptors.append(root_fd)
        root_before = os.fstat(root_fd)
        lock_fd = private_existing("run.lock", directory_fd=root_fd)
        descriptors.append(lock_fd)
        fcntl.flock(lock_fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        log_fd = private_existing("last.log", directory_fd=root_fd)
        descriptors.append(log_fd)
        lock_before, before = os.fstat(lock_fd), os.fstat(log_fd)
        if before.st_size < 1 or before.st_size > MAX_LOG:
            refuse("LOG_REVIEW")
        parts, length = [], 0
        while True:
            part = os.read(log_fd, 65536)
            if not part:
                break
            parts.append(part)
            length += len(part)
            if length > MAX_LOG:
                refuse("LOG_REVIEW")
        raw = b"".join(parts)
        evidence = verify_log(raw)
        boot = read_bounded("/proc/sys/kernel/random/boot_id", 64).decode("ascii").strip()
        if not re.fullmatch(r"[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}", boot):
            refuse()
        first, second = census(), census()
        if first != second:
            refuse()
        for name, fd, original in (("run.lock", lock_fd, lock_before), ("last.log", log_fd, before)):
            if snapshot(original) != snapshot(os.fstat(fd)) or \
                    snapshot(original) != snapshot(os.stat(name, dir_fd=root_fd, follow_symlinks=False)):
                refuse("PRIVATE_STATE_REVIEW")
        if length != before.st_size or snapshot(root_before) != snapshot(os.fstat(root_fd)) or \
                snapshot(root_before) != snapshot(os.stat(root, follow_symlinks=False)) or \
                read_bounded("/proc/sys/kernel/random/boot_id", 64).decode("ascii").strip() != boot:
            refuse("PRIVATE_STATE_REVIEW")
        now = int(time.time() * 1000)
        if now < FINISHED:
            refuse()
        receipt = make_receipt(raw, evidence, boot, now)
        emit(receipt)  # The exclusive lock remains held through output/flush.
        return receipt
    finally:
        for fd in reversed(descriptors):
            os.close(fd)


def failure_detail(error):
    reasons = {"IDENTITY_REVIEW", "PRIVATE_STATE_REVIEW", "LOG_REVIEW", "PROCESS_REVIEW"}
    kinds = {"OSError", "PermissionError", "FileNotFoundError", "ProcessLookupError", "BlockingIOError",
             "UnicodeDecodeError", "ValueError", "Refused", "Deadline"}
    number = getattr(error, "errno", None)
    return {"result": "POB_CI_STORAGE_ATTESTATION_REFUSED",
            "reason": "TIME_LIMIT" if isinstance(error, Deadline) else
                      error.reason if isinstance(error, Refused) and error.reason in reasons else "STATE_REVIEW",
            "class": type(error).__name__ if type(error).__name__ in kinds else "Exception",
            "errno": number if type(number) is int and 0 < number < 4096 else None}


def deadline(_number, _frame):
    raise Deadline()


if __name__ == "__main__":
    signal.signal(signal.SIGALRM, deadline)
    signal.alarm(15)
    try:
        attest()
    except (Exception, Deadline) as error:
        print(json.dumps(failure_detail(error), separators=(",", ":")), file=sys.stderr)
        sys.exit(1)
    finally:
        signal.alarm(0)
