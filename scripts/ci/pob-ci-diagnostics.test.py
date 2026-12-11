# SPDX-License-Identifier: GPL-3.0-only
import copy
import errno
import fcntl
import hashlib
import importlib.util
import json
import os
import pathlib
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("ci_diagnostics", pathlib.Path(__file__).with_name("pob-ci-diagnostics.py"))
diagnostics = importlib.util.module_from_spec(spec)
spec.loader.exec_module(diagnostics)
SHA = "a" * 40
PIN = "b" * 40


class ReadOnlyDiagnostics(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="pob-diagnostic-test-")
        self.root = pathlib.Path(self.temp.name)
        self.log = self.root / "last.log"
        self.uid = os.getuid()

    def tearDown(self):
        self.temp.cleanup()

    def write(self, data):
        self.log.write_bytes(data if isinstance(data, bytes) else data.encode())
        self.log.chmod(0o600)

    def test_full_hash_tap_failure_and_storage_signals_are_observational(self):
        source = ("POB_CI_ATTEMPT_V1\tlinux-poe2-public-campaign\t" + SHA + "\n"
                  "not ok 45 - guardian sees a disappearing task\n  ---\n  error: 'ESRCH: no such process, read'\n"
                  "  code: 'ESRCH'\n  ...\n# tests 410\n# pass 409\n# fail 1\n# cancelled 0\n# skipped 0\n# todo 0\n"
                  "# duration_ms 6723.2964\ntar: runtime/example.dll: Cannot write: Disk quota exceeded\n")
        self.write(source)
        before = self.log.stat()
        result = diagnostics.read_log(self.log, self.uid)
        self.assertEqual(result["state"], "OBSERVED")
        self.assertEqual(result["sha256"], hashlib.sha256(source.encode()).hexdigest())
        self.assertEqual(result["bytes"], len(source.encode()))
        self.assertEqual(result["unit"], {"tests": 410, "pass": 409, "fail": 1, "cancelled": 0,
                                        "skipped": 0, "todo": 0, "durationMs": 6723.2964})
        self.assertEqual(result["failures"][0]["code"], "ESRCH")
        self.assertEqual(result["signals"], ["DISK_QUOTA_EXCEEDED"])
        self.assertEqual(result["identity"], {"source": "RUNNER_HEADER", "recipe": "linux-poe2-public-campaign", "revision": SHA})
        self.assertEqual(diagnostics.snapshot(before), diagnostics.snapshot(self.log.stat()))
        self.assertEqual(self.log.read_text(), source)

    def test_legacy_marker_is_not_a_job_or_runner_attestation(self):
        self.write("POB2_PUBLIC_QUALIFICATION_REVISION " + " ".join([SHA, PIN, PIN, PIN]) + "\n")
        result = diagnostics.read_log(self.log, self.uid)
        self.assertEqual(result["identity"], {"source": "PUBLIC_MARKER", "revision": SHA, "recipe": None})
        self.assertIsNone(result["unit"])
        with self.log.open("a") as handle:
            handle.write("POB2_PUBLIC_QUALIFICATION_REVISION " + " ".join([PIN, PIN, PIN, PIN]) + "\n")
        self.assertEqual(diagnostics.read_log(self.log, self.uid)["identity"]["source"], "NONE")

    def test_logs_are_read_without_acquiring_or_releasing_runner_lock(self):
        self.write("ordinary CI output\n")
        lock = self.root / "run.lock"
        lock.touch(mode=0o600)
        with lock.open("rb") as holder:
            fcntl.flock(holder, fcntl.LOCK_EX | fcntl.LOCK_NB)
            with patch.object(diagnostics.os, "open", wraps=os.open) as opened:
                result = diagnostics.read_log(self.log, self.uid)
            self.assertEqual(result["state"], "OBSERVED")
            self.assertEqual(len(opened.call_args_list), 1)
            self.assertEqual(opened.call_args[0][0], self.log)
            with lock.open("rb") as observer:
                with self.assertRaises(BlockingIOError):
                    fcntl.flock(observer, fcntl.LOCK_EX | fcntl.LOCK_NB)

    def test_file_replacement_or_concurrent_write_withholds_all_log_derivatives(self):
        for mode in ("replace", "rewrite"):
            self.write("# tests 1\n# pass 1\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n# duration_ms 1\n")
            original = os.read
            changed = False

            def read(fd, size):
                nonlocal changed
                data = original(fd, size)
                if not changed:
                    changed = True
                    if mode == "replace":
                        replacement = self.root / "replacement"
                        replacement.write_text("different log\n")
                        replacement.chmod(0o600)
                        replacement.replace(self.log)
                    else:
                        with self.log.open("a") as handle:
                            handle.write("changed\n")
                return data

            with patch.object(diagnostics.os, "read", side_effect=read):
                result = diagnostics.read_log(self.log, self.uid)
            self.assertEqual(result["state"], "CHANGED")
            self.assertIsNone(result["sha256"])
            self.assertIsNone(result["unit"])
            self.assertEqual(result["tail"], "")
            self.assertEqual(result["failures"], [])
            self.assertEqual(result["signals"], [])
            self.assertEqual(result["identity"]["source"], "NONE")

    def test_fifo_replacement_between_stat_and_open_never_blocks(self):
        self.write("original ordinary file\n")
        original = os.open

        def substituted(path, flags):
            self.assertTrue(flags & os.O_NONBLOCK)
            self.log.unlink()
            os.mkfifo(self.log, 0o600)
            return original(path, flags)

        with patch.object(diagnostics.os, "open", side_effect=substituted):
            result = diagnostics.read_log(self.log, self.uid)
        self.assertEqual(result["state"], "CHANGED")
        self.assertEqual(result["tail"], "")

    def test_missing_linked_nonprivate_oversized_logs_are_explicit_unknowns(self):
        self.assertEqual(diagnostics.read_log(self.log, self.uid)["state"], "MISSING")
        self.write("log\n")
        alias = self.root / "alias"
        os.link(self.log, alias)
        self.assertEqual(diagnostics.read_log(self.log, self.uid)["state"], "UNAVAILABLE")
        alias.unlink()
        self.log.chmod(0o644)
        self.assertEqual(diagnostics.read_log(self.log, self.uid)["state"], "UNAVAILABLE")
        self.log.chmod(0o600)
        self.log.rename(alias)
        self.log.symlink_to(alias)
        self.assertEqual(diagnostics.read_log(self.log, self.uid)["state"], "UNAVAILABLE")
        self.log.unlink()
        alias.rename(self.log)
        with patch.object(diagnostics, "MAX_LOG", 2):
            result = diagnostics.read_log(self.log, self.uid)
        self.assertEqual(result["state"], "TOO_LARGE")
        self.assertTrue(result["truncated"])
        self.assertIsNone(result["sha256"])

    def test_output_limits_keep_full_digest_and_do_not_turn_missing_counts_into_zero(self):
        source = b"x" * 140000 + b"\n# tests 0\n\x1b[31mNo space left on device\n"
        self.write(source)
        result = diagnostics.read_log(self.log, self.uid)
        self.assertEqual(result["sha256"], hashlib.sha256(source).hexdigest())
        self.assertTrue(result["truncated"])
        self.assertIsNone(result["unit"])
        self.assertEqual(result["signals"], ["NO_SPACE_LEFT"])
        self.assertLessEqual(len(result["tail"].encode()), 8192)
        self.assertNotIn("\x1b", result["tail"])

    def proc(self, pid, uid=None, name="node", nspid=None):
        directory = self.root / str(pid)
        directory.mkdir()
        value = self.uid if uid is None else uid
        namespace = [pid, 1] if nspid is None else nspid
        directory.joinpath("status").write_text("Name:\t" + name + "\nUid:\t" + "\t".join([str(value)] * 4) + "\nNSpid:\t" + "\t".join(map(str, namespace)) + "\n")
        fields = ["S", "1", str(pid), str(pid)] + ["0"] * 15 + ["12345"]
        directory.joinpath("stat").write_text(str(pid) + " (private process title) " + " ".join(fields))
        return directory

    def test_process_inventory_is_uid_scoped_and_does_not_return_names_or_argv(self):
        self.proc(11)
        self.proc(12, name="PRIVATE_PROCESS_SENTINEL", nspid=[])
        self.proc(13, uid=self.uid + 1)
        result = diagnostics.process_inventory(self.uid, self.root)
        self.assertTrue(result["complete"])
        self.assertEqual([row["pid"] for row in result["rows"]], [11, 12])
        self.assertEqual([row["kind"] for row in result["rows"]], ["NODE", "OTHER"])
        self.assertEqual(result["rows"][1]["nspid"], [])
        self.assertNotIn("PRIVATE_PROCESS_SENTINEL", json.dumps(result))
        self.assertNotIn("private process title", json.dumps(result))
        self.assertNotIn("scopeStopped", json.dumps(result))

    def test_process_limits_errors_and_disappearance_are_not_cleanup_proof(self):
        for pid in range(1, 35):
            self.proc(pid)
        result = diagnostics.process_inventory(self.uid, self.root)
        self.assertFalse(result["complete"])
        self.assertTrue(result["truncated"])
        self.assertEqual(len(result["rows"]), 32)
        with patch.object(diagnostics, "read_proc", side_effect=PermissionError(errno.EACCES, "private")):
            refused = diagnostics.process_inventory(self.uid, self.root)
        self.assertFalse(refused["complete"])
        self.assertGreater(refused["readFailures"], 0)
        with patch.object(diagnostics, "read_proc", side_effect=ProcessLookupError(errno.ESRCH, "gone")):
            gone = diagnostics.process_inventory(self.uid, self.root)
        self.assertEqual(gone["rows"], [])
        self.assertNotIn("scopeStopped", gone)

    def test_storage_reads_are_not_user_quota_measurements(self):
        value = diagnostics.storage(self.root)
        self.assertEqual(set(value), {"totalBytes", "availableBytes", "freeInodes"})
        self.assertGreater(value["totalBytes"], 0)
        self.assertLessEqual(value["availableBytes"], value["totalBytes"])

    def test_command_accepts_no_arguments_and_never_changes_state(self):
        with patch.object(diagnostics.sys, "argv", ["helper", "unexpected"]), patch.object(diagnostics.os, "getuid", side_effect=AssertionError("no system read")):
            result = diagnostics.report()
        self.assertEqual(result["status"], "UNAVAILABLE")
        self.assertIsNone(result["log"])
        self.assertEqual(result["jobCorrelation"], "NOT_ATTESTED")
        self.assertEqual(result["attestation"], "DIAGNOSTIC_ONLY")
        self.assertLessEqual(len(diagnostics.encode(result)), diagnostics.MAX_REPLY)

    def test_worst_case_escaped_output_is_bounded_json_with_explicit_excerpt_truncation(self):
        base = diagnostics.report()
        base.update(status="OK", reason=None, log=diagnostics.empty_log("OBSERVED"), processes={"complete": True, "truncated": False, "readFailures": 0, "rows": []})
        base["log"]["tail"] = "\t" * 8192
        base["log"]["failures"] = [{"index": n + 1, "title": "title", "code": None, "details": "\t" * 1024} for n in range(8)]
        raw = diagnostics.encode(copy.deepcopy(base))
        self.assertLessEqual(len(raw), diagnostics.MAX_REPLY)
        decoded = json.loads(raw)
        self.assertTrue(decoded["log"]["truncated"])
        self.assertEqual(decoded["log"]["tail"], "")


if __name__ == "__main__":
    unittest.main()
