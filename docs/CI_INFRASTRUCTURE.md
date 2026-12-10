# PoB-Lab — current CI and verification strategy

Owner-approved unification 2026-12-09. AGENTS.md and REPOSITORY_WORKFLOW.md retain authority and final gates. This does not authorize new enrollment, guest/config/credential/pin/settings changes or installation.

## Primary local route — VM CI

The owner's **VM CI** menu is the primary entry point for enrolled local checks. The installed shared controller watches the registered local `research/poe2-engine` ref. **1 Status** identifies the branch, exact SHA, attempt and active tasks; **5 Show** reads the attempt and its receipts. Published acceptance at `d0ec10d6f7e687fd30a382e21c1382f73097db46` covers the three Linux jobs and the standing fixed Windows job in [the PoB workflow](https://github.com/telldrasilo/PoB-Lab/blob/d0ec10d6f7e687fd30a382e21c1382f73097db46/ci/project.json). This is recorded acceptance for that revision, not a live status observation or a new product deployment.

| Executor | Enrolled PoB scope | Operation |
| --- | --- | --- |
| Ubuntu `PoB-CI` | Campaign, Endgame and full R1, each including UNIT, on the exact published research tip | Existing restricted SSH and separate PoB account; one PoB Linux job at a time |
| Windows `LF-Performance-Lab` | `windows-poe2-fixed`: MSVC, pinned LuaJIT/luautf8, synthetic native checks and complete Oracle25/Mercenary41/Gemling100 baseline comparisons | PowerShell Direct, separate standard PoB account, fresh temporary workspace; the VM stays disconnected from the network |

Linux and Windows jobs are independent and may overlap when resources permit. The shared controller coordinates the enrolled project slots and waits for readiness or memory. A missing Ubuntu connection does not itself prevent an independent Windows job. The [Windows receipt and acceptance scope](https://github.com/telldrasilo/PoB-Lab/blob/8fe755ff5dc5007ff2c27c25b75f76d69a8af63f/docs/POE2_WINDOWS_QUALIFICATION.md#managed-workflow) retain the exact evidence. Standing Windows CI qualification is separate from PoE2 production execution, full Windows regression, GUI and LIVE.

**2 Run** takes the registration ID and selects the current commit. **3 Rerun** takes a completed attempt ID and preserves its original SHA and parent relationship; the selected executor must still admit that revision. **4 Cancel** removes waiting jobs and requests cancellation of active ones. PoB Windows cancellation after native launch waits for the confirmed process outcome. An uncertain result retains its slot and requires reconciliation. Preserve the published research tip until its jobs finish; topic branches and broader revision selection need applicable executor qualification. Duplicate legacy submissions are not a substitute for waiting or reconciliation.

At the recorded installation the watcher observes local Git, not GitHub events: source fetch/publication is separate, and local receipts are not published as GitHub Checks. The current PoB integration work must establish its own source synchronization and result-readback evidence before claiming an unattended GitHub-to-VM-to-chat cycle. The existing shared controller is an external dependency; PoB-side work does not update another project's sources, settings or queues.

For `WAITING_FOR_LAUNCHER`, open **8 PoB menu** and start the managed PoB launcher. For `WAITING_FOR_ADDRESS`, inspect the enrolled Ubuntu VM's IPv4; for `WAITING_FOR_NETWORK_POLICY`, check the permitted local-network mode of the active VPN. Preserve the host-key alias and key when DHCP changes the address. Reconcile an uncertain delivery before any repeat. See [owner operation and diagnostics](https://github.com/telldrasilo/PoB-Lab/blob/8fe755ff5dc5007ff2c27c25b75f76d69a8af63f/docs/CI_DIAGNOSTICS.md#owner-workstation).

## Legacy project queue and installed gateway

The existing PoB MCP tools `get_ci_status`, `submit_ci_job` and `get_ci_result` address a separate durable single-slot queue. Its status does not enumerate the shared VM CI queue. Four Linux recipes remain enrolled: `linux-offline` (source and all Node UNIT), `linux-poe2-engine` (same UNIT plus full synthetic native), `linux-poe2-public-campaign` (same UNIT plus two fixed public cases), and `linux-poe2-public-endgame` (same UNIT plus fixed Gemling). The installed dispatcher admits only the exact current `research/poe2-engine` tip; a duplicate recipe/revision returns its existing record. Do not create a synthetic commit just to retry. The shared controller reserves the legacy queues during its work; do not submit independently into that reserved or unresolved work.

No arbitrary command, path, URL or owner build input is accepted by fixed CI. Existing admission, recovery and history remain binding. See the [legacy dispatcher](https://github.com/telldrasilo/PoB-Lab/blob/b8e1600d0e80d88568265106ed522b7ae133c684/scripts/ci/pob-ci-ssh.sh), [queue](https://github.com/telldrasilo/PoB-Lab/blob/b8e1600d0e80d88568265106ed522b7ae133c684/src/local-ci-queue.mjs), [host adapter](https://github.com/telldrasilo/PoB-Lab/blob/b8e1600d0e80d88568265106ed522b7ae133c684/src/local-ci-ssh.mjs) and [managed lifecycle](https://github.com/telldrasilo/PoB-Lab/blob/b8e1600d0e80d88568265106ed522b7ae133c684/docs/MCP_MANAGED_LIFECYCLE.md). Establish the installed gateway revision and capabilities from its own receipt/health. Shared CI source or acceptance does not establish that a new gateway is installed. Managed updates retain applicable approval, idle-state checks, protected state and rollback.

Existing hosted workflows on PR/main perform Linux/Windows UNIT and real PoE1 Linux/WIN. Live main's four required hosted contexts unchanged. Local CI primary for routine tasks it actually supports; hosted checks remain applicable for release or where no local coverage. Do not register owner hardware as GitHub self-hosted runner. Historical private runner, old quota and hosted migration are not current instructions: [original runbook](https://github.com/telldrasilo/PoB-Lab/blob/b8e1600d0e80d88568265106ed522b7ae133c684/docs/CI_INFRASTRUCTURE.md).

## Intermediate vs final checks

| Change | Sufficient intermediate checks (by impact) | Final acceptance |
| --- | --- | --- |
| Docs/governance only | Consistency, exact common blobs, diff/readback | Required checks on final merge revision still required |
| Pure parser/projection logic | Focused positive/negative UNIT, complete UNIT for package as needed | Applicable complete UNIT and native if affected |
| Narrow mechanic/fixed public case | Relevant existing recipe or independently verified focused test | Full applicable regression at functional milestone |
| Shared engine/IO/dispatch/contract/isolation | Targeted plus complete affected platform/game checks | Both-game/integration and all applicable release gates |
| Persistence/GUI/LIVE/patch | Actual dedicated matching acceptance | Required REIMPORT/WIN/GUI/LIVE/current patch evidence |

Engine recipes already run full UNIT; avoid separate UNIT by default unless early diagnosis materially helps. Never claim unavailable targeted suite executed. Full applicable regression mandatory at significant milestone, shared semantics change, integration/release; no removal of positive/negative cases, source invariance or independent observations. Old evidence remains exact tested SHA; docs-only tree equivalence is not fresh PASS.

## Performance and remaining measurements

The shared VM CI has accepted overlapping PoB/Linux and PoB/Windows operation within the enrolled scope. This does not imply concurrent execution of PoB's three Linux jobs or qualification of every failure/stress case. Historical single-slot timing observations remain in the [pre-VM-CI strategy](https://github.com/telldrasilo/PoB-Lab/blob/d0ec10d6f7e687fd30a382e21c1382f73097db46/docs/CI_INFRASTRUCTURE.md#performance-work-pending); they are not current performance guarantees.

Batch related checks and measure cold/warm preparation before optional caching. The two-tree native schedule has fixed-case acceptance; peak disk usage, remaining quota and pre-existing directory inventory were not measured. Immutable dependency caches or reusable source archives need provenance, platform/toolchain identity and invariance checks. Preserve isolated mutable roots, all numerical/negative cases and original full-suite semantics; cached PASS never replaces execution. New recipes, cache trust, guest/queue/wire changes or installation require applicable review and authority. Further performance work must address a measured need, not become a prerequisite for an independently ready product slice.

## Operations
Use exact status/result; CPU load not completion proof. FAIL/UNVERIFIED/recovery distinct; no force recovery/history deletion/blind retry. Prepare independent scoped work during frozen job. Record evidence once and short handoff. Never use fixed CI as production calculation service.

## Approved A–F delivery improvement candidate

The execution model above supersedes the former single-slot-only operational snapshot. Further A–F improvements remain candidates until separately accepted and installed. FAST: relevant focused syntax/UNIT; ENGINE: affected real native cases; INTEGRATION: applicable complete both-game/shared-contract/Windows and Linux regression; RELEASE: all existing applicable gates, independent review, rollback and exact evidence. Use existing recipes and the shared controller first; no new orchestration platform. Never replace real numerical acceptance with cached PASS.

Prioritize safe same-revision retries with preserved attempt history after confirmed exit, bounded useful diagnostics (failed case, stage, expected/actual, timing; no secrets or raw owner data), and explicit differentiation of product/test/environment/version failures from unverified execution. Do not auto-retry unexplained failures indefinitely. Unknown process exit continues to block unsafe changes, but design separation so an unrelated CI failure need not disable a proven healthy calculation adapter. Maintain exact candidate identity and admitted source; allow broader immutable revision selection only after separate executor review/enrollment. Centralize version-specific fixtures/pins/receipt compatibility without weakening numeric or negative tests. Preserve full applicable release coverage and live main checks. Reuse the existing standing fixed Windows CI route; new production execution or broader enrollment has its own boundary. Avoid repeating already accepted tests merely to update documents.
