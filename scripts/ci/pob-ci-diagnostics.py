#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-only
"""Fixed read-only CI diagnostics. Install outside the candidate checkout.

No caller-selected path, command, PID or job; no locks, writes or signals.
A stable file observation is not proof of an idle runner or a stopped scope.
"""
import hashlib
import json
import os
import pathlib
import pwd
import re
import stat
import sys
import time

MAX_LOG = 64 * 1024 * 1024
MAX_REPLY = 32768
MAX_LINE = 4096
RECIPES = {"linux-offline", "linux-poe2-engine", "linux-poe2-public-campaign", "linux-poe2-public-endgame"}
KINDS = {"node": "NODE", "bwrap": "BWRAP", "timeout": "TIMEOUT", "systemd": "SYSTEMD",
         "(sd-pam)": "SD_PAM", "sshd": "SSHD", "sh": "SHELL", "bash": "SHELL",
         "python": "PYTHON", "python3": "PYTHON", "ps": "PS"}
SIGNALS = {"Disk quota exceeded": "DISK_QUOTA_EXCEEDED", "No space left on device": "NO_SPACE_LEFT",
           "CI_LOG_LIMIT": "CI_LOG_LIMIT"}
COUNTS = ("tests", "pass", "fail", "cancelled", "skipped", "todo")
SHA = r"[a-f0-9]{40}"


def clean_text(value, limit):
    text = value.decode("utf-8", "replace") if isinstance(value, bytes) else value
    text = "".join(char if char in "\n\t" or ord(char) >= 32 and not 127 <= ord(char) <= 159 else "?" for char in text)
    return text.encode("utf-8")[:limit].decode("utf-8", "ignore")


def snapshot(info):
    return (info.st_dev, info.st_ino, info.st_uid, info.st_mode, info.st_nlink,
            info.st_size, info.st_mtime_ns, info.st_ctime_ns)


def ordinary(path, uid, directory=False):
    info = path.lstat()
    valid_kind = stat.S_ISDIR(info.st_mode) if directory else stat.S_ISREG(info.st_mode)
    if not valid_kind or info.st_uid != uid or info.st_mode & 0o077 or not directory and info.st_nlink != 1:
        raise ValueError("PRIVATE_CI_STATE_REQUIRED")
    return info


def parents(path):
    for parent in (path, *path.parents):
        if not stat.S_ISDIR(parent.lstat().st_mode):
            raise ValueError("ORDINARY_PARENT_REQUIRED")


def empty_log(state, size=None):
    return {"state": state, "bytes": size, "sha256": None, "truncated": state in ("CHANGED", "TOO_LARGE"),
            "identity": {"source": "NONE", "revision": None, "recipe": None}, "unit": None,
            "failures": [], "signals": [], "tail": ""}


class LogSummary:
    def __init__(self):
        self.counts = {key: [] for key in (*COUNTS, "durationMs")}
        self.failures = []
        self.active = None
        self.signals = set()
        self.header = None
        self.markers = set()
        self.truncated = False
        self.line_count = 0

    def line(self, raw):
        self.line_count += 1
        line = clean_text(raw.rstrip(b"\r"), MAX_LINE)
        for needle, code in SIGNALS.items():
            if needle in line:
                self.signals.add(code)
        if self.line_count == 1:
            match = re.fullmatch(r"POB_CI_ATTEMPT_V1\t([^\t]+)\t(" + SHA + r")", line)
            if match and match[1] in RECIPES:
                self.header = {"source": "RUNNER_HEADER", "revision": match[2], "recipe": match[1]}
        marker = re.fullmatch(r"POB2_PUBLIC_(?:QUALIFICATION|ENDGAME)_REVISION (" + SHA + r") " + SHA + " " + SHA + " " + SHA, line)
        if marker and len(self.markers) < 2:
            self.markers.add(marker[1])
        count = re.fullmatch(r"# (tests|pass|fail|cancelled|skipped|todo) ([0-9]{1,7})", line)
        if count and len(self.counts[count[1]]) < 2:
            self.counts[count[1]].append(int(count[2]))
        duration = re.fullmatch(r"# duration_ms ([0-9]{1,8}(?:\.[0-9]{1,12})?)", line)
        if duration and len(self.counts["durationMs"]) < 2:
            self.counts["durationMs"].append(float(duration[1]))
        failed = re.match(r"^not ok ([0-9]{1,7}) - (.*)$", line)
        if failed:
            self.active = None
            if len(self.failures) < 8 and 0 < int(failed[1]) <= 1000000:
                self.active = {"index": int(failed[1]), "title": clean_text(failed[2], 512), "code": None, "details": ""}
                self.failures.append(self.active)
            else:
                self.truncated = True
        elif self.active is not None:
            if line.startswith("# Subtest:") or re.match(r"^(?:not )?ok [0-9]", line):
                self.active = None
            else:
                code = re.fullmatch(r"\s+code: ['\"]([A-Z][A-Z0-9_]{0,79})['\"]", line)
                if code:
                    self.active["code"] = code[1]
                full = self.active["details"] + line + "\n"
                self.active["details"] = clean_text(full, 1024)
                if full != self.active["details"]:
                    self.truncated = True
                if line.strip() == "...":
                    self.active = None

    def unit(self):
        if any(len(values) != 1 for values in self.counts.values()):
            return None
        result = {key: values[0] for key, values in self.counts.items()}
        if any(not 0 <= result[key] <= 1000000 for key in COUNTS) or not 0 <= result["durationMs"] <= 86400000:
            return None
        if result["tests"] != sum(result[key] for key in COUNTS if key != "tests"):
            return None
        return result

    def identity(self):
        if self.header is not None:
            return self.header
        if len(self.markers) == 1:
            return {"source": "PUBLIC_MARKER", "revision": next(iter(self.markers)), "recipe": None}
        return {"source": "NONE", "revision": None, "recipe": None}


def read_log(path, uid):
    fd = None
    try:
        before = ordinary(path, uid)
        if before.st_size > MAX_LOG:
            return empty_log("TOO_LARGE", before.st_size)
        fd = os.open(path, os.O_RDONLY | os.O_CLOEXEC | os.O_NOFOLLOW | os.O_NONBLOCK)
        opened = os.fstat(fd)
        if snapshot(before) != snapshot(opened):
            return empty_log("CHANGED", before.st_size)
        digest = hashlib.sha256()
        summary = LogSummary()
        count, pending, tail, dropping = 0, b"", b"", False
        while True:
            chunk = os.read(fd, 65536)
            if not chunk:
                break
            count += len(chunk)
            if count > MAX_LOG:
                return empty_log("TOO_LARGE", count)
            digest.update(chunk)
            tail = (tail + chunk)[-8192:]
            for index, part in enumerate(chunk.split(b"\n")):
                if index:
                    summary.line(pending)
                    pending, dropping = b"", False
                if not dropping:
                    pending += part
                    if len(pending) > MAX_LINE:
                        pending, dropping = pending[:MAX_LINE], True
                        summary.truncated = True
        if pending or dropping:
            summary.line(pending)
        after = os.fstat(fd)
        try:
            named = ordinary(path, uid)
        except (OSError, ValueError):
            return empty_log("CHANGED", count)
        if count != before.st_size or snapshot(opened) != snapshot(after) or snapshot(after) != snapshot(named):
            return empty_log("CHANGED", count)
        return {"state": "OBSERVED", "bytes": count, "sha256": digest.hexdigest(),
                "truncated": summary.truncated or count > len(tail), "identity": summary.identity(),
                "unit": summary.unit(), "failures": summary.failures, "signals": sorted(summary.signals),
                "tail": clean_text(tail, 8192)}
    except FileNotFoundError:
        return empty_log("MISSING")
    except (OSError, ValueError):
        return empty_log("UNAVAILABLE")
    finally:
        if fd is not None:
            os.close(fd)


def read_proc(path, limit=16384):
    with path.open("rb") as handle:
        data = handle.read(limit + 1)
    if len(data) > limit:
        raise ValueError("PROC_LIMIT")
    return data.decode("ascii", "strict")


def proc_stat(path):
    raw = read_proc(path)
    fields = raw[raw.rfind(")") + 2:].split()
    if len(fields) < 20 or len(fields[0]) != 1 or fields[0] not in "RSDZTtXxKWPI" or not re.fullmatch(r"[0-9]{1,24}", fields[19]):
        raise ValueError("PROC_INVALID")
    values = [int(value) for value in fields[1:4]]
    if any(value < 0 or value > 2147483647 for value in values):
        raise ValueError("PROC_INVALID")
    return {"state": fields[0], "ppid": values[0], "pgid": values[1], "sid": values[2], "startTicks": fields[19]}


def process_inventory(uid, root=pathlib.Path("/proc")):
    result = {"complete": True, "truncated": False, "readFailures": 0, "rows": []}
    count = 0
    try:
        with os.scandir(root) as entries:
            for entry in entries:
                if not entry.name.isascii() or not entry.name.isdecimal():
                    continue
                count += 1
                if count > 32768:
                    result["truncated"] = True
                    break
                pid = int(entry.name)
                if not 0 < pid <= 2147483647:
                    continue
                try:
                    base = root / entry.name
                    status = read_proc(base / "status")
                    fields = dict(line.split(":", 1) for line in status.splitlines() if ":" in line)
                    uids = [int(value) for value in fields.get("Uid", "").split()]
                    if len(uids) != 4:
                        raise ValueError("PROC_UID_INVALID")
                    if uid not in uids:
                        continue
                    first = proc_stat(base / "stat")
                    nspid = [int(value) for value in fields.get("NSpid", "").split()]
                    if len(nspid) > 16 or any(not 0 < value <= 2147483647 for value in nspid):
                        raise ValueError("PROC_NSPID_INVALID")
                    after = proc_stat(base / "stat")
                    if first["startTicks"] != after["startTicks"]:
                        raise ValueError("PROC_IDENTITY_CHANGED")
                    kind = KINDS.get(fields.get("Name", "").strip(), "OTHER")
                    if len(result["rows"]) >= 32:
                        result["truncated"] = True
                        break
                    result["rows"].append({"pid": pid, **after, "nspid": nspid, "kind": kind})
                except OSError as error:
                    if error.errno not in (2, 3):
                        result["readFailures"] += 1
                except (ValueError, UnicodeError):
                    result["readFailures"] += 1
    except OSError:
        result["readFailures"] += 1
    result["readFailures"] = min(result["readFailures"], 32768)
    result["rows"].sort(key=lambda row: row["pid"])
    result["complete"] = not result["truncated"] and result["readFailures"] == 0
    return result


def storage(path):
    try:
        data = os.statvfs(path)
        result = {"totalBytes": data.f_blocks * data.f_frsize,
                  "availableBytes": data.f_bavail * data.f_frsize, "freeInodes": data.f_favail}
        if any(not 0 <= value <= 9007199254740991 for value in result.values()):
            return None
        return result
    except OSError:
        return None


def report():
    result = {"schema": "POB_CI_DIAGNOSTICS_V1", "status": "UNAVAILABLE", "reason": "CI_DIAGNOSTICS_UNAVAILABLE",
              "scope": "CURRENT_GUEST_SNAPSHOT", "jobCorrelation": "NOT_ATTESTED", "attestation": "DIAGNOSTIC_ONLY",
              "observedUtcMs": time.time_ns() // 1000000, "log": None, "processes": None, "storage": None}
    try:
        if len(sys.argv) != 1:
            return result
        uid = os.getuid()
        owner = pwd.getpwuid(uid)
        if uid == 0 or owner.pw_name != "pobrunner":
            return result
        state = pathlib.Path(owner.pw_dir) / ".pob-ci"
        parents(state)
        before = ordinary(state, uid, True)
        log = read_log(state / "last.log", uid)
        after = ordinary(state, uid, True)
        if (before.st_dev, before.st_ino) != (after.st_dev, after.st_ino):
            return result
        result.update(status="OK", reason=None, log=log, processes=process_inventory(uid),
                      storage={"tmp": storage(pathlib.Path("/tmp")), "state": storage(state), "quota": "NOT_MEASURED"})
    except (OSError, ValueError, KeyError):
        pass
    return result


def encode(result):
    raw = json.dumps(result, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    if len(raw) + 1 > MAX_REPLY:
        # Keep numeric/process observations and explicit truncation; never
        # produce an oversized partial JSON document or silently omit a scope.
        result["log"]["tail"] = ""
        result["log"]["truncated"] = True
        for failure in result["log"]["failures"]:
            failure["details"] = ""
        raw = json.dumps(result, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    if len(raw) + 1 > MAX_REPLY:
        raise ValueError("DIAGNOSTIC_REPLY_LIMIT")
    return raw + b"\n"


if __name__ == "__main__":
    sys.stdout.buffer.write(encode(report()))
