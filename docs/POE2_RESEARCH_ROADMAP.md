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
