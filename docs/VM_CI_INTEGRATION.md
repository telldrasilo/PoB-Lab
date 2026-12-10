# PoB VM CI integration

Implementation candidate for issue [#44](https://github.com/telldrasilo/PoB-Lab/issues/44), prepared on 10 December 2026 from research revision d0ec10d6f7e687fd30a382e21c1382f73097db46. Scope is PoB-Lab only. The already installed shared VM CI is an external dependency. This work does not change its installation, configuration, registrations, scheduled task, guest programs, other project, or acceptance rules.

## Outcome and current boundary

The installed PoB gateway synchronizes the published research ref with its registered source. The existing controller executes four declared jobs, and PoB MCP reads their exact results. The native qualification, runtime transition and separate unattended assessment are recorded below.

The installed gateway previously reported only its legacy four-recipe queue. That idle response did not establish that the separate shared queue was idle. The shared controller already had native Linux and fixed Windows qualification at d0ec10d6; the missing gateway connection was a separate task.

## Components and behavior

| Component | Contract |
| --- | --- |
| src/vm-ci-reader.mjs | Read-only SQLite snapshots of the one enrolled PoB registration. Recent history, all active task counts, exact workflow UUID lookup, bounded projections and verified receipt contracts. |
| src/vm-ci-sync.mjs | One fixed public Git remote and research ref. Fetch outside queue reservations; forward-only reference CAS after source, queue and lifecycle checks. The detached HEAD and working files stay in place. |
| src/vm-ci-files.mjs | Exact private binding schema, ordinary-file identity, protected local configuration and pinned Git executable. |
| src/vm-ci-service.mjs | Existing MCP names composed with VM CI; read-only historical legacy metadata; explicit refusal of legacy direct dispatch while VM CI is enrolled. |
| src/vm-ci-startup.mjs | Optional composition in the existing gateway. Missing configuration retains legacy mode. Present invalid configuration reports unavailable and never silently enables legacy dispatch. |
| scripts/windows/Connect-PobVmCi.ps1 | Owner-local Check/Enroll for the existing installation. No runtime migration, launcher replacement, VM start, queue mutation or automatic source detachment. |

The existing input names and schemas are retained:

- get_ci_status reports backend vm-ci, the PoB registration, recent attempts, active tasks and source_sync when enrolled. It does not fetch sources or start jobs.
- get_ci_result accepts a run UUID in the existing job_id field. Its run contains the exact revision, per-job states and bounded evidence. A foreign run is indistinguishable from an unknown UUID.
- submit_ci_job returns REFUSED / VM_CI_AUTOMATIC_SOURCE_WATCH in VM mode. A request for one legacy recipe is not silently expanded into the complete workflow. The existing VM CI menu remains the explicit route for manual reruns and cancellation.
- Historical legacy UUIDs remain readable as legacy-history metadata. They do not acquire fresh evidence or shared-workflow status.

PoE1 status, import and calculations retain their existing entry points. The SQLite-based integration is imported only when local CI is enabled. Unavailable VM CI or a changed fetch executable does not disable unrelated calculation tools. The installed ordered tool catalog remains unchanged.

### Receipt limits

PASS requires matching recipe, revision, task identity, binding, timestamps, confirmed termination and the recipe-specific stored evidence. Malformed, missing, oversized or contradictory receipts are UNVERIFIED. An incomplete workflow cannot become PASS. History is capped at 50 runs and active output at 128 tasks; source admission still counts all PoB tasks, including older and unknown states.

The shared controller's Linux records no longer contain every original wire-level pin hash. The reader therefore describes its evidence as LOCAL_CONTROLLER_RECORDS / VERIFIED_CONTRACT; it does not manufacture a new independent pin attestation. Fixed Windows receipts retain their pins, runtime digests and public cases and are compared with the existing complete baselines. Full Windows engine qualification, independent reimport, GUI, game 1.0 and LIVE keep their original limits.

### Source synchronization

The only network source is https://github.com/telldrasilo/PoB-Lab.git and the only watched branch is refs/heads/research/poe2-engine. Neither comes from an RPC argument. A protected local binding identifies the already registered PoB checkout. It must be distinct from the installed runtime and private state.

The registered source must be clean and its watched branch must not be checked out in any worktree. This permits updating only the Git reference while preserving detached HEAD and every working file. Dirty, divergent, partial, grafted, alternate-object, submodule, local URL rewrite or in-progress Git states refuse synchronization. Git hooks, replacement objects, global configuration, interactive credentials and recursive fetching are disabled for the fixed operations.

Do not run ordinary development in this dedicated CI source checkout after enrollment. Use an independent working checkout or branch. If the existing registration points at a currently checked-out research branch, Check reports SOURCE_BRANCH_CHECKED_OUT. Review local work and the actual source identity before a one-time clean detach at the same SHA; the connector does not detach or overwrite it automatically.

Synchronization starts with the enrolled gateway, then checks approximately once per minute with no overlapping fetches. It waits for every PoB task to become terminal and for repos.head to equal the current local watched ref. Network failure is reported and can be checked on the next tick; uncertain process completion is latched until the managed worker has been safely restarted. A cached observation is never a cached PASS.

After fetching, the bridge acquires a short shared BEGIN IMMEDIATE reservation and tries the PoB legacy reservation without waiting. The installed launcher closes admission under that same legacy reservation. Under both reservations the bridge rechecks registration, pending tasks and lifecycle epoch, then performs one bounded git update-ref CAS. It edits no database rows or schema. If the common resident already holds the legacy reservation, the bridge immediately releases shared and waits. Full source inspection and network transfer stay outside these reservations.

The common watcher rechecks its captured source and registration inside its own transaction, so a stale observation cannot enqueue a different revision after this CAS. Existing explicit rerun behavior is unchanged. A requested rerun of an old published revision may still be rejected by the native adapter's exact research-tip requirement.

## Local enrollment

The binding lives only in the existing private PoB state as vm-ci.json. It contains version, registrationId, sourceRoot, gitExecutable, gitSha256 and autoSync. It does not extend workspace/secrets/pob-ci-host.json or alter the shared bindings.

The connector discovers the current release from the single existing VM-CI-Owner task action. It checks the installed manifest, hashed PoB binding, pinned toolchain, unchanged PoB launcher, fixed source registration and existing administrative ACL. It never prints foreign project rows or private local paths. Enroll additionally requires the existing managed gateway to be stopped, admission closed, queues idle and no unresolved update. It creates its own configuration atomically without replacing an existing different configuration.

The default command is Check with automatic synchronization disabled. EnableAutoSync is an explicit local enrollment option after the dedicated-source checks pass:

    powershell.exe -NoProfile -File scripts\windows\Connect-PobVmCi.ps1 -Action Check -EnableAutoSync

    powershell.exe -NoProfile -File scripts\windows\Connect-PobVmCi.ps1 -Action Enroll -EnableAutoSync

These examples must be run from the reviewed immutable PoB candidate by the owner-local environment; they are not proof that either command was executed. Check/Enroll do not install or start the new runtime. Success is CHECKED_NOT_ACTIVE or ENROLLED_NOT_ACTIVE.

The existing shared VM CI directories have administrative ACLs. An ordinary non-elevated gateway may be unable to read the queue or reserve it for synchronization. Preserve these ACLs. The already installed route VM CI → 8 PoB menu → Start MCP provides the existing elevated launch context; actual access must be verified on Windows. Native Check must use the installed administrative ACL contract for shared paths and the existing user-private contract for PoB state.

## Runtime transition contract

The transition used prior runtime `4f3fee64038a18ae1f547dbd634059fcf86432e5` and installed `23b34287403a1e7ad09511b68e59805d2058f533`. The launcher's installed CRLF SHA-256 is `C0889DD43C8EE880A6FF4AE87C1CCBB348FF4BB591561BFC29CFD53931469AAC`, as required by the existing release manifest.

The ordinary Update route cannot install the full current research tree: previously accumulated startup, guest and Windows-control changes cross its protected-path boundary. An isolated topic branch also fails that updater's exact published research-tip requirement. Neither copying a new launcher nor repurposing the diagnostics migration is a valid remedy.

For a future runtime change, review an exact target and use the existing managed Stop/Start after confirming both PoB queues are idle. Verify the closed admission gate, launcher, private state and runtime before checkout. Retain the private migration journal and use its original ID with the reviewed local migration helper for rollback. Keep the checked connector source and previous runtime object available. The rollback operation rechecks the PoB queue, pinned launcher and exact configuration hash before moving the enrollment and restoring the previous runtime.

## Acceptance record

Implementation revision: [72be4df8a620516288f7b5790e2ffc34a045f16e](https://github.com/telldrasilo/PoB-Lab/commit/72be4df8a620516288f7b5790e2ffc34a045f16e). The exact committed tree was checked on Linux with Node v24.22.3. A subsequent evidence-only commit adds this record and the saved log without changing executable files, tests, fixtures or workflow. This section is the single integration evidence record; DEVELOPMENT_STATE links here.

| Check | Actual result |
| --- | --- |
| node scripts/check-source.mjs | PASS on implementation revision |
| node --test tests/*.test.mjs research/poe2/*.test.mjs | 493/493 PASS; fail 0, cancelled 0, skipped 0, todo 0; exit 0 |
| New VM CI focused cases included above | 37 cases: reader 12, synchronization 10, service/startup/RPC 7, enrollment 8 |
| Independent source review | PASS within source scope after correcting lifecycle/CAS serialization, replacement graphs/root identity, optional SQLite loading, enrollment timeout publication and UTF-8 handling |
| git diff --check | PASS |
| Gateway before this transition | `gateway_ready`, PoE1 import/simulation enabled, legacy `LOCAL_FIXED_CI_ONLY` queue idle |

The [complete local UNIT log](evidence/VM_CI_UNIT_72be4df.txt) has SHA256 ee190ecd605dd66c5ef2bb019262ebe9ec6dfee7826bb8ddbaae9ff9d52a7961. It is platform-specific source evidence; it does not replace Windows, real engine/VM or LIVE acceptance.

The [local interoperability receipt](evidence/VM_CI_INTEROP_2026-12-10.json) records the unchanged dependency at dc452951fed6dbafba3076bfc4fec1500dc0910a, imported candidate file hashes and actual observations. Its marker is POB_VM_CI_INTEROP_SYNTHETIC_PASS: one disposable PoB registration, two real controller workflow attempts, eight tasks and eight explicitly synthetic receipt submissions. It exercised actual connect/observe/next/step, source snapshotting, blocked advancement while pending, reference CAS, receipt projection and no duplicate attempt on an unchanged tip. Guest dispatches and network fetches were both zero. This is Linux interoperability UNIT, not evidence that Windows or a VM ran these receipts.


### Native source qualification and runtime transition

On 10 December 2026, the existing controller ran [c83a5c4313d399e2ce64e8a77bbb3c43200e89b4](https://github.com/telldrasilo/PoB-Lab/commit/c83a5c4313d399e2ce64e8a77bbb3c43200e89b4) on both actual VMs. All four tasks in attempt `2d6e285f-ec88-4e6c-905e-178ac7e7adb4` returned `PASS` with confirmed termination. This was the native source qualification preceding installation.

| Task | Executor | Receipt |
| --- | --- | --- |
| Campaign | Ubuntu | `8f709228-dca1-49de-8256-8f25f53a20c2` |
| Endgame | Ubuntu | `04214dab-4c80-4415-a4cf-36f6b2cd4a88` |
| R1 | Ubuntu | `5d01533c-612b-4d34-93c1-7e5e0d7e2aa6` |
| Fixed Windows | Windows | `da7bcb9b-b5cf-4922-8571-10070f3981f8` |

Windows host UNIT on that source revision recorded 454 passed and 40 skipped out of 494. The separately published, independently reviewed Windows-host runtime projection [23b34287403a1e7ad09511b68e59805d2058f533](https://github.com/telldrasilo/PoB-Lab/commit/23b34287403a1e7ad09511b68e59805d2058f533) changes 11 paths from the prior installed revision `4f3fee64038a18ae1f547dbd634059fcf86432e5`. Its exact Windows runtime UNIT including research tests recorded 328 passed and 10 skipped out of 338, with zero failures. The projection retains the pinned PoE1 calculation path and the launcher contract; the broad research tree continues to serve as the source of VM jobs.

The elevated PowerShell 5.1 transition enacted a checked enrollment, exact checkout and existing managed Stop/Start. The host recorded the launcher SHA-256 `C0889DD43C8EE880A6FF4AE87C1CCBB348FF4BB591561BFC29CFD53931469AAC`, unchanged file hashes and ACLs, unchanged engine pins, and the stopped legacy database invariance. The rehearsal restored the old revision and legacy status before reinstalling the accepted projection. The migration helper, its prepare record, checkout record and final status remain in private PoB state.

The installed MCP returned `backend=vm-ci` and all four records above with `VERIFIED_CONTRACT`. The old queue history was still available as `legacy-history`. An explicit legacy submission was refused with `VM_CI_AUTOMATIC_SOURCE_WATCH`. A live call to the existing plugin returned `MEASURED_READ_ONLY` on the pinned public PoE1 fixture, with input unchanged, no save, Life `6728` and TotalDPS `211560.47733333`.

### Routine use

1. With the managed PoB gateway running, publish a fast-forward update to `research/poe2-engine` and keep that published tip fixed until the attempt finishes.
2. In PoB MCP, call `get_ci_status` and confirm `backend=vm-ci`, `registration.observed_revision` and the attempt ID. `WAITING_FOR_CI` defers source changes while PoB has pending or unresolved work. Use the existing VM CI menu for host, VM and queue diagnostics.
3. Call `get_ci_result` with the attempt ID in `job_id`. Check the revision and all four task states. An unverified result needs reconciliation before repeating work. Manual reruns and cancellation use the VM CI menu.

### Unattended acceptance on both VMs

The subsequent GitHub publication [2b0759c2d912251cd1a4f007cf007922b75f8980](https://github.com/telldrasilo/PoB-Lab/commit/2b0759c2d912251cd1a4f007cf007922b75f8980) advanced only the registered research ref. The installed MCP reported `source_sync=UPDATED` at 2026-12-10T15:57:41Z. The detached source HEAD stayed `d0ec10d6f7e687fd30a382e21c1382f73097db46` with a clean worktree. The shared controller created `c4228f4d-a562-4378-84a2-2b58d8d113d1` as one `CHANGE` attempt. Linux Campaign and fixed Windows overlapped.

`get_ci_result` returned the exact published SHA and four `VERIFIED_CONTRACT` receipts with `VERIFIED_STAGES` and confirmed termination.

| Task | Executor | Receipt | Result |
| --- | --- | --- | --- |
| Campaign | Ubuntu | `ee6f01a8-8e2b-4e40-bc3a-d9643215bfc1` | PASS |
| Endgame | Ubuntu | `bfb4c0ec-703c-4bca-b0f5-a981e482fe91` | PASS |
| R1 | Ubuntu | `10036cea-6933-44d3-a8fd-a005881b24cf` | PASS |
| Fixed Windows | Windows | `ae36d93a-f13c-4b91-91cf-d06a5fe02521` | PASS |

After completion the gateway reported `UP_TO_DATE`, zero pending tasks and matching remote, local and observed SHAs. The history still contained exactly one attempt for that SHA after the next synchronization tick.

The installed gateway and its published source are separate revisions. The migration and unattended check used the existing launcher, guest profiles and shared release. The PoE1 live smoke through the existing PoB MCP passed. The fixed Windows recipe retains the qualification limits above.
