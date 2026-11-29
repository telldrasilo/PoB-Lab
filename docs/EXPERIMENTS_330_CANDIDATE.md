# PoB 3.30 experiment candidate
- Pins: PoB v2.68.1 and pob-mcp 1acd6d8; LuaJIT unchanged.
- Default: existing three-tool read-only launcher and tunnel unchanged. Explicit -EnableExperiments on both scripts makes a fourth bounded tool available locally. The ChatGPT plugin's published schema remains unchanged until separately refreshed.
- The tool loads a private XML copy, parses user-supplied gear, rejects unknown mod lines, applies a bounded batch in a fresh process and verifies readback. No arbitrary paths, save, export, upstream passthrough, trade or credentials. The original is hash-checked before returning results. Items may violate game requirements or affix legality; this is a calculator, not a crafting validator.
- Acceptance: real Windows smoke including valid gear substitution, multi-change batch, unparsed mod rejection, source invariance, existing read-only regression. GUI numerical parity and 3.30 skill-specific scenarios remain unverified. Do not deploy this branch as a replacement for the current launcher before checks pass.
- Rollback: switch repository back to main and run prepare-upstream.ps1 to restore old pinned vendor revisions. No Graphite/WoW changes.
