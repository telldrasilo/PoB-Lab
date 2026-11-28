# External PoB import — acceptance and operator runbook (#39)

Scope: supplied XML/native PoB code only, no URL fetching or persisted imported build. Code review and CI do not grant permission to deploy. Keep #31/#32 and the existing release gates.

## Draft checks
- npm run check (Linux and Windows): decode/structure/budget, invalid UTF-8, zlib trailing bytes/bomb, HTTP authorization, opt-in and experiments gate, invalid queries/operations.
- Real Linux and Windows smoke: same public fixture as saved source, native zlib code and direct XML, exact digest and complete runtime/selection/numeric comparability (distinct immutable payload proof, not saved-file proof); changed level and readback, repeat baseline, source/catalog invariance. HTTP loopback test uses actual Lab and createHandler (not mock), initialize/tools/list/status/auth/origin and tools/call. Real 3.30 synthetic mastery fixture additionally tests import against engine-produced XML. Independent export/reimport existing regression remains required.
- Record exact candidate SHA and run/job evidence; no claim of owner-local acceptance.

## Owner-local acceptance (only after separate release/deployment authorization)
1. Record installed revision and rollback revision; verify clean checkout and exact tested candidate, all existing pinned components, local token ACL and unchanged Builds. Do not update pins, merge, regenerate secrets or alter tunnel. Use the existing approved rollout mechanism. No automatic commands to update or restart.
2. Once the approved revision is installed, start via existing scripts/start-readonly-mcp.ps1 with -EnableImports and, if experiments are explicitly desired, -EnableExperiments. The latter is required for the complete smoke below. Default invocation still does not expose import. Existing tunnel remains unchanged. No public port.
3. In the actual installed project directory, run `node scripts/verify-local-import.mjs` against the already-running loopback gateway on port 8765. Reads only the existing token (never printed), fixed vendored public fixture, uses local MCP; no writes or arbitrary URLs. It checks authentication, catalog, status, encoded/direct input, isolated level experiment and repeated baseline, unchanged catalog and exact source SHA. Output includes actual runtime fingerprint, not local paths or build list. A failure is not a reason to disable gates.
4. Refresh the existing private ChatGPT plugin's tool schema through its normal configuration workflow as needed; verify actual tool discovery includes pob_import_build and status reports can_import=true plus known revision. Loopback smoke is not LIVE. Do not create a replacement plugin, change credentials or open a new tunnel.
5. From ChatGPT call the actual import tool with a public 3.30 code from the chosen guide, compare engine stats/selection/config to GUI with identical input and runtime. Verify a single allowlisted experiment and repeat unmodified baseline. Compare SHA and context; confirm original files unchanged. Record only sanitized evidence, no private XML or raw token. GUI and LIVE are separately required.
6. Roll back to recorded accepted revision/launcher flags if any failure; no owner Builds edits.

Input limit is 60,000 UTF-8 bytes and entire JSON-RPC body <=64 KiB; use native PoB export code for large XML. If even compressed code exceeds the limit, fail explicitly, do not split or truncate. For links use actual code provided by the author or separately obtained contents; the local server never fetches URLs.
