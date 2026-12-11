# Managed MCP lifecycle

Use the existing Windows [managed launcher](../scripts/windows/ManagedPoBLauncher.ps1). Its installed controller is separate from the checked-out runtime. Check [current state](../DEVELOPMENT_STATE.md), the local launcher status and the last update receipt before deciding which capabilities are actually available. The [CI contract](CI_INFRASTRUCTURE.md) defines the enrolled recipes.

## Existing operator route

The menu provides Start MCP, Ubuntu SSH, Stop, Status, Restart, Update MCP, Last update and Exit. Start verifies the clean detached runtime, worker identity, local listener, health and ordered catalog. A transport process can start before the remote plugin becomes available. Verify LIVE independently. Refuse a foreign or ambiguous listener without terminating it.

The installed launcher accepts a reviewed full research SHA. The release-controller source in this PR fetches only `refs/heads/main` and requires its exact tip to match the approved revision. Installing that controller and migrating the first release are separate decisions. Keep the working controller, original shortcut backup, token, existing tunnel identity, pins and data. See the [proposed installation manifest](POE2_RELEASE_TRANSITION.md).

## Admission, drain and stop

1. Hold the lifecycle mutex. The [admission transaction](../src/local-ci-admission.mjs) uses the existing private database and the same immediate locking discipline as submission and claim. Opening or closing admission refuses queued, claimed or unresolved jobs. On refusal keep the epoch unchanged and defer the update.
2. Close the current generation before draining. Only a successful open creates a fresh epoch. Pass the explicit generation only to the managed CI profile. Missing or malformed managed state keeps admission closed. A stale worker or a profile without CI cannot reopen enrolled state. The legacy profile without enrollment state remains distinct.
3. Reject new requests during maintenance. [Request accounting](../src/request-drain.mjs) retains admitted RPCs through actual completion even on disconnect. The authenticated local health response must show CLOSED and zero active calls before the launcher signals its owned worker. Preserve authentication and limits. Never release private paths, credentials or the epoch.
4. Verify worker identity, exit and port state separately. Retain the Windows Job boundary and descendant checks. A drain timeout or uncertain completion requires review. Do not signal an unverified process or clear the queue.

## Runtime update and recovery

[Managed Update](../scripts/windows/ManagedUpdate.ps1) verifies the origin, branch, exact revision, ancestry, clean files and protected change boundaries before changing the checkout. It preserves the prior revision and running state, verifies the protected snapshot, and checks source, pinned dependencies and the complete fixed Node suite. Protected program, startup, guest and dependency changes stay outside this ordinary update route.

Restore the prior clean runtime and running state only after a known failure, confirmed stop and unchanged private state. A timeout, uncertain process exit, unknown checkout or protected-state change requires recovery review. The bounded local receipt distinguishes OFFLINE_PASS, DEFERRED, FAILED with restoration details and RECOVERY_REQUIRED. Record any skipped Windows cases explicitly. Check real calculations and LIVE separately.

[Controller installation](../scripts/windows/Install-ManagedPoBLauncher.ps1) has its own reviewed target, native Check, verified stop, idle queue, existing shortcut backup and rollback. The Check uses synthetic Windows cases. Controller rollback requires confirmed stop and idle state and preserves the runtime revision.

## Prepared extensions

The [PoE2 startup profile](POE2_IMPORT_INTEGRATION.md) is disabled by default. Its worker record must retain the explicit opt-in across restarts. Legacy records remain disabled. The prepared monotonic drain budget is 60 seconds for legacy and 420 seconds for PoE2. Native acceptance is separate. The [diagnostics transition](CI_DIAGNOSTICS.md) preserves installed program bytes and governs its own exact incident, evidence and installation steps. An unresolved CI row still prevents ordinary Stop or Update.

## Historical evidence

The [original U1–U3 record](https://github.com/telldrasilo/PoB-Lab/blob/f8d8a9f4153956e603330dcc4c5efa21abe2c6d8/docs/MCP_MANAGED_LIFECYCLE.md) preserves exact transaction fixtures, one-time bootstrapping and outstanding acceptance criteria. The [combined activation](https://github.com/telldrasilo/PoB-Lab/blob/f8d8a9f4153956e603330dcc4c5efa21abe2c6d8/docs/MCP_MANAGED_LIFECYCLE.md#L51-L54) and [managed Update receipt](https://github.com/telldrasilo/PoB-Lab/issues/44#issuecomment-7545964469) supersede the earlier plan to recover the legacy launcher source. Neither step needs replay for ordinary use.
