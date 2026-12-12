#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-only
"""Read-only diagnosis of one incident; run directly as pobrunner with -I -B.

No arguments, signals to other processes, queue operations, file writes or
subprocesses. The separately reviewed stop helper is invoked in preview only.
"""
import contextlib
import hashlib
import io
import json
import os
import pwd
import re
import signal
import stat
import sys

JOB = "51ba3db8-dd42-4fb9-9040-b58ed72c507a"
REVISION = "73d69db4a7cfc6b252a8388175469c2150f15e2b"
TARGETS = (131299, 132876)
UID = 1001
WORKER = b"/project/research/poe2/linux-readonly-worker.mjs"
# The corrected helper for the same two owner-observed incident scopes.
# Historical original-helper diagnosis remains pinned at commit 5a37a419.
EXPECTED_SHA256 = "840c1662896b1b32dabe155b3a2f1dbef955b86e3a2c277b5861e09c5e416ca8"
HELPER_NAME = "<pob-ci-stop-51ba3db8>"
MAX_OUTPUT = 16384


class DiagnosticError(Exception):
    pass


class ReadonlyBlocked(Exception):
    pass


class DiagnosticTimeout(BaseException):
    pass


def deny_signal(*_args, **_kwargs):
    raise ReadonlyBlocked()


def deadline(_number, _frame):
    raise DiagnosticTimeout()


def failure(error):
    allowed = {"DiagnosticError", "DiagnosticTimeout", "ReadonlyBlocked", "RuntimeError",
               "OSError", "PermissionError", "FileNotFoundError", "ProcessLookupError",
               "BlockingIOError", "ValueError", "UnicodeDecodeError", "JSONDecodeError", "SystemExit"}
    kind = type(error).__name__
    number = getattr(error, "errno", None)
    result = {"class": kind if kind in allowed else "Exception",
              "errno": number if type(number) is int and 0 < number < 4096 else None, "frames": []}
    trace = error.__traceback__
    while trace is not None and len(result["frames"]) < 8:
        code = trace.tb_frame.f_code
        if code.co_filename == HELPER_NAME and re.fullmatch(r"[A-Za-z_][A-Za-z_0-9]{0,63}", code.co_name):
            result["frames"].append({"function": code.co_name, "line": trace.tb_lineno})
        trace = trace.tb_next
    return result


def observe(action):
    try:
        return action()
    except Exception as error:
        return {"error": failure(error)}


def read_bounded(path, maximum):
    with open(path, "rb") as source:
        value = source.read(maximum + 1)
    if len(value) > maximum:
        raise DiagnosticError()
    return value


def verified_source(directory_fd):
    handle = os.open("stop.py", os.O_RDONLY | os.O_NOFOLLOW | os.O_CLOEXEC | os.O_NONBLOCK,
                     dir_fd=directory_fd)
    try:
        before = os.fstat(handle)
        if not stat.S_ISREG(before.st_mode) or not 0 < before.st_size <= 32768:
            raise DiagnosticError()
        pieces, size = [], 0
        while True:
            part = os.read(handle, 32769 - size)
            if not part:
                break
            pieces.append(part)
            size += len(part)
            if size > 32768:
                raise DiagnosticError()
        after = os.fstat(handle)
        identity = ("st_dev", "st_ino", "st_uid", "st_gid", "st_mode", "st_nlink", "st_size", "st_mtime_ns", "st_ctime_ns")
        value = b"".join(pieces)
        if size != before.st_size or any(getattr(before, key) != getattr(after, key) for key in identity) or \
                hashlib.sha256(value).hexdigest() != EXPECTED_SHA256:
            raise DiagnosticError()
        return value
    finally:
        os.close(handle)


def find_source():
    found, candidates, rejected, scanned = None, 0, 0, 0
    root = os.open("/tmp", os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC)
    try:
        with os.scandir(root) as entries:
            for entry in entries:
                scanned += 1
                if scanned > 4096:
                    return None, {"status": "SCAN_LIMIT", "candidates": candidates, "rejected": rejected}
                if not re.fullmatch(r"pob-ci-approved-[A-Za-z0-9_-]{1,64}", entry.name):
                    continue
                candidates += 1
                if candidates > 32:
                    return None, {"status": "CANDIDATE_LIMIT", "candidates": 32, "rejected": rejected}
                directory = None
                try:
                    directory = os.open(entry.name, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC,
                                        dir_fd=root)
                    value = verified_source(directory)
                    if found is None:
                        found = value
                except Exception:
                    rejected += 1
                finally:
                    if directory is not None:
                        os.close(directory)
    finally:
        os.close(root)
    return found, {"status": "VERIFIED" if found is not None else "NO_VERIFIED_SOURCE",
                   "expectedSha256": EXPECTED_SHA256, "candidates": candidates, "rejected": rejected}


class Capture(io.StringIO):
    def write(self, value):
        if self.tell() + len(value) > 4096:
            raise DiagnosticError()
        return super().write(value)


@contextlib.contextmanager
def readonly_helper(value):
    if hashlib.sha256(value).hexdigest() != EXPECTED_SHA256:
        raise DiagnosticError()
    had_signal = hasattr(signal, "pidfd_send_signal")
    previous = getattr(signal, "pidfd_send_signal", None)
    argv = sys.argv
    try:
        # Both barriers are active before main. Compile exactly the admitted
        # bytes with a constant filename; never import/reopen the staged path.
        if had_signal:
            signal.pidfd_send_signal = deny_signal
        sys.argv = [HELPER_NAME]
        namespace = {"__name__": "pob_ci_verified_preview", "__file__": HELPER_NAME}
        exec(compile(value, HELPER_NAME, "exec", dont_inherit=True), namespace)
        namespace["terminate_opened"] = deny_signal
        yield namespace
    finally:
        sys.argv = argv
        if had_signal:
            signal.pidfd_send_signal = previous


def current_preview(value):
    if value is None:
        return {"currentPreviewFailure": {"class": "SourceUnavailable", "errno": None, "frames": []}}
    output, errors = Capture(), Capture()
    try:
        with contextlib.redirect_stdout(output), contextlib.redirect_stderr(errors), readonly_helper(value) as helper:
            helper["main"]()
        result = json.loads(output.getvalue())
        if errors.getvalue() or type(result) is not dict or \
                set(result) != {"result", "jobId", "revision", "targets", "changed"} or \
                result["result"] != "POB_CI_INCIDENT_PREVIEW" or result["jobId"] != JOB or \
                result["revision"] != REVISION or result["changed"] is not False:
            raise DiagnosticError()
        return {"currentPreviewResult": result}
    except DiagnosticTimeout:
        raise
    except BaseException as error:
        return {"currentPreviewFailure": failure(error)}


def process_stat(pid):
    raw = read_bounded("/proc/" + str(pid) + "/stat", 8192)
    fields = raw[raw.rfind(b")") + 2:].decode("ascii").split()
    if not raw.startswith(str(pid).encode() + b" (") or len(fields) < 20 or \
            not re.fullmatch(r"[RSDZTWtXxKWPI]", fields[0]) or \
            any(not re.fullmatch(r"[0-9]{1,20}", fields[index]) for index in (1, 2, 3, 19)):
        raise DiagnosticError()
    return {"state": fields[0], "parentPid": int(fields[1]), "processGroup": int(fields[2]),
            "session": int(fields[3]), "startTicks": fields[19]}


def process_status(pid):
    raw = read_bounded("/proc/" + str(pid) + "/status", 16384)
    # The exact original helper decodes all status bytes as ASCII before its
    # UID filter. Diagnose a non-ASCII foreign process name without printing it.
    text = raw.decode("ascii", errors="replace")
    values = dict(line.split(":", 1) for line in text.splitlines() if ":" in line)
    uids, nspid = values.get("Uid", "").split(), values.get("NSpid", "").split()
    state = values.get("State", "").strip().split()
    if len(uids) != 4 or not 1 <= len(nspid) <= 32 or not state or \
            not re.fullmatch(r"[RSDZTWtXxKWPI]", state[0]) or \
            any(not re.fullmatch(r"[0-9]{1,10}", value) for value in uids + nspid):
        raise DiagnosticError()
    name = values.get("Name", "").strip()
    return {"uids": [int(value) for value in uids], "nspid": [int(value) for value in nspid],
            "state": state[0], "statusAscii": raw.isascii(),
            "nameKind": name if name in ("node", "systemd", "(sd-pam)") else "OTHER"}


def argv_matches(pid):
    args = read_bounded("/proc/" + str(pid) + "/cmdline", 4096).split(b"\0")
    return len(args) == 7 and args[:3] == [b"/runtime/node", b"--max-old-space-size=256", WORKER] and \
        re.fullmatch(rb"net:\[[0-9]+\]", args[3]) is not None and args[4:] == [b"1001", b"--readonly-input", b""]


def namespace_read(pid, kind):
    value = os.readlink("/proc/" + str(pid) + "/ns/" + kind)
    if not re.fullmatch(re.escape(kind) + r":\[[0-9]{1,20}\]", value):
        raise DiagnosticError()
    return {"value": value}


def mount_rows(raw, selected):
    result = {}
    for line in raw.decode("utf-8", errors="replace").splitlines():
        fields = line.split()
        if len(fields) < 10 or fields[4] not in selected:
            continue
        separator = fields.index("-")
        if fields[4] in result or separator < 6 or separator + 2 >= len(fields) or \
                not re.fullmatch(r"[0-9]{1,10}:[0-9]{1,10}", fields[2]) or \
                not re.fullmatch(r"[A-Za-z0-9_.-]{1,32}", fields[separator + 1]):
            raise DiagnosticError()
        root = fields[3]
        result[fields[4]] = {"root": root if len(root) <= 384 and root.isascii() else None,
                             "rootStatus": "OBSERVED" if len(root) <= 384 and root.isascii() else "BOUNDED",
                             "dev": fields[2], "fstype": fields[separator + 1]}
    return result


def target_observation(pid, previous_start=None):
    if pid not in TARGETS:
        raise DiagnosticError()
    initial = observe(lambda: process_stat(pid))
    status = observe(lambda: process_status(pid))
    matching = observe(lambda: argv_matches(pid))
    result = {"pid": pid, "stat": initial, "status": status, "argvMatches": matching,
              "namespaces": {kind: observe(lambda kind=kind: namespace_read(pid, kind)) for kind in ("pid", "net")}}
    admitted = "startTicks" in initial and status.get("uids") == [UID] * 4 and \
        status.get("nspid") == [pid, 1] and matching is True and \
        (previous_start is None or previous_start == initial["startTicks"])
    roots = observe(lambda: mount_rows(read_bounded("/proc/" + str(pid) + "/mountinfo", 131072), {"/project", "/work"})) if admitted else None
    final = observe(lambda: process_stat(pid))
    stable = "startTicks" in initial and initial.get("startTicks") == final.get("startTicks")
    result["identityStable"] = stable
    result["identityMatched"] = admitted
    result["mounts"] = roots if admitted and stable else {"status": "REDACTED_IDENTITY_OR_REUSE"}
    return result


def census():
    rows, scanned, errors, non_ascii, truncated = [], 0, 0, 0, False
    with os.scandir("/proc") as entries:
        for entry in entries:
            scanned += 1
            if scanned > 4096:
                truncated = True
                break
            if not re.fullmatch(r"[0-9]{1,10}", entry.name):
                continue
            pid = int(entry.name)
            if pid == os.getpid():
                continue
            try:
                first = process_status(pid)
                if not first["statusAscii"]:
                    non_ascii += 1
                if UID not in first["uids"]:
                    continue
                detail = process_stat(pid)
                second = process_status(pid)
                final = process_stat(pid)
                if first != second or detail["startTicks"] != final["startTicks"]:
                    continue
                if len(rows) == 32:
                    truncated = True
                    break
                rows.append({"pid": pid, **first, **detail})
            except Exception:
                errors += 1
    return {"processes": sorted(rows, key=lambda row: row["pid"]), "truncated": truncated,
            "readFailures": errors, "nonAsciiStatusCount": non_ascii}


def metadata(item):
    kind = "REGULAR" if stat.S_ISREG(item.st_mode) else "DIRECTORY" if stat.S_ISDIR(item.st_mode) else "OTHER"
    return {"kind": kind, "uid": item.st_uid, "mode": format(stat.S_IMODE(item.st_mode), "04o"),
            "nlink": item.st_nlink, "size": item.st_size}


def private_metadata(home):
    parent = os.open(home, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC)
    try:
        root = os.open(".pob-ci", os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC, dir_fd=parent)
        try:
            return {"directory": metadata(os.fstat(root)),
                    **{name: observe(lambda name=name: metadata(os.stat(name, dir_fd=root, follow_symlinks=False)))
                       for name in ("run.lock", "last.log")}}
        finally:
            os.close(root)
    finally:
        os.close(parent)


def host_mounts():
    rows = mount_rows(read_bounded("/proc/self/mountinfo", 262144), {"/", "/tmp"})
    return {"/": rows.get("/", {"status": "MISSING"}),
            "/tmp": {"directMount": "/tmp" in rows,
                      **rows.get("/tmp", rows.get("/", {"status": "MISSING"}))}}


def collect(report, home):
    report["before"] = [target_observation(pid) for pid in TARGETS]
    report["uid1001Census"] = observe(census)
    report["privateStateMetadata"] = observe(lambda: private_metadata(home))
    report["hostMounts"] = observe(host_mounts)
    try:
        value, source = find_source()
        report["source"] = source
    except Exception as error:
        value = None
        report["source"] = {"status": "UNAVAILABLE", "error": failure(error)}
    report.update(current_preview(value))
    report["after"] = [target_observation(pid, prior["stat"].get("startTicks", "NOT_OBSERVED"))
                       for pid, prior in zip(TARGETS, report["before"])]


def encode_report(report):
    output = json.dumps(report, ensure_ascii=True, separators=(",", ":")) + "\n"
    if len(output.encode("ascii")) > MAX_OUTPUT:
        output = json.dumps({"schema": "POB_CI_INCIDENT_DIAGNOSTIC_V1", "jobId": JOB,
                             "changed": False, "diagnosticFailure": {"class": "OutputLimit", "errno": None, "frames": []}},
                            separators=(",", ":")) + "\n"
    return output


def main():
    report = {"schema": "POB_CI_INCIDENT_DIAGNOSTIC_V1", "jobId": JOB, "revision": REVISION,
              "mode": "READ_ONLY", "changed": False}
    previous = None
    try:
        if len(sys.argv) != 1 or sys.platform != "linux" or os.getuid() != UID or os.geteuid() != UID:
            raise DiagnosticError()
        account = pwd.getpwuid(UID)
        if account.pw_name != "pobrunner":
            raise DiagnosticError()
        previous = signal.signal(signal.SIGALRM, deadline)
        signal.alarm(15)
        collect(report, account.pw_dir)
    except (Exception, DiagnosticTimeout) as error:
        report["diagnosticFailure"] = failure(error)
    finally:
        if previous is not None:
            signal.alarm(0)
            signal.signal(signal.SIGALRM, previous)
    sys.stdout.write(encode_report(report))


if __name__ == "__main__":
    main()
