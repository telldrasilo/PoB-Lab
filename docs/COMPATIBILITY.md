# Compatibility: PoE 3.29 → 3.30

The sections below retain revision-specific compatibility and qualification evidence. "Current" in a dated heading refers to that checkpoint. For present scope consult the [pinned source](UPSTREAM_LOCK.json), [tool contracts](TOOL_CONTRACTS.md), [handoff](../DEVELOPMENT_STATE.md) and real installed evidence; do not promote earlier PASS or outstanding status to a different revision.

## Current verified evidence (2026-11-30)

Accepted stable main 70dfa4a retains the four post-merge checks. Draft d2f9a2035d985148eec8fa824190551971a663d8 passed Linux/Windows UNIT 178/178 and real Linux/Windows plus independent reimport ([Linux job](https://github.com/telldrasilo/PoB-Lab/actions/runs/46366894504/job/141674558607), [Windows job](https://github.com/telldrasilo/PoB-Lab/actions/runs/46366894393/job/141674609528)). Both logs confirm standalone effective Ignite config and reimport, baseline comparisons, external source snapshot, and the following current-pin item results:

- #13: stock upstream disposable negative fixture using valid Kaom's Sign Iron Ring text with an unknown slot reaches slot validation, inserts a new item and auto-equips Ring 1 despite the error. Exact markers REAL_UPSTREAM_UNKNOWN_SLOT_PARTIAL_INSERT_AND_AUTOEQUIP_REPRODUCED and REAL_PROJECT_UNKNOWN_SLOT_REJECTED_BEFORE_ENGINE_PASSED. The project validator rejects the same request before applying it; the synthetic source hash is unchanged. No upstream fix or full upstream suite PASS is claimed.
- #23/#31: canonical Granite armour 638 -> 2438; Jade evasion 1745 -> 4025; Quicksilver movement multiplier 1.49 -> 1.89 in synthetic fixtures on both platforms. Both active states survive verified reimport; exact-slot and incompatible item negative cases pass. Existing owner deployment also has sequential and parallel-submission baseline/rollback evidence; actual overlapping LIVE engine execution, historical discrepancy cause and matching GUI parity remain unverified. No owner values or filenames in this record.

Current draft fc70674 is not accepted: both UNIT passed, Linux real and Windows real pending at observation. Earlier 160a59a real Linux failed on missing top-level attack Ignite chance; per-active-hand readback repair requires fresh real tests. New draft is not deployed. Historical notes below are retained as history, not current status.


## Release stabilization evidence (2026-11-29)

Full real pinned Linux and independent REIMPORT passed at `a31fbb5` ([job](https://github.com/telldrasilo/PoB-Lab/actions/runs/46269457683/job/141366853020)), including multipart MAIN/CALCS skill selection, current-tree masteries, cluster operations, compound tree/gear/gems, offline import, authenticated loopback MCP and private variant storage. UNIT 165/165. The feature-freeze boundary `208a2f2` has fresh Linux UNIT 165/165; its full engine regression is pending at this observation. Windows UNIT/WIN/REIMPORT, GUI and owner LIVE must be verified separately on the applicable revision. See [release stabilization](RELEASE_STABILIZATION.md).

## Historical draft evidence (2026-11-26)

The frozen 3.30 candidate uses PoB `a41fec6` (v2.68.1), pob-mcp `1acd6d8`, LuaJIT `63c8f1a`; exact full SHAs are in UPSTREAM_LOCK.json. The last fully accepted product baseline is `11566e3`: UNIT 45628858849 and WIN 45628858699, with actual independent REIMPORT markers for paid Bloodline, two masteries, both flask states and private XML write/checksum/list. Synthetic fixtures only; neither owner GUI parity nor current owner LIVE is established. Linux UNIT has since recovered on the owner VM: PR head `d685a7dc314c947eb4cb76be9e814604ef2dca71`, merge checkout `5484162` (base `34a17830b6f315a89bb4dfa0384724e1415a6efd`), run 45828262594/job 139946644013, Node 22.23.5, 87 passed/0 failed/0 skipped after reboot with VPN active. Current Windows UNIT and WIN still fail before execution (jobs 139946646337 and 139937970158, no steps); no fresh Windows or REIMPORT acceptance. Linux headless is UNVERIFIED and must use the same pins and positive/negative fixture invariants before being credited as a distinct Linux engine result. See [CI infrastructure](CI_INFRASTRUCTURE.md). The older 3.29 notes below describe history, not current pinned versions.

Draft launcher checks exact pins and defaults to three read-only tools. `-EnableExperiments` adds bounded isolated `pob_simulate`; legacy `POBLAB_APPROVED_ENGINE` is not its opt-in gate. Do not activate or deploy based on historical parity. See [operational state](../DEVELOPMENT_STATE.md) and [roadmap](AUTONOMOUS_ROADMAP_330.md).

## Historical 2026-11-12 evidence

2026-11-12: PoE 3.30 has not launched. Upstream ianderse/pob-mcp currently documents PoE 3.29 support, NOT verified 3.30 support.

To enable simulation on any installed engine: record PoB revision SHA, pob-mcp SHA, Lua CLI version/architecture; compile-test Modules/Main.lua syntax using the exact Lua executable; run lua_start and lua_get_capabilities; load synthetic XML; compare life, mana, DPS, block and max-hit with desktop PoB for identical active skill, passive tree, item set and enemy config; verify rollback leaves the original file unchanged. Store evidence in a short compatibility record.

POBLAB_APPROVED_ENGINE is an explicit local operator gate, NOT an automatically validated certificate. Keep it empty until tests pass. The gateway can inspect XML without it, but refuses simulation. For 3.30, repeat the full matrix. If incompatible, remain XML-only rather than silently mixing 3.29 output with 3.30 data.

## Headless Lua magic-header compatibility (2026-11-12)

Pinned stock PoB's `src/HeadlessWrapper.lua` begins with `#@`, and `src/Launch.lua` with `#@ SimpleGraphic`. The native PoB SimpleGraphic script loader understands these headers, but standalone LuaJIT errors on `unexpected symbol near '#'`. That failure is unrelated to syntax extensions such as `+=`.

PoB Lab supplies `scripts/lua/headless-compat.lua` through process-scoped `LUA_INIT=@<absolute-path>`. It intercepts `loadfile` and `dofile` for a tightly allowlisted set of official PoB script names and converts **only a recognized first-line header** to a Lua comment in memory. The original files are never edited; all other scripts use native Lua functions. A synthetic Windows CI test proves the loader works with the pinned LuaJIT, but real PoB start/stats still require the owner's local smoke.

This shim is a temporary compatibility layer, not a general PoB source preprocessor. Reassess it when the pinned engine changes (especially for PoE 3.30). Remove the shim if no longer necessary; fail closed for unexpected markers.

## Real frozen engine regression (GitHub Actions)

The 2026-11-12 Windows integration run using PoB `a69391d`, pob-mcp `67c3404` and LuaJIT `63c8f1a` successfully started the real bridge after the `#@` shim. The upstream extended `tests/smoke/bridge.mjs` then failed at a *negative item-insertion assertion* on line 147: the pinned PoB rejected the malformed test item text before reaching the intentionally invalid equipment slot. This is a real compatibility limitation for `add_item`/item-text parsing, not evidence that the PoB calculation engine failed to launch.

Our acceptance smoke now uses the narrower `scripts/verify-headless-core.mjs`, which explicitly checks: real build import, numerically computed Life and Arc DPS, skill selection, passive tree mutation and restoration, and unchanged fixture SHA-256. Do not mark the entire upstream suite or item modification as passed. Revisit item-text compatibility before exposing item optimization through ChatGPT.

The dedicated `.github/workflows/engine-smoke.yml` runs these checks on a Windows runner for changes to bridge-critical files, using the same pinned upstream commits. GUI/headless numerical parity against desktop PoB remains a separate gate.
