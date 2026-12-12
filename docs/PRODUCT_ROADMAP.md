# PoB-Lab — unified product roadmap

Owner-approved coordination 2026-12-09: the sole cross-stream strategy for PoE1, PoE2 and shared platform. Original product requirements preserved at [pre-unification roadmap](https://github.com/telldrasilo/PoB-Lab/blob/9f5a33685d3218197c00b040deceb15def2a2803/docs/PRODUCT_ROADMAP.md); original PoE1/PoE2 technical criteria remain binding through their indexes and issues. AGENTS.md defines authority; DEVELOPMENT_STATE.md and live GitHub/CI provide current facts. No integration, release, schema, pin, CI activation or deployment approval from this document.

## 1. Product outcome

Build a private, owner-local PoE 1 and PoE 2 decision laboratory operated through ChatGPT: understand a real character and actual possessions, discover alternatives, calculate the consequences with pinned PoB and verified game/crafting rules, and recommend achievable actions with explicit costs, uncertainties and prerequisites. Optimize for survivability, damage, speed, sustain, practical farming, and SSF or trade-specific resource constraints. Prefer useful end-to-end workflows to breadth of tools.

Non-goals: play the game, automate input, purchase/sell items, overwrite owner Builds, scrape private/undocumented APIs, transfer raw owner data to public GitHub/CI, reproduce third-party websites or bypass their terms. No new public services or wholesale upstream RPC forwarding. Keep trade and external account access off absent separate approval.

Apply the [mandatory manifesto](EXCESS_WORK_MANIFEST.md) only to engineering development and technical maintenance across both games and the shared platform. Prefer existing capabilities and add engineering deliverables only for demonstrated gaps. Gameplay build design, optimization, analysis, mechanics and community-build research are outside the manifesto; explore them to the depth appropriate to the owner's decision. Treat the engineering modules and milestones below as options driven by real demand. A routine [PoB update](POB_QUICK_UPDATE.md) does not start a development milestone.

## 2. Accepted baseline and open requirements

[PR #30](https://github.com/telldrasilo/PoB-Lab/pull/30) established the 0.2.0 code baseline at `70dfa4a9d79333175e63bed28bf2635c0eca0751`. The [risk decision](https://github.com/telldrasilo/PoB-Lab/pull/30#issuecomment-7261050273) and [post-merge checks](https://github.com/telldrasilo/PoB-Lab/pull/30#issuecomment-7261652898) cover that exact code. A release tag, deployment and later candidates each need their own evidence.

Use the [PoE1 criteria index](AUTONOMOUS_ROADMAP_330.md) and [PoE2 issue #44](https://github.com/telldrasilo/PoB-Lab/issues/44) to reach the applicable requirements and evidence. For PoE2, open `docs/POE2_RESEARCH_ROADMAP.md` at the applicable working revision. The [previous status table](https://github.com/telldrasilo/PoB-Lab/blob/f738246a0b2fe454307f94a56d136403dac55e86/docs/PRODUCT_ROADMAP.md#L11-L29) preserves the earlier evidence and remaining scope. Each unresolved requirement remains binding. The priorities below apply across both lines.

## 3. Product boundaries

The target design uses one private plugin and gateway for both games. The [target module boundaries](ARCHITECTURE.md#target-module-boundaries) keep each game's rules, runtime and data separate. The installed capability must be established from [current state](../DEVELOPMENT_STATE.md) and actual runtime observations.

## 4. Data and evidence

The [target contracts](ARCHITECTURE.md#target-data-and-evidence-contracts) define identity, provenance and comparison requirements. Use the [operation contract](TOOL_CONTRACTS.md) and [variant verification](SAFE_EXPORT_330.md) for the supported PoE1 subset.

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

Owner accepted the program 2026-12-09. The first scoped PoE2 import was delivered through the existing private MCP. Check [current evidence](../DEVELOPMENT_STATE.md) for its limits. Preserve the prior cross-stream execution order and remaining gates ([previous roadmap](https://github.com/telldrasilo/PoB-Lab/blob/3ac1766260174c20fed6a0969c13b8aa9f320a43/docs/PRODUCT_ROADMAP.md#6-unified-execution-order)); #31/#32 genuine blockers on the affected path retain priority. Authority remains in AGENTS.md; this is a plan, not approval to activate new local execution, change pins, merge or deploy.

| Package | Deliverable and exit evidence |
|---|---|
| A — authority | One common policy across active lines; ordinary engineering within authorized scope without per-action approvals; initial activation of new standing operations separately reviewed. |
| B — CI usability | Same-revision retry with attempt history and confirmed prior exit; actionable bounded failure details; distinguish product/test/environment/version/uncertain failures; CI failure does not unnecessarily stop healthy calculation; exact immutable candidate identity within enrolled scope; measure preparation costs before optional caching. See CI_INFRASTRUCTURE.md. |
| C — version contract | Centralize game/engine/pins/tree/fixture/baseline provenance and supported operations; preserve old version baselines and strict readback; qualify new data rather than accept changed numbers blindly. |
| D — useful PoE2 | Reuse accepted native inspection, decoding, projection and lifecycle components; reviewed isolated executor, existing import tool with explicit game selection, absent game preserves PoE1; bounded supported structure/context/stats; no fixed CI as production executor. Verify actual current game data, negative/cross-game cases and GUI as applicable. |
| E — managed delivery | Extend existing launcher, not another service: automatic candidate resolution, independent acceptance evidence, isolated preflight before stopping the working MCP, bounded activation and known-safe rollback, installed revision and recovery receipt. No mutable candidate self-approval or self-update of trusted controller. |
| F — Windows acceptance | Reuse existing MSVC/SDK and successful offline qualification, consolidate fixed Windows checks and receipts. Persistent reuse/enrollment of LF-Performance-Lab requires separate owner approval; no other-project CI/network changes. |

Apply A–F to the next requested journey. Keep accepted capabilities in place. Run independent preparation in parallel where it does not invalidate evidence. Do not make broad CI refactoring, optional cache, complete optimizer, stash/craft/trade, or all research mutations prerequisites for routine use. Full applicable gates for the delivered scope remain binding; incomplete capabilities remain disabled and tracked. No new server, plugin, generic remote terminal or infrastructure project. Continue independent PoE1 reliability and R2/R3 work when useful; retain all earlier issue criteria and release sequence, one integration draft, no automatic main merge.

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

## 9. Delivery and acceptance

For each milestone, identify the supported user journey, bounds, data provenance, positive and negative checks, applicable numerical and real-engine evidence, failure recovery, documentation and user acceptance. Preserve open questions and blocked criteria in the owning issue. Link the exact revision and observed evidence once.

[Engineering rules](../AGENTS.md) define authority. [Repository workflow](REPOSITORY_WORKFLOW.md) defines coordinated changes and release gates. [CI infrastructure](CI_INFRASTRUCTURE.md) defines test selection. The work packages in EE-RESEARCH-001 v2.0 support the existing A–F program. Documentation and diagnostics can advance alongside product work. Migration of execution infrastructure requires its own acceptance and is outside the prerequisites for an independently ready scoped import.
