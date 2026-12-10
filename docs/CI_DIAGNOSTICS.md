# Bounded local CI diagnostics

Prepared source for the owner's request to read CI failure details without relaying terminal output. This document describes the diagnostic contract and its installation dependencies. AGENTS.md and existing lifecycle/enrollment rules retain authority. Exact source, tests and actual installation evidence belong in [#44](https://github.com/telldrasilo/PoB-Lab/issues/44); current operational state is in [DEVELOPMENT_STATE.md](../DEVELOPMENT_STATE.md).

## Owner workstation

Open **VM CI → 1 Status**. Check the branch, full revision and attempt. **5 Show** reads the recorded result. After signing in, the worker starts automatically. Start the managed PoB launcher if the queue reports WAITING_FOR_LAUNCHER. The common worker reserves both legacy project queues while any managed job is active or unresolved. The managed PoB and LF Linux jobs use separate accounts and can overlap. Windows PowerShell Direct is independent of those SSH jobs. Do not duplicate an observed attempt via MCP. The project-specific MCP reads its own queue only.

If **PoB Lab → 2 Ubuntu SSH** reports VM_ADDRESS_UNAVAILABLE, the resolver could not establish the current IPv4 of the enrolled VM. Check eth0 with `ip a` in the Hyper-V console. A link-local IPv6 alone is insufficient for that launcher. Verify that the current VPN profile permits the local virtual network. Keep the known host alias and key unchanged when DHCP changes the address. An SSH connection denied before authentication differs from a rejected login. After connectivity returns, check the worker before submitting anything. An uncertain delivery requires reconciliation.

## Existing public operation

The public tool remains `get_ci_result(job_id)`, with the same input. When the trusted local `workspace/secrets/pob-ci-host.json` has boolean `readDiagnosticsEnabled: true`, a retained **latest Linux FAIL/UNVERIFIED attempt** may gain a sibling `diagnostics` field. Original `job`, `evidence`, state, timestamps, history and retry eligibility are unchanged. Disabled/absent opt-in keeps the former result without resolving the VM or invoking SSH.

The host compares the saved row and latest attempt before and after the asynchronous read. A new attempt, changed row or ambiguous timestamp returns `UNAVAILABLE / NOT_LATEST_ATTEMPT`, withholding the snapshot. Historical jobs, Windows recipes, queued/running jobs and PASS do not initiate this read. This is a correlation guard, not authentication of a log to a particular attempt.

The internal SSH executor has one no-argument method, `diagnostics()`. It invokes the existing resolver with `-NoStart`: the enrolled VM must already be Running, the NIC identity is checked and its address is read once. No Start-VM or ordinary wait-loop occurs. Resolver and SSH deadlines are bounded at 20 and 15 seconds. The sole remote command is `diagnostics-v1`; existing key, host-key and forwarding restrictions remain. Caller text, job ID, PID, path or shell input cannot select its behavior.

## Managed VM CI observation

The PoB candidate uses the same existing result tool and no-argument guest
command for a managed attempt. With the existing trusted opt-in, it checks
the most recent PoB run and the same Linux task before and after reading the
guest. During `WAITING_FOR_SUPERVISOR` it returns only process and storage
observations. A verified terminal failure can also carry the bounded log
when it is the last completed Linux task, there is no active or unknown
Linux work and the log header matches the recipe and revision. The same
revision can run more than once, so the file remains an uncorrelated guest
observation. Reads preserve the original
managed receipt and tell nothing about whether the supervisor may release
a reservation.

For the enrolled v1/v2 supervisors, the installer uses
`--managed-vm-ci`. It verifies the front door and both supervisors against
their observed hashes. It atomically updates only
`/usr/local/libexec/pob-ci-ssh.before-vm-ci` and installs the fixed helper.
The PoB dispatcher backup retains the exact old bytes. Installation holds
the global shared lock, the exclusive PoB lane lock and the legacy PoB lock
in that order. The published legacy command remains available for the
older standalone dispatcher. Managed installation leaves all the supervisor
programs, probes, dispatch rules and SSH identities intact.
If the original common supervisor installer needs to re-enroll PoB, first
restore the exact previous PoB dispatcher with `--managed-vm-ci --restore`
from the same reviewed package while PoB is idle. The fixed helper and the
backup remain available for reinstallation.

### Managed installation acceptance

The enrolled PoB diagnostic route was installed from guest source
`7cb99e77d45ebc68df2bfac7c9122693b3e9db61`. The Ubuntu checks passed
23 tests. The guest verified the existing front door and supervisors,
and installed the dispatcher and helper under the PoB locks. The installed
command rejected a trailing argument with exit 64.

The Windows managed gateway moved from
`23b34287403a1e7ad09511b68e59805d2058f533` to
`68fa247f92c362bc1220e8de6ec51b3e4e41ff83`. Native Check and the staged
Windows suite recorded 329 passed and 10 skipped. Migration
`7fb9592ad848422db62557b22a7e04d1` finished `VERIFIED_RUNNING` with
`TRANSPORT_STARTED`. The existing managed launcher and CI queue were
unchanged.

The installed plugin reported `gateway_ready`. Its `get_ci_result` for
the managed PASS run `9be65493-67f3-4e61-a131-e947fdfe1106` returned
`diagnostics.status=OK`, `CURRENT_GUEST_SNAPSHOT` and 3,882,590,208
available bytes in `/tmp`. The installed Windows adapter also allows a
current observation after a successful run and withholds the log in that
case. Reading the older failed attempt returned `NOT_LATEST_ATTEMPT`.
The run result remained `PASS` and the snapshot's job correlation
remains `NOT_ATTESTED`.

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

The [two-tree schedule](POE2_IMPORT_INTEGRATION.md#public-native-qualification-preparation) counts the request snapshot and retains all assets and repeated native checks. A confirmed preparation failure emits one existing-schema FAIL and a bounded preparation-stage marker. Timeout, signal, malformed native result and uncertain completion remain distinct. Campaign, endgame and full R1 passed on the owner VM at [the tested revision](../DEVELOPMENT_STATE.md#current-dependency). Peak storage and remaining user quota were not measured.

## Controlled installation boundary

Source publication does not update the installed dispatcher, helper, host runtime or trusted opt-in. Guest staging can be separate from the host migration. The helper and reviewed dispatcher must be installed under the existing privileged operator path, with fixed ownership/permissions and exact accepted bytes. No additional account, credential, SSH listener, generic command or CI recipe is required for diagnostics.

The host must use a reviewed exact runtime containing the new validator/transport/result binding. The ordinary managed updater continues rejecting protected guest/controller/startup changes, and the existing installer refuses silently replacing differing controller programs. The controlled migration must preserve prior program/runtime/config, run native checks before stop, verify queue idle, stop only the owned worker, install the reviewed bytes, enable only the diagnostic opt-in, and verify the existing PoE1 gateway/catalog. PoE2 production import stays disabled until its separate enrollment and acceptance.

The existing CI configuration is a fixed trusted local **non-secret** file: VM UUID, MAC, host-key alias and boolean feature flags. Its `workspace/secrets` parent was created as an ordinary directory; the bearer token has a separate protected file ACL. The installed launcher admits the configuration as an ordinary path and preserves its bytes. Do not apply the private-state confidentiality predicate to this configuration or its parent, add local groups to the private-state allowlist, or rewrite their ACLs to accommodate this migration. The owner confirmed inherited Authenticated Users Modify and Users ReadAndExecute on these two paths; that is the existing installation model, not evidence of exclusive local write access.

The dedicated configuration write retains the fixed path, bounded scalar schema and expected-byte comparison. It snapshots and checks the original owner/group/DACL of the configuration and parent, preserves them during enable/rollback, and uses replacement without ignoring metadata errors. A temporary-file compatibility probe runs before Stop without replacing the original configuration. A changed descriptor, failed post-replacement verification or unknown replacement outcome remains unverified and cannot authorize reopening. These checks preserve the existing trusted-local-configuration model; they do not claim protection against a hostile concurrent local writer. Private state, bearer token and credential checks remain separate and unchanged.

The diagnostics transition retains the **installed managed program bytes**: the bounded read fits its existing 60-second drain. Prepared PoE2 launcher/profile changes remain source only. The newer runtime also contains the previously prepared optional `retry_job_id` CI schema/history and bounded installed-revision metadata. The [recorded owner decision](https://github.com/telldrasilo/PoB-Lab/issues/44#issuecomment-7565666751) covers these specific additions for this transition. Installation still requires the exact checks and receipts below. Retry still requires a confirmed eligible terminal failure, never an UNVERIFIED or owner-reconciled incident, and no automatic retry is performed. Timeout/output-limit codes 124/125 and the signal-derived range 128–255 stay unverified; older records mistakenly labelled FAIL with those codes are also refused for retry. Public preparation traps preserve that uncertainty instead of emitting an ordinary failure. A history table is created only by an accepted retry transaction, not by gateway startup.

`scripts/ci/install-pob-ci-diagnostics.py` is an operator-local root installer, not a forced command. Default Check validates protected files/source and existing state metadata without taking the runner lock; CHECK_READY does not prove idle. Approved installation takes the existing lock only after host admission is closed and the owned gateway is confirmed stopped/idle. It accepts only the pinned previous dispatcher or the exact already installed new pair, preserves an ordinary root-owned backup, installs the helper before atomically replacing the dispatcher, fsyncs and reads back both payloads. Unknown bytes or permissions refuse. A partial known helper-first state can be rechecked; an installed receipt never claims queue recovery or a host runtime change.

The original `137b28cc-3511-4373-9fe0-b0e9f4f38c23` storage incident was recovered using its scoped approval and exact acknowledgment. Recovery evidence and subsequent qualification are recorded in [#44](https://github.com/telldrasilo/PoB-Lab/issues/44); [DEVELOPMENT_STATE.md](../DEVELOPMENT_STATE.md) owns current operational status. Normal Stop/Update still refuses an unresolved UNVERIFIED job before signalling the worker. A read-only diagnostic snapshot by itself is not a recovery receipt.

Full Windows parser/ACL/OpenSSH/Hyper-V behavior, installed forced-command routing and post-install readback remain native acceptance. Local Linux tests, substituted transport fixtures and independently reviewed source do not replace those checks. Keep `NOT_RUN`, installed state and source readiness distinct in the final handoff.

### Prepared operator entrypoint

The release-specific standalone PowerShell entrypoint pins the published revision and every initially downloaded file by hash. Its default operation invokes `scripts/windows/Install-PobCiDiagnostics.ps1 -Action Check` only. That check stages the complete exact source, parses the applicable Windows scripts, exercises the transaction, private-file/CAS and no-start fixtures, verifies actual descendant cleanup, and runs the full Windows Node suite before stopping the installed worker. Check writes its private preparation metadata; it does not recover the incident or change the installed runtime/configuration or queue.

Archive creation alone uses command-local `core.autocrlf=false` and `core.eol=lf`: Git archive can apply working-tree line-ending conversion, which would otherwise change the published blobs under a Windows-style configuration. The installer does not rewrite local/global Git settings or change the existing checkout/status policy. Each extracted file must still match its original Git blob exactly; other attribute/filter conversions are not accepted by normalizing the verifier's input. A mismatch reports bounded expected/actual blob hashes and, for an allowlisted public source name, its relative path; no owner-local absolute path or file content is disclosed. The native fixture archives a disposable repository with `core.autocrlf=true`, reproduces the uncorrected LF conversion, verifies LF/CRLF/binary blobs through the shared corrected archive helper, and checks that its configuration was not changed.

Test subprocesses run inside a separate Windows Job worker with independent fixed deadlines. The installer itself stays outside that Job so it can later restart the persistent MCP. The worker redirects both child streams explicitly and forwards their bytes concurrently so a running descendant can report readiness before exit. It waits for process exit and both streams to close before writing a completion marker. A missing marker, timeout, pipe failure or uncertain completion cannot authorize activation or a purported successful rollback.

#### Investigate a failed Check

Before the native suites, `STREAM_CHECK` launches a child through the same worker. It must deliver one line each from Write-Host and Console.Out to stdout and one from Console.Error to stderr, followed by the worker's closing line on stdout. `POB_CI_CHILD_STREAMS_OK` proves only this round trip. If the worker closes normally but the probe fails, inspect `stdoutVerified` and `stderrVerified` before investigating any suite. No native suite has run at this point.

1. Keep the first error code and bounded JSON together with the exact source revision. The outer `scriptLine` points to the installer. At `NATIVE_CHECK`, inspect `test.native.suite`, `FIRST.phase`, `caseId`, `source` and `line` in that revision. M identifies managed launcher assertions and D identifies diagnostic assertions. CALL means a terminating operation. Compare the allowlisted synthetic values when available. An unknown value is redacted. A separate CLEANUP can explain missing files without replacing the original failure.
2. A complete stream pair can leave a private `dx-failure-<record>.json` in PoB-CI-Host on Check only. It contains the exit code, revision, kind and at most 4096 trailing characters per stream with a digest. An undecodable stream retains up to 4096 trailing bytes privately and the result remains unverified. Keep these files local. WRITE_FAILED reports a secondary logging problem. NO_COMPLETE_STREAMS or an unavailable frame does not identify an assertion. Inspect the worker, encoding, deadline or missing marker before changing any expectation.
3. Reproduce the specific failed operation on a disposable fixture. Preserve an example that fails before the change and succeeds afterwards. Re-run the exact Check on Windows PowerShell 5.1 before Stop. The synthetic [report tests](../scripts/windows/Test-DxFailureReport.ps1) cover swallowed assertions, nested cleanup, redaction, malformed frames, mismatched exit, duplicate or missing close, undecodable stderr, timeout and private-write failure. They cannot attest native Job cleanup.
4. The original `f8d8a9f` report supplied only the wrapper failure. A separate reproduction found that PowerShell converted the null backup parameter to an empty path in both File.Replace overloads. The corrected calls pass a typed null, retain atomic replacement and preserve metadata checks. Only native evidence can attribute the reported failure. Do not loosen ACLs, change Git settings or rerun CI on this observation.

#### Apply the scoped transition

The original standalone `-ApprovedTransition` sequence included a storage-incident attestation and recovery before migration. [Recovery is complete](#storage-incident-recovery-record). Do not repeat it. If an entrypoint still requires a fresh incident receipt, stop before migration and review its compatibility with the recovered state.

The deferred diagnostics migration still requires Check, an idle queue, the ordinary managed Stop and the lifecycle gate. Only at the installer’s explicit stopped prompt does the operator install the guest pair using the fixed Ubuntu command and supply its installation receipt. Keep receipts outside the exact staged source tree.

The host migration retains the original configuration and last-update receipt, uses an exact compare-and-swap journal and the existing launcher's IN_PROGRESS barrier, verifies the guest diagnostic read, then restores the former running/stopped state. It does not submit CI. The existing decision covers this scoped operation. Newly observed failures require diagnosis. Source review alone cannot establish native acceptance. After application, independently read `pob_status`, the recovered job and CI queue through MCP before submitting the new qualification candidate.

## Storage incident recovery record

The separate recovery package is fixed to job `137b28cc-3511-4373-9fe0-b0e9f4f38c23`, revision `515097ea77c55b8172e2ce7e380e93ef519f407f`, recipe `linux-poe2-public-campaign`, and submitted/claimed/finished UTC ms `1796845255908 / 1796845255918 / 1796845345279`. It compares the exact original raw evidence string `{"state":"UNVERIFIED","stage":"evidence","exitCode":1}`. This section preserves the completed procedure and its original criteria; it does not request another recovery.

The fixed `scripts/ci/attest-storage-failure-137b28cc.py` takes no arguments and runs directly as `pobrunner`, UID/EUID 1001. It holds the existing private lock, reads the stable bounded whole log and verifies the exact revision/pins, 410/410 UNIT summary and EDQUOT. Two complete stable process censuses permit only the helper itself and a verified systemd user-service family. It sends no signal to other processes, removes nothing and changes no queue state. Unknown processes, log/file changes, stale identities, unreadable state or an incomplete census refuse. Its own 15-second deadline bounds the observation.

The compact `POB_CI_STORAGE_FAILURE_IDLE_V1` receipt contains the log digest and current idle observation. `completionEvidence: ABSENT_FROM_LOG` means the final qualification evidence was absent. The old runner did not stream each successful fixture, so this field does **not** assert that no earlier native calculation occurred. The receipt is owner-transferred attestation; the host cannot independently authenticate the guest boot from it.

`scripts/windows/Recover-PobCiStorageFailure.ps1` previews by default. After separate explicit approval, `-ApprovedApply -GuestReceipt <private-receipt-file>` requires the exact displayed acknowledgment for this job. The existing lifecycle mutex and a single SQLite transaction protect a full-row compare-and-swap and original-row/receipt recovery journal. The only result transition is **FAIL / OWNER_RECOVERY_CONFIRMED**, preserving original timestamps and UNVERIFIED evidence, with `retryPermitted: false`. No admission epoch, controller, credentials, other job or automatic submission changes. Freshness is limited to 30 minutes, not treated as proof of scope termination.

The completed recovery satisfied the incident prerequisite for normal Stop. The old 51ba3db8 helper and its approval were outside this procedure. Investigate any new refusal independently and preserve the queue history.
