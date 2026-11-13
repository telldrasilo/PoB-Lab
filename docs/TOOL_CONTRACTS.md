# Private read-only ChatGPT MCP contract (v0.2)

Authenticated JSON-RPC POST /mcp; existing Graphite stdio tunnel bridge forwards to loopback bearer-protected endpoint.

| Exposed tool | Arguments | Response |
| --- | --- | --- |
| pob_status | {} | Gateway readiness and limitations; not PoE version approval |
| pob_list_builds | {} | Whitelisted saved XML basenames only, no paths |
| pob_inspect_build | {build_name: "1.xml"} | Pinned headless stats including crit, regeneration, movement and mitigation where available; bounded skill/slot/mastery counts, numeric node IDs, safe equipment attributes and exact whitelisted numerical item-affix signals (never full raw mods), selected scenario and missing-field list |

**Not exposed:** pob_simulate, Lua, arbitrary upstream tools, raw XML/item modifier lines, mastery effect text, external URLs, writes. Missing engine metrics are `null` and listed under `diagnostics.missingStats`; mastery counts are descriptive, not named passive effects. `equipment.items[].modSignals` has at most 16 exact, whitelisted English affix matches per item; omitted/unknown/conditional lines are not inferred, and these are **not** complete or effective item stats. Invalid tools return UNKNOWN_TOOL. The manual local gem experiments are not authorization for remote mutation.

Methods: initialize, notifications/initialized, ping, tools/list, tools/call. The actual ChatGPT tunnel/plugin interoperability must be tested before claiming completion.
