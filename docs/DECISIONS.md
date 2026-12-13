# Architecture decisions

Original bootstrap decisions, retained as historical rationale. Current architecture, dependencies and authorization are defined by [ARCHITECTURE](ARCHITECTURE.md), [the product roadmap](PRODUCT_ROADMAP.md), [AGENTS](../AGENTS.md) and accepted source/PR evidence. Historical runtime/version details below are not current installation instructions or new permissions.

- ADR-001: A separate private PoB-Lab repository, not a fork of Graphite or WoW Market.
- ADR-002: Stock Path of Building and ianderse/pob-mcp are versioned external dependencies; third-party GPL-3.0 code is not vendored into this project.
- ADR-003: Reuse the user's working private plugin / secured tunnel pattern; no ChatGPT Site needed.
- ADR-004: Local Node 22 gateway offers a narrow stable MCP contract, not full upstream passthrough.
- ADR-005: Every mutation runs in a temporary isolated working copy. No automatic write to the source Builds directory.
- ADR-006: 3.29/3.30 compatibility must be checked by current-engine GUI parity; unverified engines cannot run simulations.
- ADR-007: Start with dependency-free JSON-RPC MVP; move to official MCP SDK only if required by tested interoperability.
