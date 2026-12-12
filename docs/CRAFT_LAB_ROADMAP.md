# Craft Lab & Game Data — future extension of PoB-Lab

> **Status (2026-12-09):** Technical requirements/backlog, not competing priorities; PRODUCT_ROADMAP.md controls sequencing. Original requirements remain.

> **Planning update:** see [product roadmap](PRODUCT_ROADMAP.md) for staged R2/R3 priorities and [#42 Stash Lab](https://github.com/telldrasilo/PoB-Lab/issues/42) for inventory snapshots and donor search. Shared Game Data and offline donor identification precede full probability/planning integration. No implementation, network access, data reuse or credential authorization from this update; original criteria remain.


Recorded 2026-11-27 at owner's request. Tracking [#38](https://github.com/telldrasilo/PoB-Lab/issues/38). **Concept / backlog, not implementation authorization or release acceptance.** Preserve current P0–P4 priorities, AGENTS.md and existing security boundaries.

## Goal and practical use case

The owner plays SSF and wants ChatGPT to use the useful computational capabilities of [PoE QoL](https://www.poeqol.com/) programmatically, not merely visit the website or reproduce its visual interface. Example: paste ten farmed amulets, identify valuable affixes, compare pairs of donors, calculate desired outcomes and preparation options, plan a bounded sequence of attempts within actual SSF resources, and evaluate potential resulting gear directly in the owner's build. Optimize character progression, not isolated item quality.

## Proposed architecture

- **Build Lab:** existing pinned PoB calculations, isolated item experiments, defensive metrics, legality checks and Pareto frontier. Current work remains authoritative.
- **Craft Lab:** independently testable offline probability and planning functions; item-text parser, donor eligibility, affix identity and incompatibility rules, exact outcome distributions and reproducible simulation where justified. No live game automation.
- **Game Data:** versioned local data for affixes, items, skills, crafting mechanics and farming sources; each dataset records game version, provenance, license, revision, checksum, limitations and freshness.
- Existing private PoB-Lab gateway may eventually provide narrow bounded MCP queries to these components after separate design/security approval. Prefer pure functions/CLI over browser UI and keep modules independent of the engine and user file system.

## Sources and reuse

- [PoE QoL](https://www.poeqol.com/): functional reference. Earlier discussion did not establish a reusable source license or documented API; verify these before any reuse. Do not assume public frontend access grants permission to copy assets, code or datasets. No indiscriminate site mirroring.
- [Resimbulator](https://github.com/Maliffic/Resimbulator): candidate TypeScript recombination engine, item parser, probability/Monte Carlo, CLI and multi-step planning. Earlier investigation suggested MIT license and 3.28 support; recheck exact license, data rights, pinned revision, dependency security, actual test coverage and 3.30 mechanics before selecting it. Not a verified 3.30 integration.
- Official GGG patch notes, game data where permitted, and independent reproducible community research: establish version-specific rules, explicitly identify empirical estimates and uncertainty. Do not silently mix legacy recombination rules or incompatible patches.

## Capability backlog (proposed order)

| Capability | Purpose | Priority within extension |
|---|---|---|
| Recombinator | Donor selection, mod transfer probability, prep, multi-step crafting | First MVP |
| Timeless Jewel Calculator | Search seeds and actual tree effects | High |
| Cluster Jewel Planner | Affix pools and crafting odds | High |
| Wickerman / Viscera | Effects, sources and farm targets | High |
| Atlas Tree Planner | Legal pathing, farming strategies, league-specific nodes | Later |
| Skill & Support Gems | Versioned gem data and mechanics | Later |
| Unique Items | Mechanic-driven unique search and acquisition | Later |
| Dust Values | Resource optimization | Later |
| Vendor Recipes | SSF progression and resource conversion | Later |

Verify actual current site capability and licensed alternatives for each entry; do not assume every feature has a usable API.

## Staged delivery and acceptance

1. **Discovery:** inventory calculators, relevant upstream PoB features and alternative implementations; compare licenses, exact data versions, maintenance, coverage and feasibility. Decide whether to reuse or independently implement each capability. Keep internet integrations subject to separate authorization.
2. **Recombination MVP:** accept bounded pasted donor items and desired affix IDs; validate item class/base/ilvl, prefix/suffix counts, duplicates, special/exclusive affixes and other 3.30 eligibility. Return outcome probability, assumptions, unsupported cases and model version. Validate probability normalization, symmetry when warranted, edge cases and independently known fixtures. Keep unknown probabilities unknown.
3. **SSF planner:** bounded donor pool and multi-step search with available resources, preparation, failure branches, conditional expected attempts and resource cost. No fake price estimates or guarantees. Distinguish exact calculations from simulations; seed stochastic experiments and report sampling error where applicable.
4. **Build Lab bridge:** turn supported outcomes into candidate items for isolated PoB simulation; compare DPS, five max hits, EHP, recovery, attributes and scenario conditions against the same actual baseline, after #31/#36 acceptance. Compare crafting likelihood/cost separately from build benefit. Never write owner Builds, and do not promote statistically unlikely gear as guaranteed progression.
5. **Further tools:** extend Game Data and the remaining capability backlog only after evidence, licensing and security review; maintain versioned fixtures and compatibility across patches.

## Boundaries and status

No source code, external dataset, credentials, network integration, Trade API, new MCP endpoint, release or deployment added by recording this concept. Current release work retains priority; this is an explicit future track, linked to #23 (capabilities), #36 (optimizer) and #31 (baseline integrity). The first implementation task should be a separate scoped discovery/technical design, not a wholesale copy of PoE QoL.
