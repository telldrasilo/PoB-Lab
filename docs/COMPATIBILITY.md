# Compatibility: PoE 3.29 → 3.30

2026-11-12: PoE 3.30 has not launched. Upstream ianderse/pob-mcp currently documents PoE 3.29 support, NOT verified 3.30 support.

To enable simulation on any installed engine: record PoB revision SHA, pob-mcp SHA, Lua CLI version/architecture; compile-test Modules/Main.lua syntax using the exact Lua executable; run lua_start and lua_get_capabilities; load synthetic XML; compare life, mana, DPS, block and max-hit with desktop PoB for identical active skill, passive tree, item set and enemy config; verify rollback leaves the original file unchanged. Store evidence in a short compatibility record.

POBLAB_APPROVED_ENGINE is an explicit local operator gate, NOT an automatically validated certificate. Keep it empty until tests pass. The gateway can inspect XML without it, but refuses simulation. For 3.30, repeat the full matrix. If incompatible, remain XML-only rather than silently mixing 3.29 output with 3.30 data.
