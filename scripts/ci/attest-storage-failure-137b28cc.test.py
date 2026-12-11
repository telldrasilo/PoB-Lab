# SPDX-License-Identifier: GPL-3.0-only
# Synthetic log/proc fixtures and real private temporary files/locks only.
# No owner VM, CI database, process stop or recovery apply is used.
import ast
from contextlib import contextmanager
import errno
import fcntl
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import shutil
import stat
import subprocess
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

SOURCE = Path(__file__).with_name("attest-storage-failure-137b28cc.py")
spec = importlib.util.spec_from_file_location("storage_attestation", SOURCE)
incident = importlib.util.module_from_spec(spec)
spec.loader.exec_module(incident)
BOOT = b"12345678-1234-5678-9abc-123456789abc\n"
MARKER = b"POB2_PUBLIC_QUALIFICATION_REVISION 515097ea77c55b8172e2ce7e380e93ef519f407f " \
         b"7d6f530cbdab20389ff8bc6ba97a37ac27f74e41 2460b3ff93a1c955de3d62cfc825de7d68dc272e " \
         b"1bb70d45208d4033dcc75efee968be70534dd3ab\n"


def log_bytes():
    return (b"TAP version 13\n# Synthetic test log\n1..410\n# tests 410\n# suites 0\n# pass 410\n"
            b"# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n# duration_ms 6833.1849\n"
            b"R1 offline backend: bwrap\nLuaJIT build complete\n" + MARKER +
            b"tar: runtime/libwebpdecoder.dll: Cannot write: Disk quota exceeded\n"
            b"tar: runtime/lua/xml.lua: Cannot wr")


def process(pid, name, start, ppid=1, pgid=None, sid=None, uid=1001):
    group = pid if pgid is None else pgid
    session = pid if sid is None else sid
    name = name.encode() if isinstance(name, str) else name
    values = [b"S", str(ppid).encode(), str(group).encode(), str(session).encode()] + [b"0"] * 15 + [str(start).encode()]
    prefix = "/proc/" + str(pid)
    return {prefix + "/status": b"Name:\t" + name + b"\nUid:\t" + b"\t".join([str(uid).encode()] * 4) +
            b"\nNSpid:\t" + str(pid).encode() + b"\n",
            prefix + "/stat": str(pid).encode() + b" (" + name + b") " + b" ".join(values)}


class Scan:
    def __init__(self, names):
        self.names = names

    def __enter__(self):
        return iter(SimpleNamespace(name=str(name)) for name in self.names)

    def __exit__(self, *_args):
        pass


class StorageAttestation(unittest.TestCase):
    def proc_fixture(self):
        return {**process(200, "python3", 3000), **process(100, "systemd", 1000),
                **process(101, "(sd-pam)", 1001, ppid=100, pgid=100, sid=100),
                **process(777, b"foreign-\xff", 2000, uid=0)}

    def scan(self, values, names=(100, 101, 200, 777), read=None, gone=True):
        def fetch(path, maximum):
            value = values[path]
            self.assertLessEqual(len(value), maximum)
            return value
        with patch.object(incident.os, "getpid", return_value=200), \
                patch.object(incident.os, "scandir", return_value=Scan(names)), \
                patch.object(incident, "read_bounded", side_effect=read or fetch), \
                patch.object(incident, "inspect_systemd", return_value=(1, 22)) as service, \
                patch.object(incident, "gone", return_value=gone):
            result = incident.census()
            if 100 in names:
                service.assert_called_once()
            return result

    @contextmanager
    def private_state(self):
        with tempfile.TemporaryDirectory(prefix="pob-storage-attestation-") as name:
            home = Path(name)
            state = home / ".pob-ci"
            state.mkdir(mode=0o700)
            (state / "run.lock").write_bytes(b"")
            (state / "last.log").write_bytes(log_bytes())
            for path in state.iterdir():
                path.chmod(0o600)
            # The fixture is owned by this test user, not the real pobrunner.
            # Production has only the hardcoded UID1001 and no override CLI.
            with patch.object(incident, "UID", os.getuid()), \
                    patch.object(incident.pwd, "getpwuid", return_value=SimpleNamespace(pw_name="pobrunner", pw_dir=str(home))), \
                    patch.object(incident.sys, "argv", [str(SOURCE)]), \
                    patch.object(incident, "read_bounded", return_value=BOOT), \
                    patch.object(incident.time, "time", return_value=(incident.FINISHED + 60000) / 1000):
                yield state

    def test_exact_log_counts_pins_and_storage_error_after_marker(self):
        observed = incident.verify_log(log_bytes())
        self.assertEqual(observed, {"unit": {"tests": 410, "suites": 0, "pass": 410, "fail": 0,
                                             "cancelled": 0, "skipped": 0, "todo": 0},
                                    "storageFailure": "EDQUOT", "completionEvidence": "ABSENT_FROM_LOG"})
        self.assertNotIn("fixtureCompletions", observed)
        self.assertEqual(incident.verify_log(log_bytes().replace(b"\n", b"\r\n")), observed)

    def test_wrong_ambiguous_completed_or_incomplete_logs_refuse(self):
        original = log_bytes()
        cases = [original.replace(b"515097ea", b"615097ea"), original.replace(b"7d6f530c", b"8d6f530c"),
                 original + b"\n" + MARKER, original.replace(b"1..410", b"1..409"), original + b"\n# tests 410\n",
                 original.replace(b"# pass 410", b"# pass 409"), original.replace(b"# fail 0", b"# fail 1"),
                 original.replace(b"# cancelled 0", b"# cancelled 1"), original.replace(b"# skipped 0", b"# skipped 1"),
                 original.replace(b"# todo 0", b"# todo 1"), original.replace(b"# suites 0", b"# suites 1"),
                 original.replace(b"Disk quota exceeded", b"No space left on device"),
                 original.replace(MARKER, b"") + MARKER, b"not ok 1 - failure\n" + original,
                 b"tar: runtime/example.dll: Cannot write: Disk quota exceeded\n" + original,
                 original + b'\n{"result":"POB2_PUBLIC_CAMPAIGN_RECEIPT_V1"}\n',
                 original + b"\nPOB2_PUBLIC_CAMPAIGN_QUALIFICATION_PASS_PARTIAL\n",
                 original + b"\nPOB2_PUBLIC_CASE_FAILED oracle25\n", b"", b"x" * (incident.MAX_LOG + 1)]
        for value in cases:
            with self.subTest(length=len(value)), self.assertRaises(incident.Refused):
                incident.verify_log(value)

    def test_complete_census_uses_service_family_and_ignores_foreign_non_ascii_name(self):
        observed = self.scan(self.proc_fixture())
        self.assertEqual(set(observed), {100, 101, 200})
        self.assertEqual(observed[101]["ppid"], 100)
        self.assertEqual(self.scan(process(200, "python3", 3000), names=(200,)).keys(), {200})

    def test_same_uid_calculation_spoofed_pam_mixed_identity_and_scan_limit_refuse(self):
        base = self.proc_fixture()
        changes = [process(101, "node", 1001, ppid=100, pgid=100, sid=100),
                   process(101, "(sd-pam)", 1001, ppid=99, pgid=100, sid=100),
                   process(101, "(sd-pam)", 1001, ppid=100, pgid=101, sid=100),
                   process(101, "(sd-pam)", 1001, ppid=100, pgid=100, sid=101),
                   process(101, "(sd-pam)", 999, ppid=100, pgid=100, sid=100),
                   process(101, "(sd-pam)", 3001, ppid=100, pgid=100, sid=100)]
        mixed = dict(base)
        mixed["/proc/101/status"] = mixed["/proc/101/status"].replace(b"Uid:\t1001", b"Uid:\t0")
        for candidate in [{**base, **change} for change in changes] + [mixed]:
            with self.assertRaises(incident.Refused):
                self.scan(candidate)
        with self.assertRaises(incident.Refused):
            self.scan(base, names=(101, 200, 777))
        with patch.object(incident, "MAX_PROCESSES", 2), self.assertRaises(incident.Refused):
            self.scan(base)

    def test_process_errors_and_pid_reuse_refuse_except_confirmed_disappearance(self):
        base = self.proc_fixture()
        for number, disappeared, accepted in [(errno.ENOENT, True, True), (errno.ESRCH, True, True),
                                              (errno.ENOENT, False, False), (errno.EACCES, True, False)]:
            def read(path, _maximum):
                if path == "/proc/888/status":
                    raise OSError(number, "PRIVATE_PATH_OR_MESSAGE")
                return base[path]
            if accepted:
                self.assertEqual(set(self.scan(base, names=(100, 101, 200, 777, 888), read=read, gone=disappeared)), {100, 101, 200})
            else:
                with self.assertRaises(OSError):
                    self.scan(base, names=(100, 101, 200, 777, 888), read=read, gone=disappeared)
        reads = 0
        def reused(path, _maximum):
            nonlocal reads
            if path == "/proc/200/stat":
                reads += 1
                if reads == 2:
                    return process(200, "python3", 9999)[path]
            return base[path]
        with self.assertRaises(incident.Refused):
            self.scan(base, read=reused)

    def test_user_manager_requires_exact_root_owned_executable_and_session(self):
        file = SimpleNamespace(st_dev=1, st_ino=22, st_uid=0, st_gid=0, st_mode=stat.S_IFREG | 0o755,
                               st_nlink=1, st_size=100, st_mtime_ns=1, st_ctime_ns=1)
        directory = SimpleNamespace(**{**vars(file), "st_mode": stat.S_IFDIR | 0o755})
        row = {"ppid": 1, "pgid": 100, "sid": 100, "startTicks": 1000}
        target = "/usr/lib/systemd/systemd"
        def run(changed=None, args=None, other_row=None, unreadable=False):
            def info(path):
                if unreadable and path == "/proc/100/exe":
                    raise PermissionError(errno.EACCES, "PRIVATE")
                if path == target:
                    return changed or file
                return file if path == "/proc/100/exe" else directory
            with patch.object(incident, "read_bounded", return_value=args or target.encode() + b"\0--user\0"), \
                    patch.object(incident.os.path, "realpath", side_effect=lambda value: value), \
                    patch.object(incident.os, "readlink", return_value=target), patch.object(incident.os, "stat", side_effect=info):
                return incident.inspect_systemd(100, other_row or row)
        self.assertEqual(run(), (1, 22))
        for changes in [{"st_uid": 1001}, {"st_mode": stat.S_IFREG | 0o777}, {"st_ino": 99}]:
            with self.assertRaises(incident.Refused):
                run(changed=SimpleNamespace(**{**vars(file), **changes}))
        for args in [b"systemd\0--user\0", target.encode() + b"\0--user\0extra\0"]:
            with self.assertRaises(incident.Refused):
                run(args=args)
        with self.assertRaises(incident.Refused):
            run(other_row={**row, "ppid": 9})
        with self.assertRaises(PermissionError):
            run(unreadable=True)

    def test_attestation_holds_real_existing_lock_through_output_and_changes_no_files(self):
        with self.private_state() as state:
            before = {path.name: (path.read_bytes(), incident.snapshot(path.stat())) for path in state.iterdir()}
            def output(receipt):
                with (state / "run.lock").open("rb") as second:
                    with self.assertRaises(BlockingIOError):
                        fcntl.flock(second, fcntl.LOCK_EX | fcntl.LOCK_NB)
                self.assertEqual(receipt["logSha256"], hashlib.sha256(log_bytes()).hexdigest())
                self.assertEqual(receipt["method"], "READ_ONLY")
            with patch.object(incident, "census", return_value={200: {"startTicks": 3000}}) as census, \
                    patch.object(incident, "emit", side_effect=output) as emit, patch.object(incident.os, "kill") as kill:
                incident.attest()
                self.assertEqual(census.call_count, 2)
                emit.assert_called_once()
                kill.assert_not_called()
            after = {path.name: (path.read_bytes(), incident.snapshot(path.stat())) for path in state.iterdir()}
            self.assertEqual(before, after)
            with (state / "run.lock").open("rb") as released:
                fcntl.flock(released, fcntl.LOCK_EX | fcntl.LOCK_NB)

    def test_busy_lock_missing_files_changed_log_and_changed_census_emit_no_receipt(self):
        with self.private_state() as state, patch.object(incident, "emit") as emit:
            with (state / "run.lock").open("rb") as held:
                fcntl.flock(held, fcntl.LOCK_EX | fcntl.LOCK_NB)
                with self.assertRaises(BlockingIOError):
                    incident.attest()
            with patch.object(incident, "census", side_effect=[{200: 1}, {200: 2}]), self.assertRaises(incident.Refused):
                incident.attest()
            def change_log():
                (state / "last.log").write_bytes(log_bytes() + b"changed")
                return {200: 1}
            with patch.object(incident, "census", side_effect=change_log), self.assertRaises(incident.Refused):
                incident.attest()
            (state / "run.lock").unlink()
            with self.assertRaises(FileNotFoundError):
                incident.attest()
            self.assertFalse((state / "run.lock").exists())
            emit.assert_not_called()

    def test_no_signal_or_mutation_facility_and_no_approved_mode(self):
        tree = ast.parse(SOURCE.read_text())
        forbidden = {"kill", "killpg", "pidfd_send_signal", "unlink", "remove", "rmdir", "rename",
                     "replace", "write", "system", "Popen", "execv", "execve"}
        for node in ast.walk(tree):
            if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute):
                # stdout.write is the single bounded receipt output, not disk I/O.
                if node.func.attr == "write" and isinstance(node.func.value, ast.Attribute) and node.func.value.attr == "stdout":
                    continue
                self.assertNotIn(node.func.attr, forbidden)
        with patch.object(incident.sys, "argv", [str(SOURCE), "--approved-stop"]), \
                patch.object(incident, "emit") as emit, patch.object(incident.os, "kill") as kill:
            with self.assertRaises(incident.Refused):
                incident.attest()
            emit.assert_not_called()
            kill.assert_not_called()
        self.assertFalse(issubclass(incident.Deadline, Exception))
        detail = incident.failure_detail(PermissionError(errno.EACCES, "PRIVATE_ERROR", "/PRIVATE_PATH"))
        self.assertNotIn("PRIVATE", json.dumps(detail))
        self.assertEqual(detail["errno"], errno.EACCES)

    def test_python_compact_receipt_matches_actual_javascript_validator(self):
        raw_log = log_bytes()
        now = 1796845405279
        receipt = incident.make_receipt(raw_log, incident.verify_log(raw_log), BOOT.decode().strip(), now)
        wire = json.dumps(receipt, ensure_ascii=True, separators=(",", ":")) + "\n"
        cli = SOURCE.with_name("recover-storage-failure-137b28cc.mjs")
        code = "import {readFileSync} from 'node:fs';import {pathToFileURL} from 'node:url';" \
               "const {validateStorageReceipt}=await import(pathToFileURL(process.argv[2]));" \
               "const r=validateStorageReceipt(readFileSync(0,'utf8'),Number(process.argv[3]));" \
               "console.log(JSON.stringify({schema:r.schema,uid:r.uid}));"
        result = subprocess.run([shutil.which("node"), "--no-warnings", "--input-type=module", "-e", code,
                                 "synthetic-fixture", str(cli.resolve()), str(now)], input=wire, text=True,
                                capture_output=True, timeout=5, env={"PATH": os.environ["PATH"]})
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads(result.stdout), {"schema": "POB_CI_STORAGE_FAILURE_IDLE_V1", "uid": 1001})


if __name__ == "__main__":
    unittest.main()
