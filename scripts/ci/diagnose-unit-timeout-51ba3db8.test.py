# SPDX-License-Identifier: GPL-3.0-only
# Local read-only diagnostic tests. No owner VM, process signals or live state.
import argparse
import contextlib
import errno
import importlib.util
import io
import json
import os
from pathlib import Path
import signal
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

path = Path(__file__).with_name("diagnose-unit-timeout-51ba3db8.py")
spec = importlib.util.spec_from_file_location("diagnostic", path)
diagnostic = importlib.util.module_from_spec(spec)
spec.loader.exec_module(diagnostic)
SOURCE = Path(__file__).with_name("stop-unit-timeout-51ba3db8.py").read_bytes()


def process_fixture(pid=131299, started="987654", uid=1001, name=b"node"):
    prefix = "/proc/" + str(pid)
    fields = ["S", "1", str(pid), str(pid)] + ["0"] * 15 + [started]
    return {
        prefix + "/stat": str(pid).encode() + b" (" + name + b") " + " ".join(fields).encode(),
        prefix + "/status": b"Name:\t" + name + (f"\nUid:\t{uid}\t{uid}\t{uid}\t{uid}\nNSpid:\t{pid}\t1\nState:\tS (sleeping)\n").encode(),
        prefix + "/cmdline": b"\0".join([b"/runtime/node", b"--max-old-space-size=256", diagnostic.WORKER,
                                          b"net:[12345]", b"1001", b"--readonly-input", b""]),
        prefix + "/mountinfo": b"21 1 8:2 /private-test-root/code /project ro - ext4 /dev/root ro\n"
                               b"22 1 8:2 /private-test-root/snapshot /work ro - ext4 /dev/root ro\n",
    }


@contextlib.contextmanager
def entries(values):
    yield iter(SimpleNamespace(name=str(value)) for value in values)


class ReadonlyDiagnostic(unittest.TestCase):
    def test_source_discovery_admits_only_exact_regular_nofollow_bytes(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for name in ("good", "wrong", "link"):
                (root / ("pob-ci-approved-" + name)).mkdir()
            good = root / "pob-ci-approved-good" / "stop.py"
            good.write_bytes(SOURCE)
            (root / "pob-ci-approved-wrong" / "stop.py").write_bytes(SOURCE + b"\n")
            (root / "pob-ci-approved-link" / "stop.py").symlink_to(good)
            original_open = os.open

            def local_root(name, flags, *args, **kwargs):
                return original_open(directory if name == "/tmp" else name, flags, *args, **kwargs)

            with patch.object(diagnostic.os, "open", side_effect=local_root):
                value, report = diagnostic.find_source()
            self.assertEqual(value, SOURCE)
            self.assertEqual(report["status"], "VERIFIED")
            self.assertEqual((report["candidates"], report["rejected"]), (3, 2))
            self.assertNotIn(directory, json.dumps(report))
            self.assertEqual(good.read_bytes(), SOURCE)
            with self.assertRaises(diagnostic.DiagnosticError), diagnostic.readonly_helper(SOURCE + b"\n"):
                self.fail("unverified code executed")

    def test_source_scan_is_bounded_and_unavailable_source_still_gets_observations(self):
        with patch.object(diagnostic.os, "scandir", return_value=entries("unrelated-" + str(n) for n in range(5000))):
            value, report = diagnostic.find_source()
        self.assertIsNone(value)
        self.assertEqual(report["status"], "SCAN_LIMIT")
        result = {}
        with patch.object(diagnostic, "target_observation", side_effect=lambda pid, *_: {"pid": pid, "stat": {"startTicks": "123"}}), \
                patch.object(diagnostic, "find_source", return_value=(None, {"status": "NO_VERIFIED_SOURCE"})), \
                patch.object(diagnostic, "census", return_value={"processes": []}), \
                patch.object(diagnostic, "private_metadata", side_effect=PermissionError(errno.EACCES, "private path")), \
                patch.object(diagnostic, "host_mounts", return_value={"/": {"dev": "8:2"}}):
            diagnostic.collect(result, "unused-private-home")
        self.assertEqual(result["currentPreviewFailure"]["class"], "SourceUnavailable")
        self.assertEqual(len(result["before"]), 2)
        self.assertEqual(len(result["after"]), 2)
        self.assertIn("hostMounts", result)
        self.assertEqual(result["privateStateMetadata"]["error"]["errno"], errno.EACCES)
        self.assertNotIn("private path", json.dumps(result))

    def test_both_signal_barriers_hold_even_if_verified_main_is_forced_into_approved_mode(self):
        info = SimpleNamespace(st_dev=1, st_ino=1, st_mode=0o100600, st_uid=1001, st_gid=1001,
                               st_nlink=1, st_size=1, st_mtime_ns=1, st_ctime_ns=1)
        identities = [{"pid": pid, "startTicks": "987654", "pidNamespace": f"pid:[{pid}]", "nspid": 1}
                      for pid in diagnostic.TARGETS]
        with patch.object(signal, "pidfd_send_signal") as actual_send, diagnostic.readonly_helper(SOURCE) as helper:
            self.assertEqual(helper["__name__"], "pob_ci_verified_preview")
            self.assertIs(helper["main"].__globals__["terminate_opened"], diagnostic.deny_signal)
            self.assertEqual(helper["sys"].argv, [diagnostic.HELPER_NAME])
            with patch.object(argparse.ArgumentParser, "parse_args", return_value=SimpleNamespace(approved_stop=True)), \
                    patch.object(os, "getuid", return_value=1001), patch.object(os, "geteuid", return_value=1001), \
                    patch.object(helper["pwd"], "getpwuid", return_value=SimpleNamespace(pw_name="pobrunner", pw_dir="/private-home")), \
                    patch.object(os.path, "realpath", side_effect=lambda value: value), \
                    patch.object(helper["fcntl"], "flock"), patch.object(os, "fstat", return_value=info), \
                    patch.object(os, "read", side_effect=[b"x", b""]), patch.object(os, "close"), \
                    patch.object(os, "pidfd_open", side_effect=[901, 902]), \
                    patch.object(helper["select"], "poll", return_value=Mock(poll=Mock(return_value=[]))), \
                    patch.dict(helper, {"open_private_existing": Mock(side_effect=[801, 802, 803]),
                                        "read_bounded": Mock(return_value=b"12345678-1234-1234-1234-123456789abc\n"),
                                        "process_identity": Mock(side_effect=identities + identities),
                                        "remaining_calculations": Mock(return_value=list(diagnostic.TARGETS))}):
                with self.assertRaises(diagnostic.ReadonlyBlocked):
                    helper["main"]()
            with self.assertRaises(diagnostic.ReadonlyBlocked):
                helper["signal"].pidfd_send_signal(901, signal.SIGKILL)
            actual_send.assert_not_called()

    def test_missing_pidfd_signal_capability_is_not_created_or_self_admitted(self):
        original = signal.pidfd_send_signal
        del signal.pidfd_send_signal
        try:
            with diagnostic.readonly_helper(SOURCE) as helper, \
                    patch.object(os, "getuid", return_value=1001), patch.object(os, "geteuid", return_value=1001), \
                    patch.object(helper["pwd"], "getpwuid", return_value=SimpleNamespace(pw_name="pobrunner")), \
                    patch.object(os, "open") as opened:
                self.assertFalse(hasattr(helper["signal"], "pidfd_send_signal"))
                with self.assertRaises(RuntimeError):
                    helper["main"]()
                opened.assert_not_called()
            self.assertFalse(hasattr(signal, "pidfd_send_signal"))
        finally:
            signal.pidfd_send_signal = original

    def test_current_preview_reports_only_exception_class_errno_and_helper_frames(self):
        with patch.object(os, "getuid", return_value=1001), patch.object(os, "geteuid", return_value=1001), \
                patch.object(diagnostic.pwd, "getpwuid", return_value=SimpleNamespace(pw_name="pobrunner", pw_dir="/private-home")), \
                patch.object(os.path, "realpath", side_effect=lambda value: value), \
                patch.object(os, "open", side_effect=PermissionError(errno.EACCES, "sensitive-message", "/private/log")):
            result = diagnostic.current_preview(SOURCE)
        error = result["currentPreviewFailure"]
        self.assertEqual(error["class"], "PermissionError")
        self.assertEqual(error["errno"], errno.EACCES)
        self.assertEqual([frame["function"] for frame in error["frames"]], ["main", "open_private_existing"])
        self.assertTrue(all(type(frame["line"]) is int for frame in error["frames"]))
        serialized = json.dumps(result)
        for private in ("sensitive", "/private", diagnostic.HELPER_NAME, str(path)):
            self.assertNotIn(private, serialized)

    def test_mount_roots_survive_namespace_permission_error_only_with_stable_identity(self):
        values = process_fixture()
        with patch.object(diagnostic, "read_bounded", side_effect=lambda name, _: values[name]), \
                patch.object(os, "readlink", side_effect=PermissionError(errno.EACCES, "private")):
            result = diagnostic.target_observation(131299)
        self.assertTrue(result["argvMatches"])
        self.assertTrue(result["identityStable"])
        self.assertEqual(result["namespaces"]["pid"]["error"]["errno"], errno.EACCES)
        self.assertEqual(result["mounts"]["/project"], {"root": "/private-test-root/code", "rootStatus": "OBSERVED", "dev": "8:2", "fstype": "ext4"})

    def test_reused_pid_changed_uid_or_changed_argv_redacts_roots_and_never_prints_commandline(self):
        for change in ("uid", "argv", "start", "previous"):
            with self.subTest(change=change):
                values = process_fixture(uid=1002 if change == "uid" else 1001)
                if change == "argv":
                    values["/proc/131299/cmdline"] = b"/private-build.xml\0token-secret\0"
                stat_reads = 0
                mount_reads = 0

                def read(name, maximum):
                    nonlocal stat_reads, mount_reads
                    if name.endswith("/stat"):
                        stat_reads += 1
                        if change == "start" and stat_reads == 2:
                            return process_fixture(started="999999")[name]
                    if name.endswith("/mountinfo"):
                        mount_reads += 1
                    return values[name]

                with patch.object(diagnostic, "read_bounded", side_effect=read), \
                        patch.object(os, "readlink", return_value="pid:[111]"):
                    result = diagnostic.target_observation(131299, "different" if change == "previous" else None)
                self.assertEqual(result["mounts"]["status"], "REDACTED_IDENTITY_OR_REUSE")
                self.assertEqual(mount_reads, 1 if change == "start" else 0)
                for private in ("private-test-root", "private-build", "token-secret"):
                    self.assertNotIn(private, json.dumps(result))

    def test_census_handles_foreign_non_ascii_names_without_leaking_them_or_reading_cmdline(self):
        values = {**process_fixture(201, uid=1000, name="private-я".encode()),
                  **process_fixture(202, uid=1001, name="private-ю".encode())}
        with patch.object(os, "scandir", return_value=entries([201, 202, os.getpid()])), \
                patch.object(diagnostic, "read_bounded", side_effect=lambda name, _: values[name]) as read:
            result = diagnostic.census()
        self.assertEqual(result["nonAsciiStatusCount"], 2)
        self.assertEqual([row["pid"] for row in result["processes"]], [202])
        self.assertEqual(result["processes"][0]["nameKind"], "OTHER")
        self.assertEqual(result["readFailures"], 0)
        self.assertNotIn("private", json.dumps(result))
        self.assertFalse(any(call.args[0].endswith("/cmdline") for call in read.call_args_list))

    def test_census_and_json_output_are_bounded(self):
        status = {"uids": [1001] * 4, "nspid": [1], "state": "S", "nameKind": "OTHER", "statusAscii": True}
        with patch.object(os, "scandir", return_value=entries(range(200, 300))), \
                patch.object(diagnostic, "process_status", return_value=status), \
                patch.object(diagnostic, "process_stat", return_value={"startTicks": "123"}):
            result = diagnostic.census()
        self.assertEqual(len(result["processes"]), 32)
        self.assertTrue(result["truncated"])
        output = diagnostic.encode_report({"tooLarge": "private" * 20000})
        self.assertLessEqual(len(output.encode()), 16384)
        self.assertEqual(json.loads(output)["diagnosticFailure"]["class"], "OutputLimit")
        self.assertNotIn("private", output)

    def test_private_metadata_reads_no_log_contents_and_host_mounts_include_device(self):
        with tempfile.TemporaryDirectory() as home:
            root = Path(home) / ".pob-ci"
            root.mkdir()
            for name in ("run.lock", "last.log"):
                (root / name).write_text("private-log-do-not-print")
            with patch.object(diagnostic, "read_bounded", side_effect=AssertionError("contents read")):
                result = diagnostic.private_metadata(home)
            self.assertEqual(result["last.log"]["size"], 24)
            self.assertNotIn("private-log", json.dumps(result))
        mounts = b"21 1 8:2 /root-prefix / rw - ext4 /dev/root rw\n"
        with patch.object(diagnostic, "read_bounded", return_value=mounts):
            result = diagnostic.host_mounts()
        self.assertEqual(result["/"]["dev"], "8:2")
        self.assertFalse(result["/tmp"]["directMount"])
        self.assertEqual(result["/tmp"]["root"], "/root-prefix")

    def test_timeout_bypasses_sections_and_returns_one_structured_top_level_result(self):
        with self.assertRaises(diagnostic.DiagnosticTimeout):
            diagnostic.observe(lambda: diagnostic.deadline(None, None))
        output = io.StringIO()
        with patch.object(diagnostic.sys, "argv", ["diagnostic"]), \
                patch.object(os, "getuid", return_value=1001), patch.object(os, "geteuid", return_value=1001), \
                patch.object(diagnostic.pwd, "getpwuid", return_value=SimpleNamespace(pw_name="pobrunner", pw_dir="/private")), \
                patch.object(signal, "signal", return_value=signal.SIG_DFL), patch.object(signal, "alarm") as alarm, \
                patch.object(diagnostic, "collect", side_effect=diagnostic.DiagnosticTimeout()), contextlib.redirect_stdout(output):
            diagnostic.main()
        self.assertEqual([call.args for call in alarm.call_args_list], [(15,), (0,)])
        self.assertEqual(json.loads(output.getvalue())["diagnosticFailure"]["class"], "DiagnosticTimeout")
        self.assertNotIn("/private", output.getvalue())

    def test_cli_arguments_or_wrong_runtime_cannot_start_preview(self):
        for argv, uid in [(["diagnostic", "--approved-stop"], 1001), (["diagnostic"], 0)]:
            output = io.StringIO()
            with patch.object(diagnostic.sys, "argv", argv), patch.object(os, "getuid", return_value=uid), \
                    patch.object(diagnostic, "collect") as collect, contextlib.redirect_stdout(output):
                diagnostic.main()
            collect.assert_not_called()
            self.assertFalse(json.loads(output.getvalue())["changed"])
            self.assertIn("diagnosticFailure", json.loads(output.getvalue()))


if __name__ == "__main__":
    unittest.main()
