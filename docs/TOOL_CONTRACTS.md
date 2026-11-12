# Private read-only ChatGPT MCP contract (v0.2)

Authenticated JSON-RPC POST /mcp; existing Graphite stdio tunnel bridge forwards to loopback bearer-protected endpoint.

| Exposed tool | Arguments | Response |
| --- | --- | --- |
| pob_status | {} | Gateway readiness and limitations; not PoE version approval |
| pob_list_builds | {} | Whitelisted saved XML basenames only, no paths |
| pob_inspect_build | {build_name: "1.xml"} | Pinned headless stats, skill groups, numeric node IDs, gear names (no raw mods), selected scenario |

**Not exposed:** pob_simulate, Lua, arbitrary upstream tools, raw XML/items, external URLs, writes. Invalid tools return UNKNOWN_TOOL. The manual local gem experiments are not authorization for remote mutation.

Methods: initialize, notifications/initialized, ping, tools/list, tools/call. The actual ChatGPT tunnel/plugin interoperability must be tested before claiming completion.
