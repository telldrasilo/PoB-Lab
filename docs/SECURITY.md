# Security

## Draft 3.30 controls (2026-11-26)

- The pinned headless path uses a 90-second per-client timeout; the legacy stdio path uses 45 seconds. Neither is proof of a hard end-to-end timeout or subprocess-tree cleanup.
- Source XML: strict bounded UTF-8, 5 MiB, no DTD/entity declarations or explicit XInclude namespace, regular single-link file and before/after identity/hash checks. These checks are defense in depth, not an atomic guarantee against hostile Windows reparse/TOCTOU or a full parser/decompression audit.
- Gateway: 64 KiB request cap, bearer and Origin checks, explicit schemas; malformed UTF-8, nonfinite JSON-RPC IDs and explicit null tool arguments rejected in the draft. Valid omitted arguments and protocol-level _meta remain supported. Targeted Linux HTTP test on e55fc31; full CI not accepted.
- Default read-only mode has three tools; explicit operator-local opt-in adds bounded isolated simulations, no source writes. Private variant persistence is internal-only, separate gated workspace, independent engine reimport, exclusive creation, bounded manifest/catalog, verified readback and fail-closed rollback. See [SAFE_EXPORT_330.md](SAFE_EXPORT_330.md).
- Pinned bridge environment: actual upstream 1acd6d8 merges process.env before options.env. Draft 24d284d masks non-runtime inherited keys (including gateway credentials) from the LuaJIT spawn snapshot, preserves upstream-generated search paths, forces scratch and disables Trade; legacy direct spawn uses a runtime allowlist. Tests exercise real synthetic child processes, not Windows PoB startup. This is not OS sandboxing or protection against arbitrary runtime changes to the parent environment. Recheck when pins change. Pinned upstream still logs stderr and optional debug stdout in the parent and has an unbounded stdout buffer; these remain audit items.
- Legacy stdio path (f399a39): 16 MiB per line, 64 MiB cumulative stdout+stderr per session, one in-flight RPC, fixed per-request deadline, sanitized errors and a bounded wait for direct child close. Exact source and synthetic subprocess tests passed on Linux Node 22.16.0 (5/5); Windows and primary pinned Lua client are not covered by this evidence. Pinned Lua client still resets the timeout per line, logs raw stderr and may log stdout, and does not await process close; full primary bridge hardening remains pending. No hard subprocess-tree termination claim.
- The public gateway does not expose importCode. Pinned upstream importCode has a 64 MiB decompression output cap, but the public XML path uses loadBuildXml and the existing 5 MiB preflight. Actual native Lua XML parser and other engine decode paths still need review.
- Pinned Lua parser source is runtime/lua/xml.lua at a41fec6: global comment removal, nonrecursive five-entity replacement, iterative parse stack and recursive ComposeXML. Draft 0fe8044 adds input/export preflight limits: 64 nesting levels including root/leaf, 100000 raw '<' markers, 64 KiB per tag, bounded references outside comments/CDATA and repeated declaration/XInclude checks after comment removal. No XML rewriting or replacement of engine syntax validation. This is conservative PoB-specific policy, not a full XML parser or guaranteed wall-clock/memory bound. Real compatibility requires WIN/REIMPORT.
- Source catalog draft 1de6cfa bounds all directory entries to 4096 (including unrelated entries), returns up to 150 sorted safe ordinary single-link XML names <=5 MiB without opening contents; reserved Windows device basenames are rejected before filesystem access. Snapshot only; all actual source and race checks still apply. Combined targeted Linux 8/8 PASS, Windows unverified.
- The latest product CI does not provide usable logs; last accepted baseline 11566e3. Windows ACL/reparse, actual disk-full/crash, full parser/decompression and subprocess environment/output/cleanup audit, GUI and owner LIVE remain open. Do not treat the targeted test results as full security acceptance. No credentials, Trade API, public persistence, deployment or upstream pin changes.

## Historical 2026-11-12 security notes (read with current draft controls above)

- Only bind 127.0.0.1; use the existing owner-authenticated tunnel with TLS; never expose an unauthenticated PoB endpoint.
- Separate 24+ character application bearer token supplied by process env/Windows secret store, never GitHub. Reject unapproved Origin.
- Only allow a single regular, non-symlink XML basename from an explicit local directory (max 5 MB). Reject traversal, separators and unexpected filenames.
- Every analysis clones to a fresh temporary directory; upstream POB_DIRECTORY points only there. Source builds are never written or overwritten.
- Restrict public tools to explicit schemas. Maximum eight changes per simulation, single engine job, 45-second upstream call timeout, 64KB HTTP body limit. No arbitrary Lua, JS, filesystem paths or shell from ChatGPT.
- Disable upstream Trade API and never pass PoE account cookies. Redact internal path/error detail from public errors.
- Record PoB version, upstream revision, active spec and config. Never assert same-version GUI parity without actual confirmation.
- Verified: real pinned LuaJIT/PoB calculation and scratch tree restore on user's Windows (synthetic XML, 2026-11-12). Unverified: actual user's saved build against GUI, tunnel identity, plugin interoperability, PoE 3.30.

- `scripts/capture-parity.ps1` only opens explicitly named XML files. A no-argument call lists candidates' names/locations, without parsing contents. It uses a private temporary POB_DIRECTORY and verifies SHA-256 before/after. JSON report is generated solely in ignored `workspace/parity/` and intentionally excludes full XML, equipment text, saved-build path, user/account identifiers and credentials. Never copy local reports to public CI or GitHub; share only a chosen summary when debugging.


- **Local experiment harness (manual CLI only):** `capture-parity.ps1 -Experiments` performs single-parameter trials on a private OS temp copy of one explicitly selected regular XML, checks source SHA-256 before/after and scratch SHA, runs each mutation in a fresh headless process, verifies state readback, disables Trade/API cookies and stores only scalar metrics/metadata in gitignored `workspace/experiments/`. This does NOT modify the gateway's mutation-approval gate, or persist candidate XML files. Never attach user reports/gear/paths to GitHub.


- **Detailed structured audit:** `capture-parity.ps1 -Inventory` never edits or exports the user's build, and never calls Lua mutation methods. Its full report includes local equipment raw mod lines and must remain in ignored `workspace/inventory/`. The CLI emits only a limited count-based summary and supported gem measurement hypotheses; do not attach raw user item data to public PRs/issues. Source bytes are SHA-256 checked at the end; no report is written if the saved file changes.
- Audit proposals have no authorized effect: `PROPOSED_NOT_EXECUTED` is **not** PoB compatibility, feasibility, price, or DPS evidence. No change to the gateway's `POBLAB_APPROVED_ENGINE` gate.


- **Gem measurement tool:** operator-local explicit `-GemTrials` runs against a copy of one explicitly supplied regular XML, with a fresh PoB process for each bounded level/quality variant. The original XML and temporary copy hashes must be unchanged. The main skill-group selection and every *other* gem's index/name/level/quality are verified after each edit. The report is limited to observed gem names, levels, calculated scalar deltas and safety warnings under ignored `workspace/gem-trials/`. It does not write gear or raw XML and never turns on the MCP mutation gate.

## Graphite tunnel reuse / read-only gate

- Existing official Graphite tunnel-client and existing Graphite stdio MCP HTTP bridge only; no Graphite modification, no conflict with active Graphite/WoW tunnel IDs.
- PoB bearer token random, stored in gitignored workspace/secrets under protected Windows ACL; control-plane API key remains in operator terminal environment, never argv, GitHub or responses.
- Local loopback gateway publishes only status/list/inspect, rejects unknown tools, unsafe origins, paths and oversized inputs. No raw XML, item modifier strings, arbitrary configurations or simulations.
- Gateway item-affix projection scans only a bounded prefix of `item.raw` locally and emits at most 16 positive numeric values per item under static, exact-match stat identifiers; all original text and unknown affixes are discarded. This is incomplete observed item evidence, not full item stats or an optimizer.
- No ChatGPT connection claim until both local read-only real-engine smoke and private tunnel/connector call succeed. PoE 3.30 not verified.

## Primary transport and exact mutation boundary update
The production pinned transport directly owns spawn, bounds line/output/request budgets, uses fixed request/session deadlines and UUID-correlated replies, sanitizes diagnostics, and confirms direct-child close. b68a04f real Linux engine and REIMPORT PASS, Linux UNIT 105/105; Windows remains blocked. The draft ffab947 disables batch auto-equip, checks PoB slot visibility/compatibility and verifies unrelated occupied slots and exact passive tree deltas at operation boundaries. Engine legality beyond these checks and Windows hostile filesystem behavior remain unverified. Current CI required; no deployment.
