# PoB Lab 3.30 — autonomous delivery roadmap (2026-11-24)

## Objective and operating contract
Ship a useful **private** PoE build laboratory: real pinned PoB calculations, bounded scenario experiments, survivability-first optimization, reproducible candidate variants, safe XML export, and eventual owner-local ChatGPT plugin use. Keep source Builds XML immutable. Draft branches only; no merge into main, no deployment, no new credentials or trade enablement without explicit authorization. An hourly run is time-boxed; it must make multiple concrete steps and resume from this document next hour.

## Evidence classes (never conflate)
- UNIT: Node 22 tests pass.
- WIN: frozen PoB/LuaJIT/pob-mcp headless on Windows passes real fixture and operation readback.
- REIMPORT: candidate XML loads in **independent fresh** engine and preserves tree/masteries/spec/item set/gems/config/equipment/scalar metrics.
- GUI: owner desktop PoB agrees for matching skill part, enemy, config, tree, item set, flasks, version.
- LIVE: deployed private ChatGPT plugin/tunnel actually invokes the current tool contract on the owner's Windows PC.
A skip because the fixture lacks a mastery/Bloodline is **not** positive coverage.

## Current inventory
- Existing draft PR stack: #22 item/batch engine → #24 correctness → #25 bounded research → #26 stat weights → #27 Bloodline diagnostics → #28 spec/item-set selection → #29 mastery effect → #30 internal XML capture/reimport.
- Four project tools (not 114 upstream passthrough): pob_status, pob_list_builds, pob_inspect_build, pob_simulate. Existing deployment may lag draft branch; do not claim current functionality is deployed.
- Upstream pinned ianderse/pob-mcp advertises 114 tool schemas: build analysis, file watching, comparison, tree path/connectivity, spec/item sets, anoints, timeless, gem/socket group management, optimization, defensive analysis, validation, crafting affix lookup, export/snapshots, market/trade, and league planning. Evaluate each by actual behavior and risk, not description. Keep trade off by default.
- Confirmed WIN on #28; #29 older commit WIN; #30 XML reimport fails with EXPORT_REIMPORT_MISMATCH, diagnostics added in 9033c89. Unit success does not clear #30.

## P0 — make the foundation correct (first available runs)
- [x] Resolve field-specific EXPORT_REIMPORT_MISMATCH without relaxing genuine invariants; positive UNIT and WIN on 91c8a30 (runs 45536795733 / 45536795752). Continue regression checks for new changes.
- [ ] Test independent fresh-engine reimport with explicit fixture: class, primary/secondary ascendancy, allocated nodes, masteries, active spec/item set, equipped items/flasks, gem groups, scenario, numeric stats. Include intentionally corrupted XML and mismatched states; fail closed.
- [x] Real 3.30 two-allocated-mastery fixture: mutate one effect, preserve other effects and all allocated nodes; independent reimport confirmed on 91c8a30 WIN 45536795752. Legacy-fixture skip is not counted as coverage.
- [ ] Bloodline: inspect pinned engine data and 3.30 version, obtain legitimate Bloodline fixture, distinguish fixture lacking a Bloodline from engine lacking support, validate primary/secondary ascendancy and tree transitions; never invent an ascendancy.
- [ ] CI: ensure both workflows run on relevant file changes; Node --check all changed modules; deterministic unit + Windows smoke; failure diagnostics redacted; pin verification.
- [ ] Security review: XML entity/size/decompression handling, symlink/reparse/hardlink and TOCTOU on Windows, path traversal, origin/token, JSON schema, concurrency, timeouts, upstream stdout/stderr leakage, temp cleanup, secrets, no trade.

## P1 — safe usable variant artifacts
- [ ] Design *separate* ignored output workspace, generated filename and exclusive create (wx), no arbitrary destination or overwrites, safe ACL, bounded retention, atomic close and SHA-256.
- [ ] Export only after independent reimport verification; return sanitized variant ID, checksum, summary, provenance, and explicit GUI-parity status; never return raw XML through chat by default.
- [ ] Add safe list/inspect/export retrieval contract (if actually needed), tests for collisions, concurrency, permission failure, bad XML, storage full, cancellation, rollback, source SHA invariance.
- [ ] Reproducible experiment manifest: pinned engine SHA, source digest, active spec/item set, config, skill part, enemy, changes, observed before/after and warning flags.
- [ ] Regression across legacy fixtures, 3.30 representative character, multi-spec/item-set, masteries, Bloodline, item replacements, gem changes.
- [ ] Update README, contracts, compatibility and architecture from stale read-only prose; separate code in draft from live deployment.

## P2 — build optimizer focused on survivability
- [ ] Defensive model with avoidance (block/spell block, evasion, suppression), mitigation (armour, resistances, max res, PDR, damage conversion), recovery (regen, leech, recoup, ES recharge), resource sustain (mana/ES), ailment/curse/stun protection, flask uptime assumptions.
- [ ] Display **maximum hit** by physical/fire/cold/lightning/chaos when engine exposes it, otherwise null; do not treat EHP as max-hit or model conditional buffs as permanent.
- [ ] Scenario matrix: mapping vs pinnacle/uber, flasks on/off, charges, buffs, shock, enemy level, boss mode, realistic guard uptime. Compare damage and survival under identical scenarios.
- [ ] Candidate generation: passive path connectivity and points budget, mastery options, anoints, jewels/clusters, timeless effects, gem quality/levels/links, equipment slot replacements, ascendancy/Bloodline only if validated.
- [ ] Bounded batches with immutable baseline and independent candidates; avoid combinatorial explosion, deterministic ranking, cache by build digest+engine+scenario+changes.
- [ ] Pareto frontier (DPS, EHP, max hit, sustain, requirements, points, estimated cost), explicit weights and constraints, explanation of trade-offs. No opaque single score.
- [ ] Progression planner for Ksarsanlan Storm Burst of Repulsion Totems Hierophant: low-cost defensive repairs, next 5/10 passive points, intermediate gear, expensive endgame options. Use *actual* owner's current XML only when accessible; never upload private XML to public CI.

## P3 — upstream feature gap assessment and staged integrations
- [ ] Read actual 114 upstream tool schemas, classify as A safe-read, B isolated-mutation, C persistence, D external trade/network; inventory required parameters, test fixtures, side effects, unsupported fields.
- [ ] High-value A: compare builds/trees, path to nodes/connectivity, get_nearby_nodes, analyze_defenses, validate_build, check_boss_readiness, anoint ranking, timeless/ailment and cluster reports, crafting affix/tier data.
- [ ] High-value B: create new build, socket groups and gem combinations, selected skill/part, mastery experiments, tree optimization, budget progression, config presets in scratch only.
- [ ] C: snapshots and exports only via PoB Lab's generated-ID isolated workspace, never upstream arbitrary path.
- [ ] D: optional PoE market and poe.ninja prices after separate authorization, data freshness, regional league/currency, API/rate/privacy review; distinguish listings from executable upgrades.
- [ ] Add only bounded domain-specific project tools or queries, not 114 raw upstream endpoints; MCP schema versioning and backward compatibility.
- [ ] Test useful features by actual numerical delta and legality/requirements, not merely a method returning data.

## P4 — release readiness
- [ ] CI matrix: Node unit, real frozen Windows, negative-security, export/reimport, long-running reliability; independent reviewer audit.
- [ ] GUI 3.30 parity on owner's representative saved build: same PoB revision, enemy, active skill part, config, spec, items and flasks. Record mismatches and explicitly unsupported fields.
- [ ] Local private tunnel/plugin smoke with current schema and deployed revision; no inference from GitHub Actions. Preserve rollback and old read-only mode.
- [ ] Operator setup/upgrade script, diagnostics, version/health endpoint, safe backup, troubleshooting, performance budget and release notes.
- [ ] Owner-facing scenario report: baseline, candidates, confidence/evidence, Pareto table, concrete changes, optional verified export ID.

## Autonomous run protocol
1. Read this roadmap, active PR stack, latest CI runs and errors; update factual status.
2. Prioritize P0 failure, then P1, P2, P3, P4; complete **multiple dependent changes per run** while time permits.
3. Commit focused changes to a draft branch; add/adjust tests, push and inspect CI. If CI still running, work on an independent task rather than idle.
4. Record exact commit, evidence (UNIT/WIN/REIMPORT/GUI/LIVE), outstanding blocker. Do not mark a task done without its acceptance.
5. Avoid repetitive status-only work. Never merge draft PRs, deploy, edit owner builds, expose credentials or private gear, enable network trade, or bypass safety checks.

## Evidence log — 2026-11-24
- HEAD 750c1df: UNIT success; WIN failure (run 45455313024), exact error EXPORT_REIMPORT_MISMATCH:items. Export remains blocked.
- Pinned upstream M.import_from_node_list explicitly merges existing mastery selections; add explicit full-map preservation guard and unit negative test. Positive engine fixture still required.
- Next candidate: compare same and independent reimport snapshots through one fail-closed comparator with full tree, specs, item sets, skills, config, level and numeric stats; diagnose item mismatch by index/field without raw gear. WIN pending; do not mark P0 complete.
- Pinned PoB tree data includes 3_30/bloodline assets and PassiveSpec secondary selection; legacy Occultist XML explicitly uses 3_13 and is not evidence of missing engine-wide support. Add a separate positive current-tree fixture smoke before the older export-failing test; verify catalog, selection and restoration, preserve primary class. Rename empty catalog status to NO_CATALOG_FOR_LOADED_TREE. CI pending; not a validated public selection tool.
- Expand Windows workflow path triggers to all src/scripts/tests and syntax-check every top-level .mjs in those directories. No version pin changes.

## Evidence log — 2026-11-24, second P0 pass
- c9857f9: UNIT success (45457757687); WIN failure (45457757780) at current-tree Bloodline restoration: extra node 17297. Earlier real export run 45457504419 reported skills mismatch. Neither is accepted.
- Root cause from pinned upstream sources: update_tree_delta copies all allocated hashes; PassiveSpec:ImportFromNodeList selects secondary ascendancy then allocates the supplied hashes, resurrecting the former secondary start. 75bef6e removes only the former engine-declared start on secondary transition in the temporary adapter; no hardcoded node IDs or upstream pin changes. 28ff3f9 requires actual catalog start, exact added node, idempotent re-selection, unchanged masteries and full restoration. Paid Bloodline nodes and alternate-to-alternate transition still need positive fixtures; no public Bloodline operation enabled.
- 02d2523 + acee5e6: strict skills equality remains; mismatch now identifies schema field/group/gem index and count without printing values or unknown keys. Unit negative cases include gem level, name, unknown key redaction. Root cause of skills mismatch still pending real output.
- Intermediate 75bef6e Windows run 45478037759 failed before engine preparation on two stale synthetic marker fixtures (audit-correctness and bloodline). Fixed in 9feaefb and 4b5adbf; repeat UNIT and WIN required. Do not claim engine acceptance from this run. Next: inspect latest Windows exact skills mismatch, fix semantic serialization issue, then positive mastery and paid Bloodline fixtures. GUI/LIVE remain unverified.

## Evidence log — 2026-11-24, third P0 pass
- f1be7e4 UNIT passed (45478204087); WIN 45478204017 and 4b5adbf WIN 45478174551 still running at inspection; latter passed gateway tests and upstream preparation, LuaJIT build in progress. No new positive Bloodline or reimport engine evidence yet.
- Independent P0 security: a948451 introduces shared 5 MiB plain UTF-8 PoB XML preflight (reject DTD/entity declarations, explicit XInclude namespace, control/replacement characters, unexpected root/encoding); 3295912 and c5543ec wire preflight into headless inspection, simulation, and exported XML before reimport. This is deliberately not a general XML parser; engine syntax validation and decompression limits still need review.
- fc0e943 replaces unbounded path reads/copyFile with a bounded handle read, strict UTF-8 decode, hardlink rejection, identity/size/time/path rechecks and exclusive scratch creation from captured bytes. Original never opened for writing. Windows reparse/TOCTOU hard guarantees and ACL remain unverified; POSIX O_NOFOLLOW is not a Windows guarantee. a64d423 adds negative tests (DTD, invalid UTF-8, wrong root, oversized data, hardlink) and verifies engine is not invoked on bad sources. UNIT/WIN for this new security code pending, do not mark P0 complete.
- Next: inspect current-tree Bloodline WIN and exact skills diagnostic, address serialization without weakening invariants; check security regression CI, add positive allocated mastery fixture, review upstream XML parsing/decompression and Windows file protections.

## Evidence log — fourth P0 pass
- 4b5adbf Windows run 45478174551: positive current-tree Bloodline catalog (13 options), selection, re-selection and exact restoration (REAL_CURRENT_TREE_BLOODLINE_SELECTION_PASSED:13). The overall WIN failed later on same-process reimport: EXPORT_REIMPORT_MISMATCH:skills:groups:0:includeInFullDPS:value. Independent REIMPORT still not reached. d690860 extends the positive test to switch between two engine-listed Bloodlines; paid nodes remain untested.
- Pinned SkillsTab Load computes includeInFullDPS = node.attrib.includeInFullDPS and node.attrib.includeInFullDPS == "true"; Save writes tostring(socketGroup.includeInFullDPS). Thus absent nil becomes explicit false on reload, both unchecked. 753a749 allows only missing/false equivalence for that exact group flag; 2d845d4 tests both directions and rejects true/null/string/number and unrelated enabled changes. No other skill fields or numeric tolerances relaxed. Real confirmation pending run 45479652137.
- Security run a64d423 (45478530364) failed Windows unit at scratch read (lab.mjs line 83), Linux unit passed; negative XML and hardlink tests passed on Windows. 78bb1ad canonicalizes the newly created temp directory before strict pathname checks; no case-insensitive weakening. 2d845d4 npm run check succeeded on both Linux and Windows (45479652293 jobs 138749053923 and 138749054619; latter broader Windows bootstrap still running at inspection). Real engine/security integration remains pending.
- 7d748b9 adds a synthetic current-tree mastery fixture generator using actual engine path/effect data in a test-only disposable adapter; normal fresh process then mutates one of two masteries and checks the other and the full tree remain unchanged. d989eee wires it into Windows CI even if earlier reimport fails (only if LuaJIT preparation succeeded). No public tool or hardcoded mastery IDs. This fixture has not yet passed real CI; no skip counts as success.
- Next: inspect 45479652137 for further reimport mismatch or independent success, inspect latest Windows mastery/Bloodline runs; add positive paid Bloodline and negative corrupt XML tests after foundation. Overall P0 remains open, no GUI/LIVE claim.

## Evidence log — 2026-11-25
- HEAD 873dc201: Tests 45486503441 success; WIN 45486503638 failure. The prior skill default fixes (1925dfed, 873dc201) moved the first reported mismatch to items:1:active. Pinned ItemsTab Load assigns active=false even to ordinary slots with no activation control; Save emits active only when true. a660ce9 restricts activation reporting to slots with an actual activation control, retaining strict comparison for reported flags. This is a candidate fix, not confirmed root cause until WIN passes.
- 7299549 adds independent export/reimport of both active and inactive Quicksilver states, including movement-speed parity and both live/saved flags. No raw XML or owner fixture logged. Pending CI. P0 remains open; no GUI/LIVE acceptance.

## Evidence log — 2026-11-25, private variant artifact pass
- Baseline HEAD 91c8a30: UNIT 45536795733 success (Linux + Windows); full Windows headless 45536795752 success, including independent reimport and real two-mastery verification. P0 Bloodline paid-node, negative-security and owner GUI/LIVE acceptance remain separate.
- P1 internal-only implementation: b518fbf created `src/variant-store.mjs` (strict verified status, 5 MiB, random ID, separate ignored workspace, exclusive `wx`, checksums, pinned SHA provenance, no raw item text/paths, rollback, no overwrite); 8c400cc gated `Lab.saveCandidateVariant` behind private config, source SHA verification and a fresh-engine reimport; a4ae6c9 added negative/positive unit coverage and an explicit public MCP non-exposure check.
- a4ae6c9 Windows unit 45553602048 failed on filesystem realpath string comparison in temporary directory; Linux job passed. 0f56633 replaced fragile Windows string canonicalization with lstat inspection of each directory component. UNIT 45553736914 passed both Linux and Windows; headless WIN 45553736893 was running at inspection. This proves Node unit only, not the real variant flow.
- de3d7a2 added an end-to-end private variant write/read check with a synthetic fixture to real Windows headless smoke; 33ff153 added collision concurrency, generated-ID and 50-entry capacity regression; 315e631 extended the real 3.30 Bloodline fixture to allocate a paid node and independently reimport; 3f4dcf8 and 803e98d added stored XML SHA/pin checks and malformed XML fail-closed smoke. All newer headless runs were still in progress at inspection, so no green P1/paid-node claim.
- 5111dff updated `docs/SAFE_EXPORT_330.md` with the internal contract, threat model and outstanding Windows ACL / multi-process quota limitations. Public MCP export/list remains disabled; never return raw candidate XML, arbitrary paths or private item text.
- Next: inspect latest Windows headless logs and fix any paid Bloodline or artifact regressions. Add actual corrupted XML and divergent-state negative test in a fresh engine; confirm owner Builds SHA immutability; extend P1 persistence to explicit retention/storage-full/permission-error tests. Do not treat clean UNIT as GUI/LIVE parity.

## Evidence log — 2026-11-25, follow-up on integration failures
- Real Windows job 45553736893 failed at the new private artifact step with `VARIANT_UNPINNED_ENGINE`, after `REAL_EXPORT_REIMPORT_VERIFIED`. Root cause: the writer initially required 64 hex digits for Git commit SHAs, but the locked PoB/pob-mcp/LuaJIT revisions are 40-digit SHA-1. Fixed in d8f9492; unit fixture aligned in 1db82fb. Keep source/XML SHA-256 at 64 digits. 1db82fb UNIT run 45554200632 passed Linux and Windows, but its Windows headless run 45554200773 failed earlier on Bloodline and did not reach the artifact step.
- Real Windows job 45553966066 failed in the additional paid Bloodline probe with `No paid Bloodline node connected to selected start`. Investigation of pinned PassiveTreeView showed node.ascendancyName uses the **internal Bloodline ID** (ascendancy.id), not the display name. a44a44b fixes the probe filter; paid-node allocation/reimport remains **UNVERIFIED** until a fresh positive Windows run. Earlier Bloodline *selection/restoration* remains positive on 91c8a30.
- 33ff153 unit regression tests cover simultaneous same-ID exclusive creation, malformed IDs and cap at 50 XML files. 3f4dcf8/803e98d add real Windows fixture checks for stored SHA/pins and bad XML fail-closed. cc97239 + cd23fbf add sanitized active spec/item set/socket-group selection to private manifests only after independent parity; de05a36 tests this metadata. These follow-up changes have not yet achieved a complete green headless run.
- P1 remains **draft/internal only**. Never conflate baseline 91c8a30 WIN success with acceptance of these later code changes. Next: inspect latest Windows runs for paid Bloodline and private write, fix without weakening checks; then permission/storage-full/TOCTOU tests and negative fresh-engine corruption.

## Evidence log — 2026-11-25, afternoon P0/P1 hardening pass
- Starting HEAD 62a2f9f: UNIT 45554513915 passed; Windows headless 45554513864 failed in paid Bloodline independent reimport with `EXPORT_REIMPORT_MISMATCH:items:24:active`. Positive allocated two-mastery mutation and independent REIMPORT markers were emitted by the same run. The overall Windows run is not green. The latest paid-node probe reached parity comparison after real allocation and point-count checks; independent paid-node acceptance is still open.
- In pinned upstream `get_items`, the activation readback guard originally depended on a saved flag being non-nil. The prior patch restricted flags to activation controls but retained that outer guard. On NewBuild an empty activation-capable slot can lack a saved flag; ItemSet Load assigns false. f33d057 replaces the *entire* exact guard, omits activation only for empty slots or slots without an activation control, and reports live and saved booleans separately for every occupied activation-capable slot even if the saved flag is nil. Existing item identity and numeric parity stay strict. b9330af / 2e00559 align exact fixture tests; UNIT 45625475108 passed Linux/Windows. Real acceptance of this diagnosis pending WIN 45625474443.
- 1e70925 makes the frozen real upstream smoke independent of Bloodline failure (runs if LuaJIT setup succeeded and job not cancelled); the workflow still fails if any required step fails. This prevents an unrelated paid-node fixture from blocking all evidence about XML/variant persistence.
- 5981834 preflights existing workspace ancestors before directory creation, rejects symlinks/junction-like components and verifies both XML and manifest through the same exclusive handle, with bounded readback, content equality and file identity. 9443af2 rejects output/Builds overlap using canonical existing ancestors, before experiment and before persistence; c23df8b covers nested linked paths (no directory creation) and overlapping roots. Linux job 139244898808 (UNIT 45625620489) passed; Windows job and real headless still pending at inspection.
- c9c27ab adds a negative real independent verifier comparison against a deliberately changed character level, requiring the precise mismatch and then successful reload of the original export. fd03042 adds malformed nesting that passes the lightweight preflight but must be rejected by the real pinned parser. Neither negative integration test has yet passed real CI.
- 3b36ef9 + 26d2ca8 serialize cooperating variant writers with exclusive `.write-lock` directory, immediate BUSY instead of waiting, quota check under lock and non-recursive release. Added regression for simultaneous different IDs at capacity and refusal to remove a stale lock. b4773ab documents recovery limitations, ACL/TOCTOU uncertainty and the fact that filesystem locking does not constrain unrelated programs.
- Next: inspect latest required CI (especially paid-node parity, real stored XML SHA/pins and parser rejection). Fix precise failures; only close P0/P1 items with positive evidence. Storage-full/permission failures, cross-process adversarial tests, stale-lock recovery and Windows ACL remain open. GUI/LIVE not checked, no public export tools, no merge/deploy or upstream pin changes.
