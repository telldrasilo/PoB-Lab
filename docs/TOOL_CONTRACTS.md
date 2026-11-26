# Private ChatGPT MCP contract — draft 3.30 (2026-11-26)

Authenticated JSON-RPC POST /mcp; existing Graphite stdio tunnel bridge forwards to loopback bearer-protected endpoint.

| Exposed tool | Arguments | Response |
| --- | --- | --- |
| pob_status | {} | Gateway readiness and limitations; not PoE version approval |
| pob_list_builds | {} | Up to 150 sorted safe regular single-link XML basenames (<=5 MiB), no paths or content validation; directory scan cap 4096 entries, overflow BUILD_CATALOG_LIMIT |
| pob_inspect_build | {build_name: "1.xml", query?: object} | Pinned headless stats including crit, regeneration, movement and mitigation where available; bounded skill/slot/mastery counts, numeric node IDs, safe equipment attributes and exact whitelisted numerical item-affix signals (never full raw mods), selected scenario and missing-field list |
| pob_simulate (opt-in only) | {build_name, changes: [1–8 allowlisted operations]} | Isolated baseline/candidate metrics, deltas, requirements and readback evidence; no XML save/export |

Default catalog is the first three tools. The draft's `POBLAB_ENABLE_EXPERIMENTS=true` (launcher `-EnableExperiments`) explicitly adds the fourth tool; it does not change the owner deployment by itself. The exact schemas live in `src/server.mjs` and `src/research.mjs`. Supported change types: equip_item, set_level, set_flask_active, set_config, set_gem_level, set_gem_quality, set_mastery_effect, select_spec, select_item_set, update_tree_delta. Query options: stat_fields (max 100), node_search (max 50), ailments, timeless_jewels, stat_weights (max 8 probes). Not arbitrary upstream calls. Internal Bloodline tests are not a public Bloodline mutation operation.

**Not exposed:** arbitrary Lua/upstream tools, raw XML/item modifier lines, external URLs, source writes, private variant save/list/inspect. The latter require trusted local configuration and are not in the MCP catalog. See [SAFE_EXPORT_330.md](SAFE_EXPORT_330.md). Missing engine metrics are `null` and listed under `diagnostics.missingStats`; mastery counts are descriptive, not named passive effects. `equipment.items[].modSignals` has at most 16 exact, whitelisted English affix matches per item; omitted/unknown/conditional lines are not inferred, and these are **not** complete or effective item stats. Invalid tools return UNKNOWN_TOOL. The manual local gem experiments are not authorization to activate isolated simulations or persist variants. Malformed UTF-8 and invalid nonfinite RPC IDs fail before dispatch; omitted arguments are allowed for zero-argument tools, explicit null is not. Current deployment and GUI parity remain unverified.

Methods: initialize, notifications/initialized, ping, tools/list, tools/call. The actual ChatGPT tunnel/plugin interoperability must be tested before claiming completion.
