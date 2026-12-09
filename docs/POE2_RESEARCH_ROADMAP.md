# PoE2 — retained research criteria and evidence index (#44)

Owner-approved unification 2026-12-09. Current priority solely in PRODUCT_ROADMAP.md; current facts in DEVELOPMENT_STATE.md. Original detailed scope, all technical requirements, exact prior evidence and unresolved criteria preserved at [full immutable research roadmap](https://github.com/telldrasilo/PoB-Lab/blob/b8e1600d0e80d88568265106ed522b7ae133c684/docs/POE2_RESEARCH_ROADMAP.md) and [practical qualification record](https://github.com/telldrasilo/PoB-Lab/blob/b8e1600d0e80d88568265106ed522b7ae133c684/docs/POE2_PRACTICAL_ACCEPTANCE.md). Read applicable complete requirements before implementation/acceptance, not just this index. Historical freeze, diagnostics, next actions and one-time permissions do not control present work. No production tool, pin, guest or deployment authorization.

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

## Practical direction
Fixed native Linux and Windows read-only synthetic/campaign/endgame evidence is recorded in state. Next is the separately approved compatible integration candidate, with all original staged exit requirements retained. Full Windows engine, arbitrary imports/mutations, GUI, general REIMPORT, LIVE and actual 1.0 qualification remain open. Preparation can proceed independently; no early production exposure or 1.0 claim. Do not repeat accepted fixed tests absent relevant changes. Keep fixed SSH CI separate from production calculation runtime.
