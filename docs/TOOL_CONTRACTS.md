# ChatGPT-facing MCP contract (v0.1)

All tools are called through authenticated JSON-RPC POST /mcp. No arbitrary upstream tool router.

| Name | Arguments | What it returns |
| --- | --- | --- |
| pob_status | {} | Gateway status, NOT engine/GUI parity |
| pob_list_builds | {} | Whitelisted XML filenames |
| pob_inspect_build | {build_name: "Example.xml"} | XML summary and optional live PoB stats |
| pob_simulate | {build_name: "Example.xml", changes: [...]} | Baseline and candidate outputs from same ephemeral process, engine gate required |

Allowed change entries (up to eight): flask {type:"flask",slot:1..5,active:boolean}; level {type:"level",level:1..100}; passive spec {type:"spec",index:1..30}; item set {type:"item_set",index:1..30}; config {type:"config",key:"enemyIsBoss",value:"None|Boss|Pinnacle|Uber"}; or allowlisted boolean combat flags in src/guards.mjs.

Output is raw upstream MCP tool result; do not infer total-totem DPS, guaranteed 50% shock or max-hit from EHP. Comparing different combat scenarios is not an item improvement. No changes are persisted to original PoB files.
