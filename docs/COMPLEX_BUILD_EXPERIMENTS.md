# Complex build experiments — transformation and acceptance

Owner priority 2026-11-29 · [#40](https://github.com/telldrasilo/PoB-Lab/issues/40) · integration draft #30. This is a proposed implementation specification, not a deployed API or a change to AGENTS.md/security/release policy.

## Outcome

Starting with an immutable saved build and an independently imported reference, design multiple level-appropriate, legal, reproducible variants, compare real pinned PoB results and make the accepted candidate independently openable in desktop PoB via the authorized private artifact workflow. Support general build architecture changes, not only item swaps or one build. The practical acceptance case is a level-92 SSF Elemental Hit Slayer changing dual claws to claw + shield/block; do not require the reference's level-100 equipment or passive budget. No owner XML, private filenames, raw gear or credentials in GitHub/CI.

## Delivery sequence and dependencies

1. Preserve #31 baseline integrity and #32 security gates; finish #39 import and #13 item parser/slot regression. Use exact source digest, engine/runtime identity, effective skill/part/spec/item set/config/flask context. Inspect source/reference independently, report structural differences and reject mismatched numerical comparisons.
2. Full tree editing: bounded complete replacement with explicit tree version/class/ascendancy, mastery effect IDs, passive and quest/bandit budget, connectivity, anoints and other exceptional allocations. Reject invalid IDs, disconnected or over-budget allocations and silent dropped nodes; verify exact readback. Build a valid tree for the actual level rather than copying a level-100 spec. A >40-node transition must work without circumventing existing delta limits.
3. Gear and gem editing: parse item text, equip/unequip allowed slots, verify recognized modifiers and effective equipment; install cluster jewel then resolve generated graph and allocate reachable nodes (including nested clusters); never copy generated node IDs blindly. Replace socket groups and gems, levels/quality, enabled state, slot assignment, active skill and part. Validate requirements, supports, sockets/links, reservation, accuracy, sustain. Preserve unrelated sets and mastery/ascendancy state.
4. Complex experiment: typed, bounded, allowlisted edits applied to one disposable candidate atomically, with explicit dependency order and whole-candidate validation. Any invalid edit rejects the transaction; no partial candidate presented as successful. Keep current per-call limits until a separately tested bounded contract replaces them; validate input/output sizes, process deadlines, concurrency and failure isolation. Multiple candidates must use the same immutable baseline, not chain unrelated mutations. No arbitrary upstream/Lua forwarding.
5. Compare independent candidates: mapping and pinnacle, flasks off and charges off stress scenarios with explicit configuration; report DPS, attack/spell block, suppression, EHP, separate physical/elemental/chaos max hits, mitigation, recovery, life, mana sustain, accuracy, movement, points and estimated respec/gear burden. Use identical scenarios and runtime per comparison; unknown stays null, distinguish measured from assumed. SSF inventory/obtainability explicitly supplied or unknown; hypothetical gear must not be called owned. No trade/network integration.
6. Verified private artifact: reuse #34 safe storage, exclusive generated ID, source/candidate digests and experiment manifest; independent fresh-engine reimport proves tree, masteries, clusters, items, gems, spec/item set, skill part, config and numerical parity. No original overwrite, arbitrary paths, raw XML in chat by default, or new persistence endpoint under this docs decision. Design owner-authorized access/opening in GUI within approved private storage boundary.
7. #36 optimizer follows this foundation: bounded candidate generation, deterministic comparison/Pareto and practical SSF constraints; no opaque score or ranking before #31 acceptance. #37 conditional mastery audit and #23 upstream inventory remain linked.

## Reuse upstream rather than recreate the engine

Pinned upstream: [ianderse/pob-mcp 1acd6d830011c559ec13831384c32fd89f770676](https://github.com/ianderse/pob-mcp/tree/1acd6d830011c559ec13831384c32fd89f770676). Prior audit inspected README tool inventory and [src/pobLuaBridge.ts](https://github.com/ianderse/pob-mcp/blob/1acd6d830011c559ec13831384c32fd89f770676/src/pobLuaBridge.ts) at this exact pin. These are reuse candidates, not accepted 3.30 behavior. Inspect actual Lua handlers, tests, licenses and semantics before adapting; use existing PoB-Lab fixed-action PinnedTransport, not the upstream client's unrestricted transport.

| Need | Upstream candidate | Integration gap |
|---|---|---|
| Import, compare | lua_import_code, compare_builds, compare_trees | reuse #39 bounded offline input and comparable context; no URL fetch |
| Full tree | setTree/set_tree (lua_set_tree), updateTreeDelta, connect_nodes, search_tree_nodes | exact version/masteries, point budgets, path validation; exceptional/cluster nodes |
| Transaction | batchModify/batch_modify | rollback and bounded request validation; upstream BatchChange covers item/config/tree/delta/flask/level, NOT full gem edits |
| Items | parse_item, addItem/add_item_text, add_multiple_items | parser diagnostics, effective slots, removal, negative fixture #13 |
| Clusters | analyze_cluster_jewels, analyze_build_cluster_jewels | analysis is not proof of install/graph mutation; investigate pinned engine graph |
| Gems | createSocketGroup, addGem, removeGem, removeSkill, setGemEnabled, setSocketGroupEnabled, setup_skill_with_gems | exact group/link/slot readback, support/trigger validation, atomic group replacement |
| Selection | setMainSelection/set_main_selection, set_main_skill, createSpec/selectSpec | effective active skill/part and spec identity |
| Conditions | getConfig/setConfig, config presets | typed allowlist and comparable scenario, no unrestricted persistence |
| Diagnostics | validate_build, analyze_defenses, check_boss_readiness | separate actual engine stats from heuristic recommendations |
| Export | exportBuildXml/export_build_xml | independent reimport and private generated storage; upstream export_build may copy stale saved XML; never expose save_tree/restore on originals |
| Later optimization | optimize_tree, optimize_skill_links, evaluateAnointCandidates, find_affix_tiers | bounded measured candidates, not wholesale upstream tools |

Proposed operation families (names illustrative, not new schema): replace_tree, equip_item/unequip_item, equip_jewel, replace_socket_group, set_main_skill, set_mastery_effect, set_anoint, set_config and candidate validation. Prefer extending a coherent high-level experiment contract over exposing 114 raw tools. Existing import/inspect/simulate remain backward compatible; safe export and compare interfaces require their own design and acceptance.

## Acceptance matrix

| Variant | Scope |
|---|---|
| A | Frozen dual-claw baseline |
| B | Budget shield/block, current level and attainable gear; retain compatible existing pieces |
| C | Optimized block/tree, clusters and socket groups, clearly identified hypothetical replacements |
| D | SSF progression restricted to known available items or explicitly feasible farming/crafting |
| E | Endgame reference architecture; not assumed obtainable and not compared as same level unless normalized |

Suggested owner review targets (not guarantees or mandatory engine acceptance): preserve at least 80–90% of baseline DPS where practical, substantially improve defensive metrics; explore 65/65 block when applicable, 100% suppression, 75% chaos resistance, 4k life, 15k physical max hit and 100k EHP. Record feasibility and trade-offs rather than forcing unrealistic thresholds; no target substitutes for measured legality and accurate scenario comparison.

- Synthetic positive fixture at pinned 3.30: dual-wield to shield, large respec (>40-node delta), selected masteries, actual cluster generation/allocated nodes, changed aura and support group, exact state readback and measured stats; independent reimport opens a fresh engine.
- Negative fixtures: disconnected/over-budget/unknown node, wrong version, invalid mastery/cluster, wrong slot or unrecognized mod, invalid gem/selection, resource/requirement failure, rejected partial batch, mismatched context, stale baseline, concurrent request and storage failure. Verify source bytes unchanged, no partial success, cleanup and no leaked private data.
- Record UNIT, real Linux, WIN, independent REIMPORT, GUI and LIVE separately at exact revision. Use synthetic/public fixtures in CI. Owner-local workflow only after authorized rollout: import reference, compare A/B/C/D, save selected candidate independently and open GUI, verify stats/settings/legality and original hash. Endgame E optional comparison. No feature is accepted merely from a successful item swap, code commit, Linux-only result or a proposed API.
- Preserve #31/#32/#34/#35/#39 and #3/#4 acceptance, security gates, existing pins and no-main-merge/no-deploy boundaries. See [roadmap](AUTONOMOUS_ROADMAP_330.md), [tool contracts](TOOL_CONTRACTS.md), [safe export](SAFE_EXPORT_330.md).

Implementation increment: the first bounded standalone ordinary-tree replacement keeps class/ascendancy fixed, rejects socketed jewels/generated nodes/overrides, verifies exact node and mastery selection, engine connectivity and optimistic budget. This is a subset of the final #40 acceptance, not a substitute for compound/cluster/gear/gem, actual quest/Lab, GUI or LIVE criteria. See TOOL_CONTRACTS and DEVELOPMENT_STATE for evidence.

Follow-on implementation: ordinary tree replacement may accompany exact equipment changes in a single isolated request, preserving order and final readback. Synthetic dual-claw → shield with >40 passive additions, two orderings and rollback is a real-engine regression target, not yet owner Slayer/Elemental Hit acceptance. Other compound operation types and special allocations remain future work.

Combined ordinary-tree, gear and main-gem-group implementation increment: one complete main group last, exact boundary and final readbacks, comparison against independently serialized sequential control, negative rollback. Still requires actual CI and special allocation/socket/resource/Slayer/GUI/LIVE acceptance; see state and roadmap.
