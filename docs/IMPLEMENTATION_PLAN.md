# Implementation plan

> **Status (2026-12-09):** Historical initial plan. Preserve applicable criteria; current sequencing in PRODUCT_ROADMAP.md.

| Gate | Deliverable | Actual acceptance |
| --- | --- | --- |
| 0 — repository | Docs, safe gateway code and unit tests | Node 22 tests, GitHub review |
| 1 — local PoB | Pinned upstream pob-mcp + PoB source + compatible Lua command on Windows | **Headless calculations confirmed on owner's Windows 2026-11-12; GUI parity outstanding** |
| 2 — transport | Local HTTP gateway + private existing tunnel | Auth, origin, rate, malformed requests and plugin interoperability |
| 3 — ChatGPT | Private plugin mapped to four bounded tools | Actual chat-to-local PoB test on a copy |
| 4 — 3.30 | Update source and Lua, rerun full regression matrix | No regression, parity or security failures |
| 5 — optimization | Normalized stats, batches, explicit exported variants | Reproducible frozen-scenario Pareto evaluation |

2026-11-13 proposed follow-up: extend the existing read-only `pob_inspect_build` snapshot with numeric crit/regeneration/movement/mitigation fields already used by the parity CLI, plus bounded gem/mastery/slot counts and explicit null/missing fields. Keep raw equipment modifiers and mastery effect text local; no new MCP tool or simulation permission. Windows real-engine CI and owner's running server refresh are separate acceptance gates.

Do not confuse passing isolated tests with a Windows installation. GitHub changes do not deploy the local server. No Graphite/WoW Site or tunnel modifications are authorized by a GitHub commit.

2026-11-12: real Windows headless smoke passed (`HEADLESS_CORE_STATS_AND_TREE_PASSED`). Next: use `scripts/capture-parity.ps1` to select one genuine XML, produce a local metrics/configuration baseline, then manually compare matching GUI scenarios. Do not enable POBLAB_APPROVED_ENGINE until numerical parity is established. Upstream item-text negative case remains separately tracked in issue #13.


2026-11-12 controlled experiments: operator-local `capture-parity.ps1 -BuildPath ... -Experiments` adds a reproducible baseline control and isolated one-parameter runs (character level -1; shock effect -10 only with explicitly active shock). Every run uses a new headless process on a private XML copy and validates SHA-256. **Only passing local runs** unlock further *engineering evaluation*, not authorization of the ChatGPT exposed mutation tool. GUI variant parity, item modifications (#13), PoE 3.30 and tunnel/plugin security gates stay open.


2026-11-12 structural audit implementation: use frozen `getSkills`, `getItems`, `getTree`, `getMasteryOptions`, spec/item-set enumeration and configuration to produce a local JSON inventory. Generate an explicit list of low-risk *measurement hypotheses* only where source gem level/quality bounds permit testing, not speculative gear improvements. Next milestone after owner's local audit: build candidates from real character state and validate one variable on a disposable clone. No claim of 3.30 parity.


2026-11-12: owner local structured audit of Hierophant 97 succeeded: 130 nodes, 7 masteries, 6 groups / 24 gems, five evidence-only **secondary-group** gem level hypotheses (Cooldown Recovery 3→4, Faster Attacks 19→20, CWDT 6→7, Enfeeble 9→10, Punishment 9→10). No main-skill gem candidates were emitted. Added operator-local `-GemTrials` mode for independent measured trials with readback of exact changed gem and unchanged other gems/source XML; **do not treat a trigger-linked gem adjustment as usable until trigger level constraints and real combat uptime are checked**. Full numerical/skill-part and 3.30 parity remain a separate gate; item mutation #13 remains blocked.
