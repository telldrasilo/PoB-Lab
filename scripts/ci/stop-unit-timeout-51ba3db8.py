#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-only
"""Owner-operated, one-incident cleanup. Not an SSH command or CI recipe.

Default is a read-only preview. --approved-stop is for the separately approved
recovery of the exact two namespace-init processes observed in job 51ba3db8.
No process-name kill, VM restart, queue edit, installation or enrollment.
"""
import argparse
import fcntl
import hashlib
import json
import os
import pwd
import re
import select
import signal
import stat
import sys
import time

JOB = "51ba3db8-dd42-4fb9-9040-b58ed72c507a"
REVISION = "73d69db4a7cfc6b252a8388175469c2150f15e2b"
TARGETS = (131299, 132876)
UID = 1001
JOB_TMP = "/tmp/tmp.X1jZhtRVvq/tmp/pob2-sandbox-test-"
WORKER = "/project/research/poe2/linux-readonly-worker.mjs"
MAX_LOG = 16777216


def refuse():
    raise RuntimeError("POB_CI_INCIDENT_SCOPE_REVIEW")


def read_bounded(path, maximum):
    with open(path, "rb") as source:
        value = source.read(maximum + 1)
    if len(value) > maximum:
        refuse()
    return value


def status_fields(raw):
    return dict(line.split(":", 1) for line in raw.splitlines() if ":" in line)


def process_identity(pid):
    prefix = "/proc/" + str(pid)
    values = status_fields(read_bounded(prefix + "/status", 16384).decode("ascii"))
    if values.get("Uid", "").split() != [str(UID)] * 4:
        refuse()
    if values.get("NSpid", "").split() != [str(pid), "1"]:
        refuse()
    args = read_bounded(prefix + "/cmdline", 4096).split(b"\0")
    if args[-1:] == [b""]:
        args.pop()
    if len(args) != 6 or args[:3] != [b"/runtime/node", b"--max-old-space-size=256", WORKER.encode()] or \
            not re.fullmatch(rb"net:\[[0-9]+\]", args[3]) or args[4:] != [b"1001", b"--readonly-input"]:
        refuse()
    raw_stat = read_bounded(prefix + "/stat", 8192).decode("ascii")
    fields = raw_stat[raw_stat.rfind(")") + 2:].split()
    if len(fields) < 20 or fields[0] in ("Z", "X") or not re.fullmatch(r"[0-9]+", fields[19]):
        refuse()
    namespace = os.readlink(prefix + "/ns/pid")
    if not re.fullmatch(r"pid:\[[0-9]+\]", namespace) or namespace == os.readlink("/proc/self/ns/pid"):
        refuse()
    # The original dispatcher removed its disposable paths on exit. Bind
    # mount roots still identify the exact failed job, without reading XML.
    mounts = {}
    for line in read_bounded(prefix + "/mountinfo", 131072).decode("ascii").splitlines():
        parts = line.split()
        if len(parts) > 6 and parts[4] in ("/project", "/work"):
            if parts[4] in mounts:
                refuse()
            mounts[parts[4]] = parts[3]
    project, work = mounts.get("/project", ""), mounts.get("/work", "")
    # Linux can render an unlinked mount root with an escaped deleted suffix.
    suffix = r"(?:\\040\(deleted\))?"
    project_match = re.fullmatch(re.escape(JOB_TMP) + r"([A-Za-z0-9_-]{1,64})/code" + suffix, project)
    if not project_match or not re.fullmatch(re.escape(JOB_TMP + project_match.group(1)) + r"/snapshot" + suffix, work):
        refuse()
    return {"pid": pid, "startTicks": fields[19], "pidNamespace": namespace, "nspid": 1}


def remaining_calculations(before_ticks):
    found = []
    for name in os.listdir("/proc"):
        if not name.isdecimal() or int(name) == os.getpid():
            continue
        try:
            prefix = "/proc/" + name
            values = status_fields(read_bounded(prefix + "/status", 16384).decode("ascii"))
            if str(UID) not in values.get("Uid", "").split():
                continue
            state = values.get("State", "").strip().split()[0]
            if state in ("Z", "X"):
                continue
            command = values.get("Name", "").strip()
            # Exact service identities/relationships were in the owner ps
            # output. They must predate the independently checked test scopes;
            # a reused PID or another process with the same name is not exempt.
            services = {129549: ("systemd", "1"), 129553: ("(sd-pam)", "129549")}
            expected = services.get(int(name))
            if expected and command == expected[0]:
                raw = read_bounded(prefix + "/stat", 8192).decode("ascii")
                fields = raw[raw.rfind(")") + 2:].split()
                if len(fields) >= 20 and fields[1] == expected[1] and fields[2:4] == ["129549", "129549"] and \
                        re.fullmatch(r"[0-9]+", fields[19]) and int(fields[19]) < before_ticks:
                    continue
            found.append(int(name))
        except FileNotFoundError:
            continue
    return sorted(found)


def open_private_existing(path, directory=False):
    flags = os.O_RDONLY | os.O_NOFOLLOW | os.O_CLOEXEC
    if directory:
        flags |= os.O_DIRECTORY
    fd = os.open(path, flags)
    item = os.fstat(fd)
    if item.st_uid != UID or item.st_mode & 0o077 or \
            (not directory and (not stat.S_ISREG(item.st_mode) or item.st_nlink != 1)):
        os.close(fd)
        refuse()
    return fd


def terminate_opened(handles):
    # The caller already holds identity-checked pidfds, not integer PIDs.
    if len(handles) != 2 or len(set(handles)) != 2:
        refuse()
    poller = select.poll()
    for handle in handles:
        poller.register(handle, select.POLLIN)
    if poller.poll(0):
        refuse()
    for handle in handles:
        try:
            signal.pidfd_send_signal(handle, signal.SIGKILL)
        except ProcessLookupError:
            # Natural exit in the final race is acceptable only if this same
            # opened pidfd reports exit below. Never fall back to an integer PID.
            pass
    stopped = set()
    deadline = time.monotonic() + 5
    while len(stopped) < len(handles) and time.monotonic() < deadline:
        stopped.update(fd for fd, events in poller.poll(100) if events & select.POLLIN)
    if len(stopped) != len(handles):
        refuse()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--approved-stop", action="store_true")
    args = parser.parse_args()
    if sys.platform != "linux" or os.getuid() != UID or os.geteuid() != UID or \
            pwd.getpwuid(UID).pw_name != "pobrunner" or not hasattr(os, "pidfd_open") or \
            not hasattr(signal, "pidfd_send_signal"):
        refuse()
    home = pwd.getpwuid(UID).pw_dir
    root = os.path.join(home, ".pob-ci")
    if os.path.realpath(root) != root:
        refuse()
    descriptors = []
    try:
        descriptors.append(open_private_existing(root, directory=True))
        lock = open_private_existing(os.path.join(root, "run.lock"))
        descriptors.append(lock)
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        log_fd = open_private_existing(os.path.join(root, "last.log"))
        descriptors.append(log_fd)
        before = os.fstat(log_fd)
        if before.st_size < 1 or before.st_size > MAX_LOG:
            refuse()
        digest = hashlib.sha256()
        size = 0
        while True:
            part = os.read(log_fd, 65536)
            if not part:
                break
            digest.update(part)
            size += len(part)
            if size > MAX_LOG:
                refuse()
        after = os.fstat(log_fd)
        identity_fields = ("st_dev", "st_ino", "st_mode", "st_uid", "st_gid", "st_nlink", "st_size", "st_mtime_ns", "st_ctime_ns")
        if size != before.st_size or any(getattr(before, key) != getattr(after, key) for key in identity_fields):
            refuse()
        boot = read_bounded("/proc/sys/kernel/random/boot_id", 64).decode("ascii").strip()
        if not re.fullmatch(r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}", boot):
            refuse()
        poller = select.poll()
        identities = []
        handles = []
        for pid in TARGETS:
            handle = os.pidfd_open(pid)
            descriptors.append(handle)
            handles.append(handle)
            poller.register(handle, select.POLLIN)
            identity = process_identity(pid)
            if poller.poll(0):
                refuse()
            identities.append(identity)
        before_ticks = min(int(identity["startTicks"]) for identity in identities)
        if remaining_calculations(before_ticks) != list(TARGETS):
            refuse()
        if not args.approved_stop:
            print(json.dumps({"result": "POB_CI_INCIDENT_PREVIEW", "jobId": JOB,
                              "revision": REVISION, "targets": identities, "changed": False}, separators=(",", ":")))
            return
        # Recheck every observed process before sending any signal. pidfd
        # targets the originally opened process even if a PID is later reused.
        if [process_identity(pid) for pid in TARGETS] != identities or poller.poll(0):
            refuse()
        terminate_opened(handles)
        if remaining_calculations(before_ticks):
            refuse()
        receipt = {"schema": "POB_CI_SCOPE_STOPPED_V1", "jobId": JOB, "revision": REVISION,
                   "uid": UID, "bootId": boot, "recordedUtcMs": int(time.time() * 1000),
                   "targets": [dict(identity, exited=True) for identity in identities],
                   "remainingCalculationProcesses": 0, "runLock": "HELD_EXCLUSIVE",
                   "logSha256": digest.hexdigest(), "method": "PIDFD_SIGKILL"}
        print(json.dumps(receipt, separators=(",", ":")), flush=True)
    finally:
        for fd in reversed(descriptors):
            os.close(fd)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        print("POB_CI_INCIDENT_SCOPE_REVIEW: no completion receipt; preserve the CI quarantine", file=sys.stderr)
        sys.exit(1)
