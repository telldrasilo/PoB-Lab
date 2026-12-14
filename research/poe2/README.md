# PoE 2 independent local MCP research process

> **Historical prototype (2026-12-09):** This records the original status-only stdio research process. The prototype itself cannot calculate builds; this is not a statement about deployed PoE2 capabilities. For ordinary work start at the [project README](../../README.md), [primary integration contract](../../docs/POE2_IMPORT_INTEGRATION.md) and [research criteria](../../docs/POE2_RESEARCH_ROADMAP.md). Do not restart or enroll the historical prototype for normal product calculations.

Issue #44, branch research/poe2-engine. Owner approved independent local servers with eventual unified Gateway and plugin. No changes to PoE 1 server, launcher, tunnel or existing tool contracts.

## Run in an isolated checkout (Node >=22)
- `node research/poe2/server.mjs`: local newline-delimited JSON-RPC stdio; no TCP listener. Use a supervising local client, not direct network exposure.
- `node --test research/poe2/server.test.mjs`: standalone tests. No dependencies beyond Node builtins.
- Only tool: pob2_status. It reports engineReady=false, calculation=UNAVAILABLE, no claimed game patch. No external data or vendor code.

Transport is research-only: protocol 2025-03-26, initialize/initialized/ping/list/call, bounded input (16 KiB frame, 1 MiB session, 256 messages), strict tool allowlist and no paths. Not a complete MCP conformance/security audit; no duplicate JSON-member detection, long-lived session semantics or actual client/Windows acceptance yet. No owner file access, engine spawn, upstream RPC, network, secrets or persistence.

## Evidence
Actual Node v22.16.0 Linux container syntax check and node --test: 7/7 pass, 0 failed/skipped, including child stdio handshake, negative methods/arguments, malformed and unterminated frames and quota. Tested source Git blob 3ce987194cfb9fe79f3ba147c73b33a3d1c89f32; test blob 0a46bcaa7d492f7bcdc49807a9c0d98de40ed761. Windows/CI/GUI/LIVE and real PoB2 engine NOT RUN. Container Git remote lookup failed DNS (Could not resolve host github.com), LuaJIT executable absent. Do not treat source observations as installed runtime. R1 remains gated by independent pin/closure approval and actual isolated real-engine test. No production integration or owner installation.
