# Architecture — draft 3.30 (2026-11-26)

Current draft (#30): the normal gateway uses `Lab.withRealHeadlessRead` and the pinned `PoBLuaApiClient` loaded from the external build; source bytes are bounded, copied into scratch, hash-checked before and after the operation, and scratch is removed. The temporary adapter is prepared in scratch; no upstream pin changes. A separate fresh engine verifies candidate XML before internal persistence. This is the code path in the draft, not a statement about the deployed service.

Default three read-only tools; opt-in fourth `pob_simulate` is isolated and never persists. Internal variant storage under ignored workspace requires separate trusted feature gates, has no public MCP endpoint and is described in [SAFE_EXPORT_330.md](SAFE_EXPORT_330.md). Numeric results are projected/whitelisted; missing stats remain null. Last positive WIN/REIMPORT on 11566e3, newer CI unaccepted; GUI and current owner LIVE unverified. See [operational state](../DEVELOPMENT_STATE.md).

## Historical architecture (2026-11-12; superseded where it conflicts with the draft above)

ChatGPT private plugin → existing authenticated tunnel → local PoB Lab gateway on 127.0.0.1:8765 → new temporary build directory + short-lived MCP stdio client → ianderse/pob-mcp → Path of Building Community Fork headless engine + compatible Lua CLI.

**Trust boundaries:** Gateway requires its own long random bearer token in addition to tunnel authorization; rejects unknown Origin headers; accepts only explicit tool schemas. It never exposes arbitrary upstream operations. The original Builds folder is only used to copy a regular XML file into an OS temporary directory. Each operation initializes a fresh upstream process with POB_DIRECTORY redirected to that directory, serializes engine requests and removes the scratch directory afterward.

**Implementation:** Pure Node 22 JSON-RPC Streamable HTTP-style MVP (POST /mcp, stateless JSON responses), stdio JSON-line MCP client. This transport must be acceptance-tested with the actual ChatGPT plugin before release. Source engines remain external, version-pinned Git checkouts; no modifications to upstream. Offline Trade API disabled.

**Tool scope:** pob_status, pob_list_builds, pob_inspect_build, pob_simulate (bounded changes to flask, level, tree spec, item set and selected config inputs). Results are raw upstream data and provenance, not a polished optimizer or a verified DPS claim. GUI parity, Windows runtime, and tunnel compatibility have not been tested here.

Future: explicit saving of workspace variants, normalized metrics, batch/pareto experiments, scenario snapshots. No new Site required.

## Graphite-compatible private tunnel

Reuse the owner's installed D:\Graphite\tunnel-client\tunnel-client.exe and unmodified D:\Graphite\plot-architect\site\scripts\mcp-local-stdio.mjs. Graphite uses `tunnel-client run --control-plane.tunnel-id <PoB-specific ID> --mcp.command 'node .../mcp-local-stdio.mjs'`. The supervised stdio child forwards authenticated JSON-RPC via HTTP to 127.0.0.1:8765/mcp using its own local PoB token. Do not reuse active Graphite or WoW tunnel IDs. No custom tunnel protocol, additional client binary, Graphite source edit or new Site.
Only status/list/inspect exposed, using pinned PoB headless bridge and cloned XML. Private ChatGPT connector and actual remote call remain unverified until live acceptance.
