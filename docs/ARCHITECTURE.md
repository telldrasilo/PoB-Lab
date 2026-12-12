# PoB-Lab architecture

## Execution path in this source tree

The private ChatGPT plugin uses the existing authenticated tunnel to reach the loopback [gateway](../src/server.mjs). The gateway verifies its own application token, request origin, size and schema. It exposes an explicit tool catalog. The PoB tunnel has its own identity and token. Other projects' tunnels and services are independent.

For a saved PoE1 build, [Lab](../src/lab.mjs) validates the selected file in the configured Builds directory and checks its identity and bytes. Supplied XML or native export codes enter through the bounded [offline decoder](../src/import-build.mjs). The source remains read-only. Each calculation uses private scratch space, a temporary adapter and a fresh engine process with the [pinned versions](UPSTREAM_LOCK.json). Scratch is removed after the operation.

In the pinned profile, PoE1 inspection, isolated experiments and independent reimport use the internal [PinnedTransport](../src/pinned-transport.mjs). The transport correlates requests and replies, enforces limits and requires confirmed child exit. If close cannot be confirmed, subsequent measurements are quarantined. The [tool contract](TOOL_CONTRACTS.md) defines supported operations, comparisons and readback. Missing numerical observations remain null. A separate fresh engine must verify candidate XML before [private variant storage](SAFE_EXPORT_330.md). The MCP tool catalog has no variant persistence operation.

The [PoE2 import adapter](POE2_IMPORT_INTEGRATION.md) adds a game selector to the existing import operation only when a trusted adapter is bound. Omitting the selector keeps PoE1. Explicit PoE2 rejects query, changes and paths. There is no fallback to the other game. The managed launcher requests imports by default. Direct server startup requires opt-in. Each profile needs an admitted executor.

## Runtime and verification

The [managed launcher](MCP_MANAGED_LIFECYCLE.md) controls the local process lifecycle. [CI infrastructure](CI_INFRASTRUCTURE.md) defines the enrolled test recipes, execution routes and hosted checks. CI runs on approved test inputs. It cannot calculate an owner's private build or install the product. Consult [operational state](../DEVELOPMENT_STATE.md), the actual catalog, worker and real operation for deployed availability. A CI receipt cannot establish LIVE.

The [product roadmap](PRODUCT_ROADMAP.md) defines delivery order. The following design describes target interfaces. Check the source and issue criteria for each implemented subset.

## Target module boundaries

Use one repository and the existing private plugin, tunnel and gateway for both games. Keep pinned adapters, data, build roots, scratch and process state separate. Choose the game per request or by verified format dispatch. Legacy requests without a game keep PoE1 behavior. Never use cross-game fallback or a mutable global selection.

The following boundaries describe responsibilities. Use the [manifesto](EXCESS_WORK_MANIFEST.md) before introducing a new dependency or component. A row in this table does not require its own service, database or implementation.

Prefer independently testable modules with narrow internal interfaces inside the existing service. Keep pure calculations and data separate from side effects and owner filesystem access. Use the pinned PoB engine for combat calculations where applicable.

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

## Target data and evidence contracts

- BuildSnapshot: immutable digest, declared and observed runtime identities (limited attestation identified), tree/spec/item set, effective skill/part and scenario; equivalent comparisons only. CandidateExperiment: typed operations, complete legality/readback, measured deltas, errors, source invariance, independent REIMPORT for persistence.
- Scenario: enemy, damage type/conditions, active skill, flask/charge/guard/buff assumptions, unset/false/true/magnitude and actual engine readback; never equate a forced ailment with real uptime. Report DPS and five max hits separately from EHP, recovery, sustain, movement and requirements.
- GameDataManifest: PoE major/patch, dataset ID, version, provenance, license, checksums, supported mechanics, validation and freshness. Avoid silently mixing PoE 1/2, league/Standard, legacy item mods and current affix pools.
- InventorySnapshot: source adapter/schema, league/platform, scoped tabs/character, observed time, completeness, digest, item location/ID, base, ilvl, flags, sockets, quantities, raw mod text locally only, canonical affix candidates/unknowns. Immutable coherent snapshots; never sum separate observations or count duplicates. Use protected local storage and bounded pagination, no arbitrary filesystem path.
- CraftPlan: target affixes, eligible donor IDs, rules version, exact vs empirical probability, expected resource usage with assumptions, branches and limitations. Unknown stays unknown; don't double-spend owned items across alternatives.
- Recommendation: baseline and snapshot IDs, constraints, measured vs hypothetical data, exact/estimated/unknown costs, candidate deltas, warnings, required player actions and evidence. No opaque single score. Do not claim price or source availability from stale snapshots.
- Evidence classes: UNIT, Linux real, WIN, REIMPORT, GUI, LIVE kept distinct; research/empirical validation for crafting/data, no skip as PASS. Provenance must accompany cross-module operations. Synthetic/public fixtures only in GitHub; private inputs and credentials stay local; explicit user-authorized minimal disclosure through existing private chat where needed.

## Historical design

[Earlier architecture and original tunnel topology](https://github.com/telldrasilo/PoB-Lab/blob/f738246a0b2fe454307f94a56d136403dac55e86/docs/ARCHITECTURE.md) preserve the November design, previous upstream client and runner description for historical review.
