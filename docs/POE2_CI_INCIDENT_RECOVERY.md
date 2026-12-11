# One-incident CI recovery candidate

**Completed 2026-12-09:** the owner applied the corrected a6abd99 guest helper and the reviewed Windows reconciliation. Independent MCP readback confirms **FAIL / OWNER_RECOVERY_CONFIRMED**, preserved original timeout evidence/timestamps, **OWNER_ATTESTATION**, `scopeStopped: true` and an idle queue. The procedure below retains the reviewed operation and its failure history; do not rerun it. Exact records are in [issue #44](https://github.com/telldrasilo/PoB-Lab/issues/44).

This is source preparation for the specific failed local CI attempt below. It is not an installed capability, an MCP method, an SSH forced command, or permission to clear a quarantine. AGENTS.md requires separate explicit owner approval of the reviewed package before applying this protected-state recovery. The implementation preserves the original evidence and never issues a PASS or automatically retries a job.

| Identity | Fixed value |
| --- | --- |
| Job | `51ba3db8-dd42-4fb9-9040-b58ed72c507a` |
| Revision | `73d69db4a7cfc6b252a8388175469c2150f15e2b` |
| Recipe | `linux-poe2-public-campaign` |
| Original result | `UNVERIFIED / EVIDENCE_UNVERIFIED`, UNIT exit 124 |
| Submitted / claimed / finished UTC milliseconds | `1796838239134` / `1796838239141` / `1796838551241` |
| Guest account / observed orphan namespace-init PIDs | `pobrunner`, UID 1001 / 131299 and 132876 |

Original owner logs showed that ordinary-host isolation tests passed, but the timeout and controller-death tests did not terminate their scopes. The numeric campaign stage did not run, and the single-slot queue remained blocked until the approved recovery above. Detailed results and the exact reviewed repair/recovery revision belong in [issue #44](https://github.com/telldrasilo/PoB-Lab/issues/44), rather than treating this procedure as native acceptance evidence.

## Review and approval boundary

Review the complete fixed recovery package from the exact immutable commit recorded in #44:

- `scripts/ci/stop-unit-timeout-51ba3db8.py`: Linux preview or narrowly targeted cleanup.
- `scripts/windows/Recover-PobCiUnitTimeout.ps1` and `scripts/ci/recover-unit-timeout-51ba3db8.mjs`: Windows preview or one atomic reconciliation of the known row.
- The accompanying Python and Node tests: evidence about the helpers, not proof that the owner's processes stopped or that Windows accepted the package.

Keep these public source files together in their repository-relative layout when preparing the Windows package. Obtain them from the approved immutable commit; do not run a mutable branch or replace the installed checkout/controller. The operator commands below are examples of invoking the reviewed files, not an instruction to apply an unapproved revision.

This operation requires actual owner participation because the installed MCP has only CI status, submission and result tools. They do not read the guest log/process state or reconcile uncertain jobs. The existing Stop/Update/retry paths correctly refuse this UNVERIFIED row. Removing an epoch, deleting the DB, changing the result directly, restarting the shared VM or terminating processes by name is not an equivalent recovery.

## Guest step: confirm and stop only the observed test scopes

Run the Python helper directly as `pobrunner` from the existing administrator SSH session. Python 3 with Linux `pidfd_open`/`pidfd_send_signal` is required. Default invocation only previews and does not signal anything:

```sh
sudo -H -u pobrunner python3 scripts/ci/stop-unit-timeout-51ba3db8.py
```

After separate approval, the one-shot invocation performs its own complete preflight before signaling:

```sh
sudo -H -u pobrunner python3 scripts/ci/stop-unit-timeout-51ba3db8.py --approved-stop
```

Use a location readable by `pobrunner` and writable only by the administrator who staged the approved public source. Do not wrap the helper in another `pobrunner` shell: any additional live process under that dedicated account makes the preflight refuse.

The helper acquires the existing private `run.lock` exclusively without creating it, checks the bounded existing log, and opens pidfds for exactly the two recorded PIDs. It checks UID, namespace-init identity, the owner-observed start ticks and PID/network namespaces, exact fixed worker argv, and each process's exact paired project/snapshot mount roots, device and filesystem. The observed host `/tmp` mount is checked independently. It refuses a reused PID, changed scope, active dispatcher, unknown process or missing evidence. It then sends SIGKILL only through those already opened pidfds and waits for their exit; namespace-init death terminates that namespace's descendants. It also checks that no other calculation process remains. Per-user `systemd`/`sd-pam` are left alone. Additional guard fields are not added to the existing stop-receipt schema.

Success prints one bounded JSON `POB_CI_SCOPE_STOPPED_V1` receipt containing this job/revision, boot identity, exact target identities, stop confirmation, log digest and the observed exclusive-lock condition. Keep this line for the Windows step. The lock is held through emission and released when the helper exits; the receipt does not promise a continuing lock reservation. It is an owner-supplied observation, not a cryptographically authenticated remote proof. No receipt means no host reconciliation. A partial failure remains quarantined and requires review; do not blindly rerun or expand the PID list.

### If the approved helper returns its generic refusal

The owner approved the specific `20f63bde` recovery package on 2026-12-09. The first owner invocation returned `POB_CI_INCIDENT_SCOPE_REVIEW` without a completion receipt. The subsequent owner-run read-only diagnostic at `5a37a419` confirmed that both exact workers remain alive and stable. The original helper's current preview refused at `process_identity` line 81: it expected a host-absolute prefix and a different deleted suffix, whereas the observed bind roots are filesystem-relative on the separate `/tmp` tmpfs and end in `//deleted`. The permissions, service census and namespace reads in that diagnostic were valid. This establishes the current refusal; the old generic error alone still does not reconstruct the earlier attempt's control flow.

The corrected helper pins these observed scopes individually: PID 131299 has fixture `M4bOjx`, start ticks `3707112`, PID namespace `4026532155` and network namespace `4026532263`; PID 132876 has fixture `LtQ3Yu`, start ticks `3707731`, PID namespace `4026532321` and network namespace `4026532323`. Host `/tmp` and both bind pairs must match device `0:43` / `tmpfs`, with root `/` for the host mount and the exact failed-job roots for each worker. There is no path normalization, alternate suffix or broader fallback. This is a repair within the same approved two-process recovery, not a new operation or general cleanup permission. The Windows PS/MJS remain byte-identical to `20f63bde` and accept the same receipt schema.

Use the incident-specific read-only diagnostic from a reviewed immutable revision, directly as the same account:

```sh
sudo -H -u pobrunner python3 -I -B scripts/ci/diagnose-unit-timeout-51ba3db8.py
```

It locates the staged `stop.py` under `/tmp/pob-ci-approved-*` and accepts only the corrected helper SHA-256 `840c1662896b1b32dabe155b3a2f1dbef955b86e3a2c277b5861e09c5e416ca8`. It executes those verified bytes in preview mode, with explicit barriers against calling the termination routine or sending a pidfd signal. It reports only bounded process identities, relevant mount roots, existing state-file metadata and sanitized error type/errno/helper line numbers. It does not read XML, disclose command lines or log contents, write CI state, signal a process or issue a stop receipt. The [historical diagnostic at `5a37a419`](https://github.com/telldrasilo/PoB-Lab/blob/5a37a419f51d49d3b169c0a6392ce38a8989800b/scripts/ci/diagnose-unit-timeout-51ba3db8.py) retains the old `b42f4934...` pin; the current loader deliberately does not accept both versions.

`currentPreviewFailure` describes the new read-only preview, not the traceback of the earlier approved-stop invocation. Target observations before and after that preview are reported separately. If a PID's observed identity does not match the fixed worker, its mount roots are withheld. Missing/changed processes, inaccessible proc files or additional account processes remain evidence requiring review, not permission to broaden the scope.

The observed representation agrees with [Linux `dentry_path()`](https://github.com/torvalds/linux/blob/v6.17/fs/d_path.c) and the filesystem-relative root definition in [mountinfo(5)](https://man7.org/linux/man-pages/man5/proc_pid_mountinfo.5.html). A failed corrected stop now emits bounded class/errno/helper function/line details from that actual attempt on stderr. Such details do not assert whether a signal was sent, and cannot substitute for a valid stop receipt. Preserve the saved output and quarantine on failure; a subsequent read-only diagnostic can show the remaining state.

## Windows step: preserve the failed receipt and release the known slot

Save the exact guest JSON line to a local UTF-8 file. Default Windows invocation previews the existing fixed DB read-only; with a guest receipt it also validates that attestation:

```powershell
.\scripts\windows\Recover-PobCiUnitTimeout.ps1 -GuestReceipt .\guest-stop-receipt.json
```

After the separately approved guest cleanup has actually succeeded, invoke the reviewed package with explicit apply mode:

```powershell
.\scripts\windows\Recover-PobCiUnitTimeout.ps1 -ApprovedApply -GuestReceipt .\guest-stop-receipt.json
```

The wrapper holds the existing per-user launcher lifecycle mutex and requires the exact interactive acknowledgment shown by it. The Node helper uses only the existing `%LOCALAPPDATA%\PoB-CI-Host\ci.sqlite`; no path, revision, job or recipe can be selected. Under `BEGIN IMMEDIATE`, it compares the entire original row, including the raw evidence string and all timestamps, and requires this to be the sole busy row. The original row, guest receipt and recovery timestamp are inserted into an audit table in the same transaction as the single row update. Existing run timestamps and all other job rows remain unchanged. No schema change occurs during preview or a refused attempt.

The reconciled state is **FAIL / OWNER_RECOVERY_CONFIRMED**, explicitly retaining the original UNVERIFIED result. This means only that the failed attempt's observed scopes were stopped by the owner. It is not native test acceptance. The distinct reason prevents the prepared retry code from treating it as an ordinary retryable failure, and the helper never queues anything. History is preserved by the command's insert-only behavior; this is not protection against an administrator editing the database.

The guest receipt is accepted only within 30 minutes, allowing at most 60 seconds of apparent future clock skew. This bounds accidental reuse; age alone never proves that a process stopped. Windows cannot independently establish the guest's current boot from this receipt, so the explicit owner confirmation remains necessary.

## After recovery

Read `get_ci_status` and the exact old `get_ci_result` again. The result must preserve the original timeout evidence and indicate owner-confirmed recovery; the queue must have no active job. Then submit the reviewed lifecycle repair at its exact current research SHA through the already enrolled recipe. Keep that ref frozen during the job. New campaign/endgame/native acceptance, Windows host transport, production enrollment and LIVE remain separate; this recovery installs or enables none of them.
