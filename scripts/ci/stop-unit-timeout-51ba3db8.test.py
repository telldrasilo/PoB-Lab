# SPDX-License-Identifier: GPL-3.0-only
# Linux-only operator-helper verification; not an enrolled CI recipe.
import errno
import importlib.util
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("incident", Path(__file__).with_name("stop-unit-timeout-51ba3db8.py"))
incident = importlib.util.module_from_spec(spec)
spec.loader.exec_module(incident)

# Independent literals from the owner's diagnostic, not helper-derived
# admission expectations. The network token in argv below is synthetic;
# the actual namespace identities and mount roots are the observed values.
OBSERVED = {
    131299: {"startTicks": "3707112", "pidNamespace": "pid:[4026532155]",
             "netNamespace": "net:[4026532263]", "fixture": "M4bOjx"},
    132876: {"startTicks": "3707731", "pidNamespace": "pid:[4026532321]",
             "netNamespace": "net:[4026532323]", "fixture": "LtQ3Yu"},
}


class IncidentRecovery(unittest.TestCase):
    def fixture(self, pid=131299):
        observed = OBSERVED[pid]
        prefix = "/proc/" + str(pid)
        fields = ["S", "1", str(pid), str(pid)] + ["0"] * 15 + [observed["startTicks"]]
        root = "/tmp.X1jZhtRVvq/tmp/pob2-sandbox-test-" + observed["fixture"]
        values = {
            prefix + "/status": f"Name:\tnode\nUid:\t1001\t1001\t1001\t1001\nNSpid:\t{pid}\t1\n".encode(),
            prefix + "/cmdline": b"\0".join([b"/runtime/node", b"--max-old-space-size=256",
                                            b"/project/research/poe2/linux-readonly-worker.mjs",
                                            b"net:[123456]", b"1001", b"--readonly-input", b""]),
            prefix + "/stat": (str(pid) + " (node) " + " ".join(fields)).encode(),
            prefix + "/mountinfo": ("21 1 0:43 " + root + "/code//deleted /project ro - tmpfs tmpfs ro\n" +
                                    "22 1 0:43 " + root + "/snapshot//deleted /work ro - tmpfs tmpfs ro\n").encode(),
            "/proc/self/mountinfo": b"30 1 8:2 / / rw - ext4 /dev/root rw\n"
                                    b"31 30 0:43 / /tmp rw,nosuid,nodev shared:7 - tmpfs tmpfs rw\n",
        }
        links = {prefix + "/ns/pid": observed["pidNamespace"], prefix + "/ns/net": observed["netNamespace"],
                 "/proc/self/ns/pid": "pid:[4026531836]"}
        return pid, prefix, values, links

    def inspect(self, pid, values, links):
        def read(path, maximum):
            result = values[path]
            self.assertLessEqual(len(result), maximum)
            return result
        with patch.object(incident, "read_bounded", side_effect=read), \
                patch.object(incident.os, "readlink", side_effect=lambda path: links[path]):
            return incident.process_identity(pid)

    def test_exact_incident_scope_and_deleted_mount_roots(self):
        for pid in (131299, 132876):
            with self.subTest(pid=pid):
                _, prefix, values, links = self.fixture(pid)
                expected = {"pid": pid, "startTicks": OBSERVED[pid]["startTicks"],
                            "pidNamespace": OBSERVED[pid]["pidNamespace"], "nspid": 1}
                self.assertEqual(self.inspect(pid, values, links), expected)
                # Optional mountinfo fields and unrelated mounts are legal;
                # the exact projected identity and receipt fields stay fixed.
                values[prefix + "/mountinfo"] = values[prefix + "/mountinfo"].replace(b" ro - ", b" ro shared:19 master:2 - ") + \
                    b"35 1 0:5 / /dev rw - devtmpfs devtmpfs rw\n"
                self.assertEqual(self.inspect(pid, values, links), expected)

    def test_changed_identity_refuses_before_signal(self):
        for pid in (131299, 132876):
            _, prefix, values, links = self.fixture(pid)
            cases = [
                ("uid", "/status", values[prefix + "/status"].replace(b"1001", b"1002", 1)),
                ("nspid", "/status", values[prefix + "/status"].replace(f"{pid}\t1".encode(), f"{pid}\t2".encode())),
                ("worker", "/cmdline", values[prefix + "/cmdline"].replace(b"linux-readonly-worker", b"other-worker")),
                ("extra-argument", "/cmdline", values[prefix + "/cmdline"] + b"extra\0"),
                ("mode", "/cmdline", values[prefix + "/cmdline"].replace(b"--readonly-input", b"--other-mode")),
                ("memory-limit", "/cmdline", values[prefix + "/cmdline"].replace(b"size=256", b"size=512")),
                ("zombie", "/stat", values[prefix + "/stat"].replace(b") S ", b") Z ")),
                ("start-ticks", "/stat", values[prefix + "/stat"].replace(OBSERVED[pid]["startTicks"].encode(),
                                                                            str(int(OBSERVED[pid]["startTicks"]) + 1).encode())),
            ]
            for label, name, changed in cases:
                with self.subTest(pid=pid, change=label), patch.object(incident.signal, "pidfd_send_signal") as send:
                    candidate = dict(values)
                    candidate[prefix + name] = changed
                    with self.assertRaisesRegex(RuntimeError, "^POB_CI_INCIDENT_SCOPE_REVIEW$"):
                        self.inspect(pid, candidate, links)
                    send.assert_not_called()

    def test_namespace_drift_or_unlisted_pid_is_refused(self):
        for pid in (131299, 132876):
            _, prefix, values, links = self.fixture(pid)
            other = OBSERVED[132876 if pid == 131299 else 131299]
            for name, changed in [(prefix + "/ns/pid", "pid:[999999]"),
                                  (prefix + "/ns/net", "net:[999999]"),
                                  (prefix + "/ns/pid", other["pidNamespace"]),
                                  ("/proc/self/ns/pid", OBSERVED[pid]["pidNamespace"])]:
                with self.subTest(pid=pid, namespace=name, changed=changed), \
                        patch.object(incident.signal, "pidfd_send_signal") as send:
                    with self.assertRaises(RuntimeError):
                        self.inspect(pid, values, {**links, name: changed})
                    send.assert_not_called()
        with patch.object(incident, "read_bounded") as read, patch.object(incident.signal, "pidfd_send_signal") as send:
            with self.assertRaises(RuntimeError):
                incident.process_identity(999999)
            read.assert_not_called()
            send.assert_not_called()

    def test_exact_mount_root_device_filesystem_deleted_suffix_and_paired_scope_are_required(self):
        for pid in (131299, 132876):
            _, prefix, values, links = self.fixture(pid)
            raw = values[prefix + "/mountinfo"]
            current = OBSERVED[pid]["fixture"].encode()
            other = OBSERVED[132876 if pid == 131299 else 131299]["fixture"].encode()
            cases = {
                "device": raw.replace(b" 0:43 ", b" 0:44 ", 1),
                "work-device": raw.replace(b"22 1 0:43 ", b"22 1 0:44 "),
                "filesystem": raw.replace(b" - tmpfs tmpfs ", b" - ext4 /dev/root ", 1),
                "host-absolute-root": raw.replace(b" /tmp.X1jZhtRVvq/", b" /tmp/tmp.X1jZhtRVvq/"),
                "other-job": raw.replace(b"tmp.X1jZhtRVvq", b"tmp.other-job"),
                "other-fixture": raw.replace(current, other),
                "wrong-pair": raw.replace(current + b"/snapshot", other + b"/snapshot"),
                "prefix-lookalike": raw.replace(b"tmp.X1jZhtRVvq/", b"tmp.X1jZhtRVvq-extra/"),
                "not-deleted": raw.replace(b"//deleted", b""),
                "old-deleted-format": raw.replace(b"//deleted", b"\\040(deleted)"),
                "extra-suffix": raw.replace(b"//deleted", b"//deleted/extra"),
                "path-normalization": raw.replace(b"/code//deleted", b"/code/../code//deleted"),
                "wrong-project-root": raw.replace(b"/code//deleted", b"/snapshot//deleted"),
                "missing-work": raw.splitlines(keepends=True)[0],
                "duplicate-project": raw + raw.splitlines(keepends=True)[0],
                "malformed-separator": raw.replace(b" - tmpfs ", b" - - tmpfs ", 1),
                "extra-field": raw.replace(b"tmpfs ro\n", b"tmpfs ro unexpected\n", 1),
            }
            for label, changed in cases.items():
                with self.subTest(pid=pid, change=label), patch.object(incident.signal, "pidfd_send_signal") as send:
                    with self.assertRaises(RuntimeError):
                        self.inspect(pid, {**values, prefix + "/mountinfo": changed}, links)
                    send.assert_not_called()

    def test_host_tmp_mount_must_match_the_observed_filesystem(self):
        pid, _, values, links = self.fixture()
        raw = values["/proc/self/mountinfo"]
        cases = {
            "root": raw.replace(b"0:43 / /tmp", b"0:43 /other /tmp"),
            "device": raw.replace(b"0:43", b"0:44"),
            "filesystem": raw.replace(b"- tmpfs tmpfs", b"- ext4 /dev/root"),
            "missing": raw.splitlines(keepends=True)[0],
            "duplicate": raw + raw.splitlines(keepends=True)[1],
        }
        for label, changed in cases.items():
            with self.subTest(change=label), patch.object(incident.signal, "pidfd_send_signal") as send:
                with self.assertRaises(RuntimeError):
                    self.inspect(pid, {**values, "/proc/self/mountinfo": changed}, links)
                send.assert_not_called()

    def test_current_failure_detail_excludes_messages_paths_and_non_helper_frames(self):
        private_message = "PRIVATE_EXCEPTION_MESSAGE"
        private_path = "/PRIVATE_EXCEPTION_PATH/owner-log"
        with patch("builtins.open", side_effect=PermissionError(errno.EACCES, private_message, private_path)), \
                patch.object(incident.signal, "pidfd_send_signal") as send:
            try:
                incident.process_identity(131299)
            except PermissionError as error:
                detail = incident.failure_detail(error)
            else:
                self.fail("expected a captured file permission failure")
            send.assert_not_called()
        self.assertEqual(set(detail), {"result", "class", "errno", "frames"})
        self.assertEqual(detail["result"], "POB_CI_INCIDENT_SCOPE_REVIEW")
        self.assertEqual(detail["class"], "PermissionError")
        self.assertEqual(detail["errno"], errno.EACCES)
        self.assertEqual([frame["function"] for frame in detail["frames"]], ["process_identity", "read_bounded"])
        for frame in detail["frames"]:
            self.assertEqual(set(frame), {"function", "line"})
            self.assertIs(type(frame["line"]), int)
            self.assertGreater(frame["line"], 0)
        encoded = json.dumps(detail, separators=(",", ":"))
        self.assertLess(len(encoded.encode()), 1024)
        for private in (private_message, private_path, incident.__file__, __file__):
            self.assertNotIn(private, encoded)

    def test_real_pidfds_stop_only_the_two_opened_harmless_children(self):
        children, descriptors = [], []
        try:
            for _ in range(3):
                children.append(subprocess.Popen([sys.executable, "-c", "import time; time.sleep(20)"],
                                                 stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
            descriptors = [os.pidfd_open(child.pid) for child in children[:2]]
            incident.terminate_opened(descriptors)
            for child in children[:2]:
                self.assertEqual(child.wait(timeout=2), -signal.SIGKILL)
            self.assertIsNone(children[2].poll())
        finally:
            for descriptor in descriptors:
                os.close(descriptor)
            for child in children:
                if child.poll() is None:
                    child.kill()
                child.wait(timeout=2)

    def test_service_name_alone_or_reused_service_pid_cannot_hide_activity(self):
        def observation(pid, name, parent, started):
            fields = ["S", str(parent), "129549", "129549"] + ["0"] * 15 + [str(started)]
            return {
                f"/proc/{pid}/status": f"Name:\t{name}\nUid:\t1001\t1001\t1001\t1001\nState:\tS (sleeping)\n".encode(),
                f"/proc/{pid}/stat": (str(pid) + " (" + name + ") " + " ".join(fields)).encode(),
            }
        values = {}
        for fields in [(129549, "systemd", 1, 100), (129553, "(sd-pam)", 129549, 110), (131299, "node", 1, 200)]:
            values.update(observation(*fields))
        with patch.object(incident.os, "listdir", return_value=["129549", "129553", "131299"]), \
                patch.object(incident, "read_bounded", side_effect=lambda path, _: values[path]):
            self.assertEqual(incident.remaining_calculations(200), [131299])
            values.update(observation(129549, "systemd", 1, 300))
            self.assertEqual(incident.remaining_calculations(200), [129549, 131299])
        values.update(observation(129549, "systemd", 1, 100))
        values.update(observation(999999, "systemd", 1, 100))
        with patch.object(incident.os, "listdir", return_value=["129549", "129553", "131299", "999999"]), \
                patch.object(incident, "read_bounded", side_effect=lambda path, _: values[path]):
            self.assertEqual(incident.remaining_calculations(200), [131299, 999999])

    def test_exit_during_signal_race_requires_the_same_pidfd_exit_evidence(self):
        children, descriptors = [], []
        try:
            for _ in range(2):
                children.append(subprocess.Popen([sys.executable, "-c", "import time; time.sleep(20)"],
                                                 stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
            descriptors = [os.pidfd_open(child.pid) for child in children]
            original = incident.signal.pidfd_send_signal

            def raced(handle, number):
                if handle == descriptors[0]:
                    children[0].kill()
                    children[0].wait(timeout=2)
                    raise ProcessLookupError()
                original(handle, number)

            with patch.object(incident.signal, "pidfd_send_signal", side_effect=raced):
                incident.terminate_opened(descriptors)
            for child in children:
                self.assertEqual(child.wait(timeout=2), -signal.SIGKILL)
        finally:
            for descriptor in descriptors:
                os.close(descriptor)
            for child in children:
                if child.poll() is None:
                    child.kill()
                child.wait(timeout=2)


if __name__ == "__main__":
    unittest.main()
