# Bounded local CI diagnostics

Prepared source for the owner's request to read CI failure details without relaying terminal output. This document describes the diagnostic contract and its installation dependencies. AGENTS.md and existing lifecycle/enrollment rules retain authority. Exact source, tests and actual installation evidence belong in [#44](https://github.com/telldrasilo/PoB-Lab/issues/44); current operational state is in [DEVELOPMENT_STATE.md](../DEVELOPMENT_STATE.md).

## Existing public operation

The public tool remains `get_ci_result(job_id)`, with the same input. When the trusted local `workspace/secrets/pob-ci-host.json` has boolean `readDiagnosticsEnabled: true`, a retained **latest Linux FAIL/UNVERIFIED attempt** may gain a sibling `diagnostics` field. Original `job`, `evidence`, state, timestamps, history and retry eligibility are unchanged. Disabled/absent opt-in keeps the former result without resolving the VM or invoking SSH.

The host compares the saved row and latest attempt before and after the asynchronous read. A new attempt, changed row or ambiguous timestamp returns `UNAVAILABLE / NOT_LATEST_ATTEMPT`, withholding the snapshot. Historical jobs, Windows recipes, queued/running jobs and PASS do not initiate this read. This is a correlation guard, not authentication of a log to a particular attempt.

The internal SSH executor has one no-argument method, `diagnostics()`. It invokes the existing resolver with `-NoStart`: the enrolled VM must already be Running, the NIC identity is checked and its address is read once. No Start-VM or ordinary wait-loop occurs. Resolver and SSH deadlines are bounded at 20 and 15 seconds. The sole remote command is `diagnostics-v1`; existing key, host-key and forwarding restrictions remain. Caller text, job ID, PID, path or shell input cannot select its behavior.

## Fixed guest observation

The existing forced dispatcher recognizes `diagnostics-v1` only without arguments and invokes root-installed `/usr/local/libexec/pob-ci-diagnostics.py` through fixed `/usr/bin/python3 -I -B`, a cleared environment and a 10-second timeout with bounded escalation. The helper is not executed from the submitted mutable candidate. It requires the existing non-root `pobrunner` account and accepts no command-line arguments.

| Observation | Bound and meaning |
| --- | --- |
| Existing private `last.log` | Ordinary single-link file, fixed passwd HOME path, maximum 64 MiB; streamed whole-file SHA-256 with pre/open/post fd and named identity checks |
| Diagnostic text | At most eight bounded failure blocks and 8 KiB tail; each scanned line is bounded; control characters sanitized |
| UNIT counts | Validated TAP summary when present; absence is unknown, not zero |
| Revision marker | New runner header or legacy four-revision public marker; explicitly not job/attempt attestation |
| Processes | Same UID census, at most 32 bounded rows and 32,768 enumerated entries; numeric identities and allowlisted kind, no argv/environment/cwd |
| Storage | `statvfs` for fixed `/tmp` and state directory; quota is always `NOT_MEASURED` |
| Complete reply | Strict schema, at most 32 KiB including final LF; explicit truncation/unknown states |

Diagnostic reading takes no CI lock and cannot cause a future run to fail with lock-busy. It does not mutate the log, state files, SQLite, admission epoch or queue; it sends no signals and removes no files. A concurrently changed log yields `CHANGED` and withholds **all** log-derived hash, identity, counters, failures, signals and tail. Process/storage fields are separate observations, not an atomic snapshot with that log. Nonblocking file open prevents a substituted FIFO from hanging the read.

Output always identifies `CURRENT_GUEST_SNAPSHOT`, `jobCorrelation: NOT_ATTESTED` and `attestation: DIAGNOSTIC_ONLY`. A stable log is not proof of idle state. An empty census is not independently verified scope termination. Free filesystem space does not measure UID/project quota. Text sanitation is not comprehensive secret redaction: excerpts are bounded CI log data, and existing CI prohibitions on private owner inputs/secrets still apply.

The host independently validates exact keys, types, UTF-8, byte limits, numeric ranges, allowed markers and cross-field consistency. An unavailable VM, old dispatcher, helper refusal, malformed reply, timeout or changed attempt gives a bounded diagnostic-unavailable reason while retaining the original CI result. No fallback remote command or automatic retry is used.

## Preventing another missing-envelope failure

The owner 515097e campaign passed 410 UNIT tests, compiled LuaJIT, then failed archive preparation with `Disk quota exceeded`. The old public script exited before producing its typed envelope; the dispatcher correctly kept uncertain evidence as UNVERIFIED.

The prepared campaign/endgame runners reduce simultaneous complete engine copies without pruning assets or weakening the repeated native checks. An ordinary closed preparation failure now emits one existing-schema FAIL and a bounded preparation-stage marker. A timeout, signal, malformed native result or uncertain completion does not receive that classification. Full composition still needs owner-VM qualification and actual storage headroom; the local two-calculation baseline experiment alone does not establish those.

## Controlled installation boundary

Source publication does not update the installed dispatcher, helper, host runtime or trusted opt-in. Guest staging can be separate from the host migration. The helper and reviewed dispatcher must be installed under the existing privileged operator path, with fixed ownership/permissions and exact accepted bytes. No additional account, credential, SSH listener, generic command or CI recipe is required for diagnostics.

The host must use a reviewed exact runtime containing the new validator/transport/result binding. The ordinary managed updater continues rejecting protected guest/controller/startup changes, and the existing installer refuses silently replacing differing controller programs. The controlled migration must preserve prior program/runtime/config, run native checks before stop, verify queue idle, stop only the owned worker, install the reviewed bytes, enable only the diagnostic opt-in, and verify the existing PoE1 gateway/catalog. PoE2 production import stays disabled until its separate enrollment and acceptance.

The existing CI configuration is a fixed trusted local **non-secret** file: VM UUID, MAC, host-key alias and boolean feature flags. Its `workspace/secrets` parent was created as an ordinary directory; the bearer token has a separate protected file ACL. The installed launcher admits the configuration as an ordinary path and preserves its bytes. Do not apply the private-state confidentiality predicate to this configuration or its parent, add local groups to the private-state allowlist, or rewrite their ACLs to accommodate this migration. The owner confirmed inherited Authenticated Users Modify and Users ReadAndExecute on these two paths; that is the existing installation model, not evidence of exclusive local write access.

The dedicated configuration write retains the fixed path, bounded scalar schema and expected-byte comparison. It snapshots and checks the original owner/group/DACL of the configuration and parent, preserves them during enable/rollback, and uses replacement without ignoring metadata errors. A temporary-file compatibility probe runs before Stop without replacing the original configuration. A changed descriptor, failed post-replacement verification or unknown replacement outcome remains unverified and cannot authorize reopening. These checks preserve the existing trusted-local-configuration model; they do not claim protection against a hostile concurrent local writer. Private state, bearer token and credential checks remain separate and unchanged.

The diagnostics transition retains the **installed managed program bytes**: the bounded read fits its existing 60-second drain. Prepared PoE2 launcher/profile changes remain source only. The newer runtime also contains the previously prepared optional `retry_job_id` CI schema/history and bounded installed-revision metadata. Approval of this exact runtime transition must explicitly cover those CI additions; they are not silently described as already installed. Retry still requires a confirmed eligible terminal failure, never an UNVERIFIED or owner-reconciled incident, and no automatic retry is performed. Timeout/output-limit codes 124/125 and the signal-derived range 128–255 stay unverified; older records mistakenly labelled FAIL with those codes are also refused for retry. Public preparation traps preserve that uncertainty instead of emitting an ordinary failure. A history table is created only by an accepted retry transaction, not by gateway startup.

`scripts/ci/install-pob-ci-diagnostics.py` is an operator-local root installer, not a forced command. Default Check validates protected files/source and existing state metadata without taking the runner lock; CHECK_READY does not prove idle. Approved installation takes the existing lock only after host admission is closed and the owned gateway is confirmed stopped/idle. It accepts only the pinned previous dispatcher or the exact already installed new pair, preserves an ordinary root-owned backup, installs the helper before atomically replacing the dispatcher, fsyncs and reads back both payloads. Unknown bytes or permissions refuse. A partial known helper-first state can be rechecked; an installed receipt never claims queue recovery or a host runtime change.

Current job `137b28cc-3511-4373-9fe0-b0e9f4f38c23` remains UNVERIFIED. Normal Stop/Update therefore refuses before signalling the worker. Diagnostic convenience does not justify bypassing that gate. A separate incident-specific recovery must first obtain fresh stopped-scope evidence, preserve the exact original row in an atomic journal and require the owner's explicit approval. The completed 51ba3db8 recovery is unrelated and must not be replayed. A read-only diagnostic snapshot by itself is not a recovery receipt.

Actual Windows parser/ACL/OpenSSH/Hyper-V behavior, installed forced-command routing and post-install readback remain native acceptance. Local Linux tests, substituted transport fixtures and independently reviewed source do not replace those checks. Keep `NOT_RUN`, installed state and source readiness distinct in the final handoff.

### Prepared operator entrypoint

The release-specific standalone PowerShell entrypoint pins the published revision and every initially downloaded file by hash. Its default operation invokes `scripts/windows/Install-PobCiDiagnostics.ps1 -Action Check` only. That check stages the complete exact source, parses the applicable Windows scripts, exercises the transaction, private-file/CAS and no-start fixtures, verifies actual descendant cleanup, and runs the full Windows Node suite before stopping the installed worker. Check writes its private preparation metadata; it does not recover the incident or change the installed runtime/configuration or queue.

Test subprocesses run inside a separate Windows Job worker with independent fixed deadlines. The installer itself stays outside that Job so it can later restart the persistent MCP. An ordinary test result requires the expected completion marker, process exit and both output streams closed. An exception, missing marker or uncertain completion cannot authorize activation or a purported successful rollback.

Only the separately approved transition uses `-ApprovedTransition` on the standalone entrypoint. It first completes Check, then displays one fixed Ubuntu preparation/attestation command and asks for the fresh storage-incident receipt. The existing incident-specific recovery wrapper still requires its exact acknowledgment. The host installer then checks the idle queue, performs the ordinary managed Stop and holds the lifecycle gate. Only at its explicit stopped prompt does the operator run the second fixed Ubuntu command to install the guest pair and paste the installation receipt. Receipt files stay outside the exact staged source tree.

The host migration retains the original configuration and last-update receipt, uses an exact compare-and-swap journal and the existing launcher's IN_PROGRESS barrier, verifies the guest diagnostic read, then restores the former running/stopped state. It does not submit CI. A successful source review is permission to present this concrete package for approval, not evidence that these native steps have already happened. After application, independently read `pob_status`, the recovered job and CI queue through MCP before submitting the new qualification candidate.

## One pending storage incident

The separate recovery package is fixed to job `137b28cc-3511-4373-9fe0-b0e9f4f38c23`, revision `515097ea77c55b8172e2ce7e380e93ef519f407f`, recipe `linux-poe2-public-campaign`, and submitted/claimed/finished UTC ms `1796845255908 / 1796845255918 / 1796845345279`. It compares the exact original raw evidence string `{"state":"UNVERIFIED","stage":"evidence","exitCode":1}`. This source preparation is not permission to apply it.

The fixed `scripts/ci/attest-storage-failure-137b28cc.py` takes no arguments and runs directly as `pobrunner`, UID/EUID 1001. It holds the existing private lock, reads the stable bounded whole log and verifies the exact revision/pins, 410/410 UNIT summary and EDQUOT. Two complete stable process censuses permit only the helper itself and a verified systemd user-service family. It sends no signal to other processes, removes nothing and changes no queue state. Unknown processes, log/file changes, stale identities, unreadable state or an incomplete census refuse. Its own 15-second deadline bounds the observation.

The compact `POB_CI_STORAGE_FAILURE_IDLE_V1` receipt contains the log digest and current idle observation. `completionEvidence: ABSENT_FROM_LOG` means the final qualification evidence was absent. The old runner did not stream each successful fixture, so this field does **not** assert that no earlier native calculation occurred. The receipt is owner-transferred attestation; the host cannot independently authenticate the guest boot from it.

`scripts/windows/Recover-PobCiStorageFailure.ps1` previews by default. After separate explicit approval, `-ApprovedApply -GuestReceipt <private-receipt-file>` requires the exact displayed acknowledgment for this job. The existing lifecycle mutex and a single SQLite transaction protect a full-row compare-and-swap and original-row/receipt recovery journal. The only result transition is **FAIL / OWNER_RECOVERY_CONFIRMED**, preserving original timestamps and UNVERIFIED evidence, with `retryPermitted: false`. No admission epoch, controller, credentials, other job or automatic submission changes. Freshness is limited to 30 minutes, not treated as proof of scope termination.

This recovery must precede normal Stop and the diagnostic host migration. Re-read the exact result and queue after application. The old 51ba3db8 helper and its approval are not part of this procedure. A refusal is a new fact to inspect, not permission to expand process selection or reset the database.
