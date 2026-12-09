# PoB-Lab — unified product roadmap

Owner-approved coordination 2026-12-09: the sole cross-stream strategy for PoE1, PoE2 and shared platform. Original product requirements preserved at [pre-unification roadmap](https://github.com/telldrasilo/PoB-Lab/blob/9f5a33685d3218197c00b040deceb15def2a2803/docs/PRODUCT_ROADMAP.md); original PoE1/PoE2 technical criteria remain binding through their indexes and issues. AGENTS.md defines authority; DEVELOPMENT_STATE.md and live GitHub/CI provide current facts. No integration, release, schema, pin, CI activation or deployment approval from this document.

## 1. Product outcome

Build a private, owner-local PoE 1 and PoE 2 decision laboratory operated through ChatGPT: understand a real character and actual possessions, discover alternatives, calculate the consequences with pinned PoB and verified game/crafting rules, and recommend achievable actions with explicit costs, uncertainties and prerequisites. Optimize for survivability, damage, speed, sustain, practical farming, and SSF or trade-specific resource constraints. Prefer useful end-to-end workflows to breadth of tools.

Non-goals: play the game, automate input, purchase/sell items, overwrite owner Builds, scrape private/undocumented APIs, transfer raw owner data to public GitHub/CI, reproduce third-party websites or bypass their terms. No new public services or wholesale upstream RPC forwarding. Keep trade and external account access off absent separate approval.

## 2. Dated accepted baseline and retained acceptance debt

PR #30 merged as `70dfa4a9d79333175e63bed28bf2635c0eca0751`; audited head f5b02f4093fd4ef84c5bd4063307e9850b3fb914; matching tree `089cb68c41c6e08204fb23000973cb00ed3ad115`. Public repository, protected main, four required GitHub-hosted checks. Actual post-merge logs: [Linux UNIT 167/167](https://github.com/telldrasilo/PoB-Lab/actions/runs/46299298126/job/141460290905), [Windows UNIT 167/167](https://github.com/telldrasilo/PoB-Lab/actions/runs/46299298126/job/141460291125), [Linux real](https://github.com/telldrasilo/PoB-Lab/actions/runs/46299298077/job/141460290972), [Windows real](https://github.com/telldrasilo/PoB-Lab/actions/runs/46299298056/job/141460291027) PASS, independent reimport and AUD-01/AUD-02 markers verified. [Owner risk disposition](https://github.com/telldrasilo/PoB-Lab/pull/30#issuecomment-7261050273) and [post-merge record](https://github.com/telldrasilo/PoB-Lab/pull/30#issuecomment-7261652898). Code acceptance only, no release tag or deployed 0.2.0 attestation. The old quota and feature-freeze notes apply to the historical cycle, not current CI status.

| Issue | Present state | Remaining exit requirement |
|---|---|---|
| #3 / #4 | Owner local update and LIVE five-tool import/experiment/repeat PASS; GUI UNVERIFIED | Matching GUI numerical comparison, remaining owner workflows, selected runtime attestation limits |
| #31 | Synthetic and sequential plus parallel-submission LIVE 3_30 baseline and repeat PASS; canonical flask deltas observed | Historical cause unknown; GUI and actual overlapping LIVE execution unverified; optimizer ranking gate remains |
| #32 | Bounded transport and actual Windows ACL/junction regressions PASS in accepted scope | Residual hostile filesystem/TOCTOU, process containment, manual CLI trusted paths; resolve or explicitly disposition per authorized scope; preserve negative tests |
| #34 | Independent reimport, private storage, injected ENOSPC/EDQUOT, killed writer and real Windows denial/recovery evidence | Physical disk-full/power loss, hostile races, actual owner ACL/retention and remaining issue criteria not attested |
| #35 | Exact pre/post-merge code CI and review PASS | Reconcile historical checklist with actual evidence, preserve outstanding criteria and per-release regression; GUI/LIVE separate |
| #13 / #23 | Exact current-pin upstream partial insertion/auto-equip reproduced; project rejection and actual flask deltas PASS on d2f9a20 Linux/WIN | Full upstream suite, matching GUI, remaining capability and provenance gaps; no upstream fix claimed |
| #39 / #40 | Offline import and complex synthetic transforms demonstrated | Owner reference import + practical same-level claw/shield respec, scenario and legality, artifact verification; remaining full-tree/gem etc criteria individually check |
| #37 / #41 | Effective ailment observation, standalone Ignite and four-way fixture/per-hand readback PASS on fc70674; conditional audit integrated pending fresh CI | Conditional audit real fixture confirmation, effective comparison provenance, remaining supported controls, GUI/LIVE; no uptime inference |
| #36 | Optimizer not accepted | Comparable, legal, bounded independent candidates and Pareto tradeoffs |
| #38 / #42 | Bounded offline parser and search implemented; redundant-field integrity integrated after separate Node tests, fresh CI pending | Real exporter sample, private storage/ACL and freshness, affix identity candidates, lawful data and validated mechanics |
| #44 | Fixed Linux and Windows synthetic/campaign/endgame read-only acceptance at ae89891; candidate routing/adapter campaign PASS at 7f48a0f | Production executor, combined regression, full applicable R1–R6, general REIMPORT, GUI/1.0 qualification, activation and LIVE remain. |

#33 closed initial Linux infrastructure, retain real Linux regression. No issue is closed merely because main merged. All issue requirements, including #44, remain in force; reconcile actual open issues on entry. #4 is umbrella, not duplicate work. #31/#32 remain P0 for correctness/security; no ranking or scope waiver. The prior owner decision was limited to exact 0.2.0 code, not a general exception for later changes.

## 3. Logical architecture (modular monolith first)

One repository and existing private plugin/tunnel/gateway for both games; separate pinned adapters, data, build roots, scratch and process state. Explicit per-request game selection or verified format dispatch, legacy absent-game behavior remains PoE1, no cross-game fallback or global mutable game selection. Preserve isolation and versioned provenance; use narrow internal interfaces and independently testable domain modules, not microservices or a new server per feature. Separate pure calculations/data from side effects and owner filesystem access. Existing PoB engine is the calculation authority where applicable, not a new reimplementation of combat arithmetic.

| Module | Responsibility | Inputs / outputs |
|---|---|---|
| Platform / Runtime | Version/health, bounded transport, authentication, isolated execution, privacy/storage, release and rollback | exact revision/pins, typed requests, bounded provenance, typed errors |
| Build Lab | Inspect/import/compare, structural audit, scenario controls, atomic legal transformations, verified candidate artifacts | immutable build snapshot + scenario + changes -> measured candidate and reasons |
| Game Data | Versioned rules and identity mapping shared by other modules | dataset revision, license, patch, checksum; base/mod/group IDs, tiers, predicates, restrictions; ambiguous/unknown explicit |
| Stash Lab | Read/import private stash and character inventory snapshots, search owned resources and donors | adapter -> normalized snapshots, completeness/freshness, bounded queries, item reference; no assumed live sync |
| Craft Lab | Exact or validated empirical probabilities, eligibility, donor/recipe planning | normalized donors + Game Data + resource budget -> outcome distributions, uncertainty, failure branches |
| Optimizer | Generate legal candidates, batch evaluate via Build Lab, explain Pareto frontier | immutable build, scenario set, available/hypothetical gear, costs/constraints -> ranked tradeoffs and verified artifacts |
| Progression Lab | Convert analysis to concrete acquisition, respec and farming plan | optimizer/craft outcomes, resources, atlas/league mechanics, goal and risk -> steps, prerequisites and feedback |
| Market Lab (optional) | Read-only valuation and budget planning | separately approved lawful sources, league/platform/currency/timestamp -> estimates, not guaranteed executable prices |

No implied public MCP endpoints from module names. New tools/schemas, credential storage, third-party network access, distribution and deployment need separate design/authorization as applicable. Version each contract, enforce explicit limits, preserve older opt-in modes. Reuse licensed upstream components only after checking exact pinned revision, license, data rights, maintenance and relevant game/patch behavior. GPL-3.0-only and notices retained. No vendor pin changes without approval.

## 4. Data and evidence contracts

- BuildSnapshot: immutable digest, declared and observed runtime identities (limited attestation identified), tree/spec/item set, effective skill/part and scenario; equivalent comparisons only. CandidateExperiment: typed operations, complete legality/readback, measured deltas, errors, source invariance, independent REIMPORT for persistence.
- Scenario: enemy, damage type/conditions, active skill, flask/charge/guard/buff assumptions, unset/false/true/magnitude and actual engine readback; never equate a forced ailment with real uptime. Report DPS and five max hits separately from EHP, recovery, sustain, movement and requirements.
- GameDataManifest: PoE major/patch, dataset ID, version, provenance, license, checksums, supported mechanics, validation and freshness. Avoid silently mixing PoE 1/2, league/Standard, legacy item mods and current affix pools.
- InventorySnapshot: source adapter/schema, league/platform, scoped tabs/character, observed time, completeness, digest, item location/ID, base, ilvl, flags, sockets, quantities, raw mod text locally only, canonical affix candidates/unknowns. Immutable coherent snapshots; never sum separate observations or count duplicates. Use protected local storage and bounded pagination, no arbitrary filesystem path.
- CraftPlan: target affixes, eligible donor IDs, rules version, exact vs empirical probability, expected resource usage with assumptions, branches and limitations. Unknown stays unknown; don't double-spend owned items across alternatives.
- Recommendation: baseline and snapshot IDs, constraints, measured vs hypothetical data, exact/estimated/unknown costs, candidate deltas, warnings, required player actions and evidence. No opaque single score. Do not claim price or source availability from stale snapshots.
- Evidence classes: UNIT, Linux real, WIN, REIMPORT, GUI, LIVE kept distinct; research/empirical validation for crafting/data, no skip as PASS. Provenance must accompany cross-module operations. Synthetic/public fixtures only in GitHub; private inputs and credentials stay local; explicit user-authorized minimal disclosure through existing private chat where needed.

## 5. Release sequence and dependencies

Release numbers are proposed milestones (not a package/tag/merge authorization). Deliver useful vertical slices, each with independently checkable acceptance and release gate; preserve all original issue criteria. Parallelize independent discovery/test preparation, not risky integrations. If owner-local acceptance blocked, continue permitted synthetic work that does not depend on unverified LIVE results.

| Milestone | Primary deliverable | Exit gate / dependencies |
|---|---|---|
| R0 / 0.2.0 operation | Put accepted code into actual use | #3/#4/#31: owner-authorized controlled upgrade, exact runtime, import catalog and GUI/LIVE, baseline reproduction; rollback; #32/#34 residuals explicitly tracked |
| R1 / 0.3 | Reliable interactive Build Lab | #39/#40 practical workflow, #37/#41 conditional scenarios/mastery audit, #13/#23 relevant measurement gaps; complete legality/readback and verified output; #31 prerequisite for ranking |
| R2 / 0.4 | Inventory-aware Build Lab + Game Data | #42 offline adapter/index and #38 shared affix data; curated tab search and actual owned item comparison through accepted R1; distinguish observed/unknown/hypothetical |
| R3 / 0.5 | First useful optimization and recombination | #36 bounded manual/owned-gear candidate generation, scenario Pareto; #38/#42 verified recombination model and donor shortlist; independent subtracks, no need to delay passive-only optimizer for crafting |
| R4 / 0.6 | Resource-aware progression planning | Multi-step craft/upgrade budgets, SSF vs trade availability, acquisition/atlas/farm choices; reproducible plans using R2/R3 with explicit uncertainty; no automatic gameplay |
| R5 / later | Optional official direct sync / Market Lab / broader calculators | Separate access/terms/license/security approval; official OAuth/API or supported exports; rates/freshness, no account writes or trade automation; not dependency for R2-R4 |

Dependency graph (hard gates vs parallel work):
- Platform/security -> Build Lab reliable comparisons (#31) -> legal transforms (#40) -> optimizer ranking (#36).
- Game Data identity -> Stash Lab classification (#42) -> owned gear candidates -> optimizer.
- Game Data rules + donor snapshot -> Craft Lab (#38) -> measured craft outcomes via Build Lab -> resource-aware progression.
- #37/#41 condition diagnostics feed both Build Lab and optimizer. Direct OAuth and market are optional branches, never mandatory to deliver offline workflows.
- #32/#34 safety, #35 per-revision CI, #3/#4 deployment acceptance cross-cut all milestones. Do not merge unaccepted code or claim deployed behavior from CI.

## 6. Unified execution order — A–F approved delivery program

Owner accepted the program 2026-12-09. First useful milestone is a supported real PoE2 build imported and analyzed through the existing private MCP, without regressing PoE1. Preserve the prior cross-stream execution order and remaining gates ([previous roadmap](https://github.com/telldrasilo/PoB-Lab/blob/3ac1766260174c20fed6a0969c13b8aa9f320a43/docs/PRODUCT_ROADMAP.md#6-unified-execution-order)); #31/#32 genuine blockers on the affected path retain priority. Authority remains in AGENTS.md; this is a plan, not approval to activate new local execution, change pins, merge or deploy.

| Package | Deliverable and exit evidence |
|---|---|
| A — authority | One common policy across active lines; ordinary engineering within authorized scope without per-action approvals; initial activation of new standing operations separately reviewed. |
| B — CI usability | Same-revision retry with attempt history and confirmed prior exit; actionable bounded failure details; distinguish product/test/environment/version/uncertain failures; CI failure does not unnecessarily stop healthy calculation; exact immutable candidate identity within enrolled scope; measure preparation costs before optional caching. See CI_INFRASTRUCTURE.md. |
| C — version contract | Centralize game/engine/pins/tree/fixture/baseline provenance and supported operations; preserve old version baselines and strict readback; qualify new data rather than accept changed numbers blindly. |
| D — useful PoE2 | Reuse accepted native inspection, decoding, projection and lifecycle components; reviewed isolated executor, existing import tool with explicit game selection, absent game preserves PoE1; bounded supported structure/context/stats; no fixed CI as production executor. Verify actual current game data, negative/cross-game cases and GUI as applicable. |
| E — managed delivery | Extend existing launcher, not another service: automatic candidate resolution, independent acceptance evidence, isolated preflight before stopping the working MCP, bounded activation and known-safe rollback, installed revision and recovery receipt. No mutable candidate self-approval or self-update of trusted controller. |
| F — Windows acceptance | Reuse existing MSVC/SDK and successful offline qualification, consolidate fixed Windows checks and receipts. Persistent reuse/enrollment of LF-Performance-Lab requires separate owner approval; no other-project CI/network changes. |

Critical path: A, D plus immediate blockers B/C, compatible E/F preparation and one consolidated applicable acceptance, approved activation, actual supported PoE2 LIVE user journey. Run independent preparation in parallel where it does not invalidate evidence. Do not make broad CI refactoring, optional cache, complete optimizer, stash/craft/trade, or all research mutations prerequisites for the first scoped read-only use. Full applicable gates for the delivered scope remain binding; incomplete capabilities remain disabled and tracked. No new server, plugin, generic remote terminal or infrastructure project. Continue independent PoE1 reliability and R2/R3 work when useful; retain all earlier issue criteria and release sequence, one integration draft, no automatic main merge.

Success metrics: zero routine owner SHA entry, terminal commands and report transfers after accepted enrollment; zero synthetic commits to retry CI; one existing launcher/plugin; preserve owner Builds and rollback; measure elapsed checks, recovery and actual owner interventions. These are target outcomes, not achieved guarantees. Further optimization only for measured benefit.

## 7. Stash and crafting discovery plan

Official GGG developer docs: https://www.pathofexile.com/developer/docs ; assess current OAuth scopes, registration and terms at decision time. Wealthy Exile is a reference for capability, not a source of borrowed OAuth credentials. Earlier research reported registration unavailable; verify before committing to direct sync. Evaluate PoeStash, PoE-VIEW2, Exilence CE only for lawful documented export and licensed code; do not assume full raw mod data or 3.30 compatibility. A local file/pasted item adapter is enough to start if full snapshot export unavailable. Distinguish price-only summaries from complete item observations. Confirm actual sample formats and data rights before adapter implementation. Do not request POESESSID or passwords, automate client or use undocumented APIs. Direct sync separately approved, least privilege, local token protection/revocation, rate header handling and bounded cache, account read-only.

#42 acceptance starts with synthetic fixtures, versioned normalized snapshots, bounded local search and explicit completeness, atomic import/ACL and stale/duplicate handling; owner-selected actual tab privately at LIVE stage. #38: see [CRAFT_LAB_ROADMAP.md](CRAFT_LAB_ROADMAP.md), evaluate Resimbulator and game data/license exact revisions; verified 3.30 probability normalization, known outcomes, unsupported mods, independent empirical checks, exact vs Monte Carlo and seeded reproducibility. Donor eligibility before probability. Do not treat a high-tier affix as useful without actual build/resource context.

## 8. Acceptance as real user journeys

- Import reference build; compare to existing character using same level/skill/scenario and identify legal improvements. Produce independently reimported candidate, source unchanged, owner GUI matches.
- Audit allocated mastery: selected effect, active/inactive/conditional/unknown and why; test no-life chest mastery and Ignite-related mastery under actual equipment and effective conditions.
- Import selected stash snapshot; locate promising amulets with exact tab/location, resolve affix candidates, list owned currency; evaluate actual owned gear in same baseline; show unknowns instead of inventing data.
- Choose two legal donor items and target mods; compute outcome chance only from validated model, compare alternatives under available SSF resources; measure hypothetical craft outcome using PoB and separate from currently owned items.
- Optimize five/ten passive points or defensive gear without losing sustain; report Pareto with five max hits, DPS, recovery, requirements and resource cost; actual owner accepts or rejects.
- Recommend next farm/upgrade sequence with prerequisites, resource consumption and uncertainty; optional market estimates labeled source/time/league, never execute a transaction.

## 9. Operating model and roadmap maintenance

AGENTS.md defines authority. Shared common files synchronized per REPOSITORY_WORKFLOW.md; state factual and branch-local. Issue checklists and technical contracts retain all applicable requirements, detailed evidence recorded once; historical records linked by immutable revisions rather than duplicated. Reconcile live facts, preserve P0 dependencies, choose intermediate checks under CI_INFRASTRUCTURE.md, run full applicable milestone/release acceptance including existing required hosted checks and separate WIN/REIMPORT/GUI/LIVE. No old PASS promoted to new revision, no gate/authority changes to accelerate. Dates/versions are not guarantees.

Definition of done for each feature: contract and bounds, actual data provenance, positive/negative tests, relevant numerical/real-engine evidence, failure recovery, documentation and specific user acceptance; unknowns and blocked criteria stay open. Record exact SHA and actual logs, not future promises.
