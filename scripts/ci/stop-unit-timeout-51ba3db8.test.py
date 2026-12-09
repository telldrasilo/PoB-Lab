# SPDX-License-Identifier: GPL-3.0-only
# Linux-only operator-helper verification; not an enrolled CI recipe.
import importlib.util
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


class IncidentRecovery(unittest.TestCase):
    def fixture(self):
        pid = incident.TARGETS[0]
        prefix = "/proc/" + str(pid)
        fields = ["S"] + ["0"] * 18 + ["987654"]
        values = {
            prefix + "/status": f"Name:\tnode\nUid:\t1001\t1001\t1001\t1001\nNSpid:\t{pid}\t1\n".encode(),
            prefix + "/cmdline": b"\0".join([b"/runtime/node", b"--max-old-space-size=256", incident.WORKER.encode(),
                                            b"net:[123456]", b"1001", b"--readonly-input", b""]),
            prefix + "/stat": (str(pid) + " (node) " + " ".join(fields)).encode(),
            prefix + "/mountinfo": ("21 1 8:2 " + incident.JOB_TMP + "Abc123/code /project ro - ext4 /dev/root ro\n" +
                                    "22 1 8:2 " + incident.JOB_TMP + "Abc123/snapshot /work ro - ext4 /dev/root ro\n").encode(),
        }
        return pid, prefix, values

    def inspect(self, pid, values):
        def read(path, maximum):
            result = values[path]
            self.assertLessEqual(len(result), maximum)
            return result
        with patch.object(incident, "read_bounded", side_effect=read), \
                patch.object(incident.os, "readlink", side_effect=lambda path: "pid:[111]" if path == "/proc/self/ns/pid" else "pid:[222]"):
            return incident.process_identity(pid)

    def test_exact_incident_scope_and_deleted_mount_roots(self):
        pid, prefix, values = self.fixture()
        expected = {"pid": pid, "startTicks": "987654", "pidNamespace": "pid:[222]", "nspid": 1}
        self.assertEqual(self.inspect(pid, values), expected)
        values[prefix + "/mountinfo"] = values[prefix + "/mountinfo"].replace(b"/code ", b"/code\\040(deleted) ").replace(b"/snapshot ", b"/snapshot\\040(deleted) ")
        self.assertEqual(self.inspect(pid, values), expected)

    def test_changed_identity_refuses_before_signal(self):
        pid, prefix, values = self.fixture()
        cases = [
            ("/status", values[prefix + "/status"].replace(b"1001", b"1002", 1)),
            ("/status", values[prefix + "/status"].replace(f"{pid}\t1".encode(), f"{pid}\t2".encode())),
            ("/cmdline", values[prefix + "/cmdline"].replace(b"linux-readonly-worker", b"other-worker")),
            ("/cmdline", values[prefix + "/cmdline"] + b"extra\0"),
            ("/cmdline", values[prefix + "/cmdline"].replace(b"--readonly-input", b"--other-mode")),
            ("/stat", values[prefix + "/stat"].replace(b") S ", b") Z ")),
            ("/mountinfo", values[prefix + "/mountinfo"].replace(b"tmp.X1jZhtRVvq", b"tmp.other-job")),
            ("/mountinfo", values[prefix + "/mountinfo"].replace(b"Abc123/snapshot", b"Different/snapshot")),
            ("/mountinfo", values[prefix + "/mountinfo"] + values[prefix + "/mountinfo"].splitlines(keepends=True)[0]),
        ]
        for name, changed in cases:
            with self.subTest(field=name, changed=changed), patch.object(incident.signal, "pidfd_send_signal") as send:
                candidate = dict(values)
                candidate[prefix + name] = changed
                with self.assertRaises(RuntimeError):
                    self.inspect(pid, candidate)
                send.assert_not_called()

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
