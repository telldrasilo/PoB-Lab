# PoB-Lab — PoE 2 isolated research roadmap

2026-11-30 | Owner-approved research initiation | [Issue #44](https://github.com/telldrasilo/PoB-Lab/issues/44)
Branch: `research/poe2-engine`. Base: accepted PoE 1 main `70dfa4a9d79333175e63bed28bf2635c0eca0751`. No integration PR or deployment in this phase. AGENTS.md and existing acceptance gates remain binding. Current PoE 1 integration is #43; never write to it as part of this research.

## Outcome and scope

Prepare a reliable PoE 2 build laboratory for the owner's planned play of the 1.0 release. Use the actual PoB 2 calculation engine, not independently approximated combat math. First target: offline import, inspect and reproducible isolated experiments against synthetic fixtures. Later: safe variants, build optimization, inventory/crafting/progression using game-specific validated data. Release date is a planning input, not evidence of engine compatibility or a deadline that overrides verification.

One repository and, ultimately, one private plugin/gateway/tunnel is the preferred architecture, subject to technical proof and separately authorized integration. Do not create another production plugin, tunnel, credential or public endpoint during research. An independent local research MCP process is owner-approved; no deployment to owner PC is implied. Do not change existing upstream pins, owner files, current MCP schemas, existing launcher, Trade API, or other integrations. Any new research engine pins or third-party code adoption require explicit scoped approval, exact source/license review and independent dependency configuration. No arbitrary shell/RPC passthrough, remote URL fetching of builds, or real owner data in public GitHub/CI.

## Architecture hypothesis (not implementation)

- Shared platform: bounded transport and validation primitives, authentication, scratch lifecycle, immutable snapshots, digest/provenance, timeout and process lifecycle, redaction, experiment orchestration, independent reimport policy and test/release patterns.
- PoE 1 adapter retains existing semantics, dependencies and approval gates; avoid bulk refactoring before the PoE 2 spike. PoE 2 adapter owns its own bootstrap, engine identity and data version, operations, projections, legal skill/tree/equipment context, fixtures and errors.
- Engine selection must occur before locating a build or starting a process. Explicit game identity in snapshot/candidate/cache/workspace keys and manifests. Separate allowed build roots, scratch spaces and engine processes; separate dependency manifests and capability/version checks. No path supplied by a caller, no shared mutable engine state. Wrong game/unknown format/unsupported operation fail closed; never silently fall back to PoE 1.
- Eventual tool contract proposal: existing five tool names; legacy calls with absent game remain PoE 1; PoE 2 calls explicitly choose game and use disjoint typed operations. Do not use a global mutable selected game. Existing tool schemas stay unchanged until a separately approved compatibility review. No exposure of raw engine RPC.
- Shared optimizer compares only equivalent within-game scenarios, with game-specific candidate legality, observed effects and missing-data semantics. Spirit, weapon-set passives/skills, support rules, charms, runes and defense metrics require actual PoE 2 source verification. Stash/Craft/Game Data must namespace rules by game, patch, league/platform and provenance; no PoE 1 rules reused as assumptions.

## Staged work and acceptance

| Phase | Deliverable | Exit evidence |
| --- | --- | --- |
| P2-R0 | Source and license audit | exact revisions, license/SPDX and notices, maintenance, dependency inventory, process/IO/API threat model, comparison of minimal adapters and recommended option; no vendor execution |
| P2-R1 | Standalone real-engine spike | separately approved research pins; synthetic offline startup/import and finite observed Life/DPS and supported context on Linux and Windows, version attestation, identical repeat, source hash invariant; malformed/cross-game inputs rejected |
| P2-R2 | Isolated adapter | independent process roots and timeouts; bounded inspect/experiment operations; real item, gem and passive-tree changes with legal/readback assertions; supported skill/weapon-set/Spirit context explicitly observed or unknown |
| P2-R3 | Fidelity and regression | fresh-process XML export/reimport for supported mutations, repeat and rejected-operation invariants, concurrent/failure isolation, positive and negative fixtures; unchanged PoE 1 behavior, security review |
| P2-R4 | 1.0 qualification | actual released game data and matching PoB 2 revision; rerun applicable tests, explicit unsupported mechanics; compare matching GUI build/config separately; pre-1.0 evidence is not 1.0 evidence |
| P2-R5 | Integration decision | reconcile with latest #43/main, minimal reviewed shared-core extraction, backward-compatible schema design, both-game CI, rollback; explicit owner authorization before publishing new tools, deploying or merging; LIVE separately |
| P2-R6 | Practical expansion | actual owner build analysis, progression and legal experiments after approved rollout; optimization and Stash/Craft parity only after separate evidence |

Do not claim successful R1+ from mocks, README claims, compilation, skipped fixtures or PoE 1 results. Distinguish UNIT, real Linux, WIN, REIMPORT, GUI, LIVE. Unknown stats are null with reasons, not zero. Do not treat EHP as max hit. A failed or unavailable PoE 2 engine cannot change PoE 1 outputs or readiness. Each research cycle records exact SHA, observed command/job evidence and unresolved criteria. The existing #31/#32 correctness/security work retains priority in the PoE 1 integration branch; #34/#35/#36/#38/#42 remain independent.

## R0 candidate inventory (unverified; audit required)

| Repository | What to investigate |
| --- | --- |
| [PathOfBuildingCommunity/PathOfBuilding-PoE2](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2) | primary calculation authority, headless wrapper, XML format, current patch coverage |
| [zgrummons/pob2-mcp](https://github.com/zgrummons/pob2-mcp) | external Lua bridge and process protocol, licenses and dependency graph |
| [juddisjudd/pob-mcp](https://github.com/juddisjudd/pob-mcp) | alternate bridge, runtime setup, compatibility and trust boundaries |
| [erylith/pob2-mcp](https://github.com/erylith/pob2-mcp) | alternative REST/MCP implementation, mutation/readback patterns |
| [ndefrance/pob-poe2-mcp](https://github.com/ndefrance/pob-poe2-mcp) | adaptations from PoE 1, portability and differences |
| [HivemindOverlord/poe2-mcp](https://github.com/HivemindOverlord/poe2-mcp) | optional alternative patterns; live client/log integration out of scope |

Candidate list is preliminary and not an endorsement or a license finding. Verify public source, exact HEAD and actual behavior before selecting any implementation. Prefer the smallest reviewed bridge; use upstream source directly if a simpler and safer approach is viable. No copies of third-party code in this planning commit.

## Research handoff (branch-local)

- R0 initiation: owner requested isolated branch. Stable base verified against main; active PoE 1 PR #43 left untouched. Issue #44 tracks the work; this document is the branch-local roadmap and state to avoid conflicting edits to shared DEVELOPMENT_STATE.md and PRODUCT_ROADMAP.md before integration.
- Next executable action: read exact candidate source and license files, inspect current PoE 1 adapter contracts and map reuse boundaries; produce source-pinned R0 audit and recommendation. Only after R0 review and scope approval create an independent PoE 2 dependency lock and execute the synthetic real-engine spike.
- Acceptance status: branch/roadmap establishment only; R0 audit incomplete, R1–R6 not started. No engine, CI calculation, GUI or LIVE evidence for PoE 2 yet. No owner deployment or production modifications.

## R0 source audit — 2026-11-30

- [Source audit and R1 contract](POE2_R0_SOURCE_AUDIT.md): exact six candidate revisions and license files, primary source behavior, bridge and PoE1 component comparison. Decision: minimal own adapter against unmodified official PoB2; no full external MCP, Python/REST or patched numerical engine.
- Observed official tree versions 0_1–0_5, not 1.0; path/compression stubs, startup update/URI import and dev autosave require isolation. No vendor code execution. R0 source comparison delivered; remaining runtime dependency closure/data rights and separate pin authorization are gates before R1. No changes to production code, #43, plugin or owner files.

## Owner-approved architecture refinement — 2026-11-30

Two independent local MCP processes, eventually one external plugin, one gateway/tunnel and one launcher supervising both. PoE 1 server remains untouched. PoE 2 research uses stdio rather than opening a second TCP listener; later local HTTP/IPC transport is a design decision only if needed. No second plugin or credential required for standalone tests. Future gateway dispatch must bind game identity before routing, isolate failures and preserve legacy PoE1 calls; no arbitrary upstream passthrough. Integration and owner-local rollout remain separate approvals.

- First implementation: research/poe2/server.mjs and server.test.mjs, standalone Node 22 stdio process. Only pob2_status; no build access, engine or socket, calculation unavailable until qualification. See research/poe2/README.md for test evidence and remaining gates.
- Next: resolve exact standalone engine/runtime dependency closure and pin authorization; implement real synthetic offline smoke independently of this status surface. Do not expose inspect/simulate before numerical readback and isolation.


## 2026-12-08 — owner priority / R0 dependency candidate and R1 probe preparation (#44)

Owner priority [#44 checkpoint](https://github.com/telldrasilo/PoB-Lab/issues/44#issuecomment-7513189455): focus PoE2, defer noncritical PoE1 expansion; only minimum local CI for the real engine. Observed main `70dfa4a9d79333175e63bed28bf2635c0eca0751`, research parent `a86f0d4f66214a656efb7736aa1a6fd620737d0f`; PR30 merged, no research integration PR; no workflow runs for research parent. Shared PoE1 historical state is not the research queue. No writes outside this branch.

### Exact candidate sources (observations, NOT approved pins)
- [PoB2 master](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/tree/7d6f530cbdab20389ff8bc6ba97a37ac27f74e41), manifest 0.23.1 (blob 1d7494b66d07504594088cceab7b366f9bc75772); tree versions 0_1–0_5. Prefer stable master for first probe. [dev](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/tree/85a2b8dbe5b4cfe7b9cd13f5b0e7bf61b64f3326), 2026-12-08, weapon-set path fix; wrapper differs materially (master e96475afd35bc73199e519891af501e4495c8554, dev modular _SimpleGraphic.def.lua). Neither source observation proves 1.0. Re-review after matching release.
- Official [Dockerfile](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/7d6f530cbdab20389ff8bc6ba97a37ac27f74e41/Dockerfile) explicitly selects [LuaJIT 2460b3ff93a1c955de3d62cfc825de7d68dc272e](https://github.com/LuaJIT/LuaJIT/tree/2460b3ff93a1c955de3d62cfc825de7d68dc272e); COPYRIGHT blob 955d0d1e7526706d0cc778ed91bc24089f6b7ee4 (MIT, Lua notices, dlmalloc). Keep separate from PoE1 pin 63c8f1a. No build/install yet.
- Common.lua (master 6fd1ec57a9014c868f31ac2e02b3b1994c44c080) requires native lua-utf8 unconditionally. Dockerfile uses luautf8 0.1.6-1. [Upstream tag 0.1.6](https://github.com/starwing/luautf8/tree/1bb70d45208d4033dcc75efee968be70534dd3ab) has limits.h compatibility fix, lutf8lib.c blob eda1c2f78617ef60587e274d08c6ae864f75e2ca and unidata.h aae22526b081c1f3f8c6adfc94c666f66778264e; LICENSE MIT blob 306734a3a46bec66e43fc2322ac4a7b5231b6e1b. Generated Unicode data provenance/notice and rockspec equivalence remain to verify. Build module against matching LuaJIT ABI; no GUI DLL reuse by default. No additional Python/npm packages, busted, debugger or full GUI runtime required for proposed one-shot, subject to real startup closure. Do not stub Unicode semantics. PoB2 LICENSE blob 954c2cf772dfc483a9268633665de538235830c2 includes LGPL base64 and bundled notices; retain originals. No distribution of third-party assets/runtime.
- Official headless wrapper suppresses lcurl.safe, runtime path from .busted; use reviewed existing scripts/lua/headless-compat.lua for recognized headers only; no numerical patches. Source closure still provisional, must prove actual native module loading and no undeclared runtime dependency. Stable master Build.lua e8b9a481406385b0c292bae39eabd294ec011b14 uses distinct XML root PathOfBuilding2; SaveDB returns XML in memory. Official TestDebuffs_spec.lua 887f06b2f2613bf7dcdc9e24e96c58624132823b uses Chaos Bolt 1/0 and positive TotalDPS. CalcSetup/CalcPerform and Build source support main skill readback, curClassName and treeVersion. No source copied from external projects.

### Draft implementation and evidence
- research/poe2/r1-startup.lua: fixed synthetic Chaos Bolt startup / in-memory SaveDB and load, real mainOutput Life/TotalDPS and actual selected skill/class/tree; only sanitized numeric marker. Explicit version, dev mode, startup failure checks. This script has NOT been executed or syntax-tested with Lua; no engine qualification. It generates its own synthetic XML, not a public import contract. In-process reimport is not independent REIMPORT; wrong-game/malformed input and full R1 criteria remain pending.
- research/poe2/smoke-result.mjs and smoke-result.test.mjs: bounded marker validation and exact two-run comparison. Node 22.16.0 Linux container 5/5 synthetic UNIT PASS, no fail/skip. Tested blobs 471ff2afdea5018252111c0f9c30eaa1ce9d6933 and d5ced988fadffcb831e9a4742eb730a6b4c96ec7. No real Lua results. Container git remote failed DNS; Lua/LuaJIT absent. No new research pins activated.
- Minimal local CI: existing Ubuntu PoB-CI, dedicated isolated disposable workspace/process, exact reviewed repo SHA, fixed recipes only. Reuse existing local CI pattern, not Ozon queue/keys/data. First Node-only recipe `node --test research/poe2/*.test.mjs` (on Windows explicitly enumerate two test files if wildcard unsupported). No new service, tool, scheduler or GitHub Actions dispatch. For real engine: separate approved pin/build preparation, verify sources and notices, disposable isolated Linux/Windows environment with runtime network denied and no owner mounts/credentials, exact Lua paths without ambient fallback, matching native module, bounded output/time/child cleanup, fresh separate process repeat, source invariance, negative controls. Do not launch draft from user's existing PoB installation or grant CI arbitrary command/path input. No CI policy changes for PoE1. Windows environment not yet established.
- Next: close remaining dependency/notice review (Unicode and actual module closure), explicit scoped approval of exact three candidate revisions, then build/run in isolated local CI. No merge, installed server modification, new tool registration, engine execution or production pins. R1 status NOT_RUN, 1.0 UNVERIFIED.


## 2026-12-08 — approved research pins, minimal local CI (#44)

Owner explicitly approved the three exact source revisions in #44 comment 7513351538 for isolated offline experiments after necessary checks, and requested proportionate protection without the overcomplicated admission and review infrastructure used in Цветок жизни. Do not request repeat approval of the same pins or ordinary authorized research changes. Preserve existing project gates, owner data isolation and separate production integration/deployment authorization.

Use one fixed Linux research recipe `bash research/poe2/run-r1-linux.sh` from a clean reviewed checkout under an existing isolated non-root CI account (if available, the old PoB-CI account; never Ozon's account or production profile). No new service, MCP tool, queue, key, permit store, per-commit admission ceremony or cloud dispatch. Owner-approved upstream SHA values are recorded once in the recipe. Fetch only three public sources into temporary directories; build LuaJIT and native lua-utf8 against its headers and test the actual module in a network namespace; start two separate temporary source snapshots with explicit Lua paths, bounded process execution and numeric readback. Preserve tracked engine bytes and leave existing installations untouched. Namespace is not a filesystem sandbox: only run under the isolated CI account without access to business/owner data. If unshare is not available for that account, use an already isolated offline environment rather than alter host security settings. Ubuntu VM availability and permissions not yet verified. Windows real tests remain separate.

R1 probe correction: upstream master HeadlessWrapper returns empty path strings, and Main.lua appends "/" (root); intercept its known Launch.lua call and set relative script/user/runtime/work paths before initialization, check actual main.userPath="./". No upstream engine edits. Native module source exports luaopen_utf8; Lua 5.1 module loader resolves suffix after hyphen. Private execution of original sources only, retain license files; Unicode version and redistribution notices remain unresolved, no distribution authorized.

Evidence: current container Node 22.16.0; script syntax bash -n PASS on blob b729887671fbbe1959faa0f5d50f85c2cf817e43. Current container network namespace probe passed as root only, not proof of isolated non-root VM operation. git ls-remote failed DNS again, LuaJIT absent. No engine or native compilation run; no new tests claimed. Next actual result required: run the reviewed recipe in existing isolated Ubuntu CI; fix observed failures rather than expanding infrastructure. Result marker describes repeat of synthetic calculations and in-process XML import only, not independent reimport or complete R1 acceptance. No Windows/GUI/LIVE/1.0 evidence. No production or PR43 changes.
