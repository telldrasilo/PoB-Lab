# Implementation plan

| Gate | Deliverable | Actual acceptance |
| --- | --- | --- |
| 0 — repository | Docs, safe gateway code and unit tests | Node 22 tests, GitHub review |
| 1 — local PoB | Pinned upstream pob-mcp + PoB source + compatible Lua command on Windows | Headless capabilities, calculations and GUI parity |
| 2 — transport | Local HTTP gateway + private existing tunnel | Auth, origin, rate, malformed requests and plugin interoperability |
| 3 — ChatGPT | Private plugin mapped to four bounded tools | Actual chat-to-local PoB test on a copy |
| 4 — 3.30 | Update source and Lua, rerun full regression matrix | No regression, parity or security failures |
| 5 — optimization | Normalized stats, batches, explicit exported variants | Reproducible frozen-scenario Pareto evaluation |

Do not confuse passing isolated tests with a Windows installation. GitHub changes do not deploy the local server. No Graphite/WoW Site or tunnel modifications are authorized by a GitHub commit.
