# PoB Lab — agent instructions

Goal: experiment with Path of Building builds from ChatGPT via an existing private plugin, authenticated tunnel and local server.

Repo main is a **code state**, not proof of a Windows deployment. Work through narrow PRs, run targeted tests and mark unperformed integration tests as unverified. Refer to README, docs/ARCHITECTURE.md and docs/COMPATIBILITY.md.

**Protected:** Original PoB files are read-only. Do not expose arbitrary shell or all upstream MCP tools, store credentials/builds in GitHub, or alter existing Graphite/WoW infrastructure. Run mutations only on isolated copies. Never claim PoE 3.30 compatibility or numerical parity until PoB GUI regression tests pass. Prefer exact engine-produced statistics with configured active skill, spec, item set and enemy; EHP is not max-hit.
