# Managed MCP lifecycle

Use the existing **PoB Lab** shortcut and **1 Start MCP**. The installed [controller](../scripts/windows/ManagedPoBLauncher.ps1) is separate from the checked-out runtime. Verify the actual launcher, status, active checkout, worker, admission and ordered catalog. A Last update receipt can predate a separate authorized migration. See [current evidence](../DEVELOPMENT_STATE.md).

## Choose the operation

- To update the desktop application or prepare sources, use [quick update](POB_QUICK_UPDATE.md). The standalone [helper](../scripts/pob-update/quick-update.mjs) does not stop MCP, load in the server, grant release eligibility or switch an engine.
- For ordinary use, Start requests PoE2 imports by default. The worker receives an explicit flag. The direct server startup still needs explicit opt-in. Actual actions depend on trusted [bindings](POE2_IMPORT_INTEGRATION.md). A running transport alone cannot establish LIVE. Verify the desired plugin operation.
- **6 Update MCP** is for approved compatible Lab code. The controller fetches only the exact approved main tip and updates the Windows gateway checkout. It does not deploy the separately admitted Ubuntu project code. When a change touches the PoE2 calculation worker or its project files, follow the [coordinated gateway and guest rollout](POE2_IMPORT_INTEGRATION.md#primary-profile-and-operation-contract) for that same revision, even when the PoB engine pin stays unchanged. Pin, launcher, admission, transport and other protected changes require a separately accepted migration. Keep the original shortcut, credentials, working program, runtime, profiles and rollback material. The [first transition](POE2_RELEASE_TRANSITION.md) is historical.

## Admission, drain and stop

1. Use the existing lifecycle mutex and [MCP admission generation](../scripts/mcp-admission.mjs). The managed product uses `mcp-admission.epoch`. It does not open a CI database. Leave legacy epochs, queues and enrollments untouched.
2. Verify the owned worker, profile, epoch and authenticated health. Close admission before draining. Wait for CLOSED and zero active RPCs through actual completion, including disconnected calls. Keep credentials, paths and the epoch private.
3. The [drain budget](../scripts/windows/ManagedUpdate.ps1) is 60 seconds for the legacy profile and 420 seconds with PoE2 imports. Signal only the verified owned process after drain. Confirm exit, listener release and stopped state separately. A timeout requires recovery review. Preserve Windows Job containment and never terminate an ambiguous listener.

## Runtime update and recovery

[Managed Update](../scripts/windows/ManagedUpdate.ps1) verifies the origin, branch, exact revision, ancestry, clean files and protected change boundaries before changing the checkout. It preserves the prior revision and running state, verifies the protected snapshot, and checks source, pinned dependencies and the complete fixed Node suite. Protected program, startup, guest and dependency changes stay outside this ordinary update route.

Restore the prior clean runtime and running state only after a known failure, confirmed stop and unchanged private state. A timeout, uncertain process exit, unknown checkout or protected-state change requires recovery review. The bounded local receipt distinguishes OFFLINE_PASS, DEFERRED, FAILED with restoration details and RECOVERY_REQUIRED. Record any skipped Windows cases explicitly. Check real calculations and LIVE separately.

Controller replacement follows [its own checks](../scripts/windows/Install-ManagedPoBLauncher.ps1), including the approved runtime, verified stop, previous program backup, preserved shortcut and recovery path. Keep the [prior lifecycle, CI-specific and migration records](https://github.com/telldrasilo/PoB-Lab/blob/00be3630e42fdbe67958483ffc8666fc8b255aec/docs/MCP_MANAGED_LIFECYCLE.md) for their original scope. They do not describe the normal managed product's startup requirements.
