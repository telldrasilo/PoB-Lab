# Compatibility: PoE 3.29 → 3.30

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
