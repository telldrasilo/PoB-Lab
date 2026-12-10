#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-only
import fcntl
import importlib.util
import os
import pathlib
import tempfile
import unittest
from unittest import mock

HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("install_ci_diagnostics", HERE / "install-pob-ci-diagnostics.py")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class InstallDiagnosticsTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix="pob-diag-install-test-")
        self.addCleanup(self.temporary.cleanup)
        self.root = pathlib.Path(self.temporary.name)
        self.uid = os.getuid()
        self.dispatcher = (HERE / "pob-ci-ssh.sh").read_bytes()
        self.helper = (HERE / "pob-ci-diagnostics.py").read_bytes()
        self.old = b"#!/bin/sh\n# unrelated old synthetic dispatcher, never executed\n"
        self.patch = mock.patch.object(module, "OLD_DISPATCHER", module.digest(self.old))
        self.patch.start()
        self.addCleanup(self.patch.stop)
        self.put(module.DISPATCHER, self.old, 0o755)

    def put(self, name, content, mode):
        path = self.root / name
        path.write_bytes(content)
        path.chmod(mode)
        return path

    def snapshot(self):
        return {p.name: (p.lstat().st_ino, p.lstat().st_mode, p.lstat().st_mtime_ns, p.read_bytes())
                for p in self.root.iterdir() if p.is_file() and not p.is_symlink()}

    def install(self, approved=False):
        return module.install_files(self.root, self.dispatcher, self.helper, approved, self.uid)

    def test_fixed_source_payloads_match_the_reviewed_hashes(self):
        self.assertEqual(module.digest(self.dispatcher), module.NEW_DISPATCHER)
        self.assertEqual(module.digest(self.helper), module.NEW_HELPER)

    def test_default_check_is_read_only_and_does_not_issue_installed_receipt(self):
        before = self.snapshot()
        result = self.install()
        self.assertEqual(result["state"], "CHECK_READY")
        self.assertFalse(result["changed"])
        self.assertEqual(before, self.snapshot())
        self.assertEqual({module.DISPATCHER}, set(p.name for p in self.root.iterdir()))

    def test_install_backups_then_atomically_replaces_and_idempotent_repeat_preserves_inodes(self):
        result = self.install(True)
        self.assertEqual(result["state"], "VERIFIED_INSTALLED")
        self.assertTrue(result["changed"])
        self.assertEqual((self.root / module.BACKUP).read_bytes(), self.old)
        self.assertEqual((self.root / module.DISPATCHER).read_bytes(), self.dispatcher)
        self.assertEqual((self.root / module.HELPER).read_bytes(), self.helper)
        self.assertEqual((self.root / module.BACKUP).stat().st_mode & 0o777, 0o600)
        self.assertEqual((self.root / module.HELPER).stat().st_mode & 0o777, 0o644)
        before = self.snapshot()
        again = self.install(True)
        self.assertFalse(again["changed"])
        self.assertEqual(before, self.snapshot())
        self.assertFalse(again["hostRuntimeChanged"])

    def test_managed_install_keeps_the_front_door_and_targets_only_the_pob_dispatcher(self):
        files = {name: ("synthetic " + name).encode() for name in module.SUPERVISOR_HASHES}
        for name, content in files.items():
            self.put(name, content, 0o755 if name == module.DISPATCHER else 0o644)
        self.put(module.MANAGED_DISPATCHER, self.old, 0o755)
        pins = {name: module.digest(content) for name, content in files.items()}
        before = self.snapshot()

        def managed(approved):
            return module.install_files(self.root, self.dispatcher, self.helper,
                                        approved, self.uid, managed=True)

        with mock.patch.object(module, "SUPERVISOR_HASHES", pins):
            self.assertEqual(managed(False)["state"], "CHECK_READY")
            self.assertEqual(before, self.snapshot())
            self.assertTrue(managed(True)["changed"])
            self.assertFalse(managed(True)["changed"])
            self.assertEqual((self.root / module.MANAGED_DISPATCHER).read_bytes(), self.dispatcher)
            self.assertEqual((self.root / module.MANAGED_BACKUP).read_bytes(), self.old)
            for name in files:
                self.assertEqual(self.snapshot()[name], before[name])
            self.assertTrue(module.restore_managed_dispatcher(self.root, self.uid)["changed"])
            self.assertFalse(module.restore_managed_dispatcher(self.root, self.uid)["changed"])
            self.assertEqual((self.root / module.MANAGED_DISPATCHER).read_bytes(), self.old)
            self.assertEqual((self.root / module.HELPER).read_bytes(), self.helper)
            changed = self.put("vm-ci-supervisor-v1.serial", b"unknown supervisor", 0o644)
            failed = self.snapshot()
            with self.assertRaisesRegex(RuntimeError, "SUPERVISOR_REVIEW"):
                managed(True)
            self.assertEqual(changed.read_bytes(), b"unknown supervisor")
            self.assertEqual(failed, self.snapshot())

    def test_managed_pob_lock_defers_without_blocking_another_parallel_project(self):
        shared = self.put("vm-ci.lock", b"", 0o644)
        runner_lock = self.put("vm-ci-pobrunner.lock", b"", 0o644)
        runner = module.acquire_supervisor_lock(runner_lock, fcntl.LOCK_EX, self.uid)
        try:
            with self.assertRaisesRegex(RuntimeError, "CI_BUSY"):
                module.acquire_supervisor_lock(runner_lock, fcntl.LOCK_EX, self.uid)
            fd = module.acquire_supervisor_lock(shared, fcntl.LOCK_SH, self.uid)
            try:
                another = module.acquire_supervisor_lock(shared, fcntl.LOCK_SH, self.uid)
                os.close(another)
                with self.assertRaisesRegex(RuntimeError, "CI_BUSY"):
                    module.acquire_supervisor_lock(shared, fcntl.LOCK_EX, self.uid)
            finally:
                os.close(fd)
        finally:
            os.close(runner)
        self.assertEqual(shared.read_bytes(), b"")
        self.assertEqual(runner_lock.read_bytes(), b"")

    def test_unknown_dispatcher_helper_backup_or_source_refuses_without_mutation(self):
        cases = ((module.DISPATCHER, 0o755), (module.HELPER, 0o644), (module.BACKUP, 0o600))
        for name, mode in cases:
            with self.subTest(name=name):
                path = self.put(name, b"unknown protected content", mode)
                before = self.snapshot()
                with self.assertRaises(RuntimeError):
                    self.install(True)
                self.assertEqual(before, self.snapshot())
                path.unlink()
                if name == module.DISPATCHER:
                    self.put(name, self.old, mode)
        before = self.snapshot()
        with self.assertRaisesRegex(RuntimeError, "SOURCE_HASH_MISMATCH"):
            module.install_files(self.root, self.dispatcher + b"# altered", self.helper, True, self.uid)
        self.assertEqual(before, self.snapshot())

    def test_symlink_hardlink_mode_and_missing_prior_backup_refuse(self):
        target = self.root / module.DISPATCHER
        original = self.root / "original"
        target.rename(original)
        target.symlink_to(original)
        with self.assertRaises(RuntimeError):
            self.install(True)
        target.unlink()
        os.link(original, target)
        with self.assertRaises(RuntimeError):
            self.install(True)
        original.unlink()
        target.chmod(0o775)
        with self.assertRaises(RuntimeError):
            self.install(True)
        target.chmod(0o755)
        target.write_bytes(self.dispatcher)
        self.put(module.HELPER, self.helper, 0o644)
        before = self.snapshot()
        with self.assertRaises(RuntimeError):
            self.install(True)
        self.assertEqual(before, self.snapshot())

    def test_failure_after_helper_install_retains_usable_old_dispatcher_and_known_backup(self):
        real_replace = module.os.replace

        def fail_dispatcher(source, destination):
            if pathlib.Path(destination).name == module.DISPATCHER:
                raise OSError("synthetic replace failure")
            return real_replace(source, destination)

        with mock.patch.object(module.os, "replace", side_effect=fail_dispatcher):
            with self.assertRaises(OSError):
                self.install(True)
        self.assertEqual((self.root / module.DISPATCHER).read_bytes(), self.old)
        self.assertEqual((self.root / module.BACKUP).read_bytes(), self.old)
        self.assertEqual((self.root / module.HELPER).read_bytes(), self.helper)
        self.assertEqual({module.DISPATCHER, module.BACKUP, module.HELPER}, set(p.name for p in self.root.iterdir()))
        self.assertEqual(self.install(True)["state"], "VERIFIED_INSTALLED")

    def test_replace_compares_current_snapshot_and_never_overwrites_a_changed_file(self):
        path = self.root / module.DISPATCHER
        before = module.read_file(path, self.uid, 0o755)
        path.write_bytes(b"changed by another owner operation")
        with self.assertRaises(RuntimeError):
            module.replace_known(path, self.dispatcher, 0o755, before, self.uid)
        self.assertEqual(path.read_bytes(), b"changed by another owner operation")

    def test_production_entry_refuses_non_root_and_extra_arguments_before_any_access(self):
        for uid, args in ((1001, ["install.py"]), (0, ["install.py", "--path", "/tmp"])):
            with self.subTest(uid=uid, args=args), mock.patch.object(module.os, "getuid", return_value=uid), \
                    mock.patch.object(module.os, "geteuid", return_value=uid), \
                    mock.patch.object(module.sys, "argv", args), \
                    mock.patch.object(module, "protected_chain") as access:
                with self.assertRaisesRegex(RuntimeError, "ROOT_OPERATOR_REQUIRED"):
                    module.main()
                access.assert_not_called()

    def test_actual_existing_lock_refuses_busy_without_truncating_or_creating(self):
        # The real root installation additionally checks the parent chain. This
        # ordinary temp directory fixture is deliberately outside /home.
        state = self.root / "state"
        state.mkdir(mode=0o700)
        lock = state / "run.lock"
        lock.touch(mode=0o600)
        real_lstat = pathlib.Path.lstat

        def fixture_lstat(path):
            info = real_lstat(path)
            if path in state.parents:
                fields = list(info)
                fields[0] &= ~0o022
                fields[4] = self.uid
                return os.stat_result(fields)
            return info

        with mock.patch.object(pathlib.Path, "lstat", fixture_lstat):
            fd = module.acquire_existing_lock(state, self.uid)
            try:
                before = real_lstat(lock)
                with self.assertRaisesRegex(RuntimeError, "CI_BUSY"):
                    module.acquire_existing_lock(state, self.uid)
                check_fd = module.acquire_existing_lock(state, self.uid, exclusive=False)
                os.close(check_fd)
                after = real_lstat(lock)
                self.assertEqual((before.st_ino, before.st_size, before.st_mtime_ns), (after.st_ino, after.st_size, after.st_mtime_ns))
            finally:
                os.close(fd)
            fd = module.acquire_existing_lock(state, self.uid)
            os.close(fd)
            lock.unlink()
            with self.assertRaises(FileNotFoundError):
                module.acquire_existing_lock(state, self.uid)
            self.assertFalse(lock.exists())


if __name__ == "__main__":
    unittest.main()
