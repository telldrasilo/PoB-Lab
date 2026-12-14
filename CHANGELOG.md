# Changelog

Historical release-candidate notes, retained as written for their original scope. For later implementation changes use [merged pull requests](https://github.com/telldrasilo/PoB-Lab/pulls?q=is%3Apr+is%3Amerged) and Git history; for current availability use [the handoff](DEVELOPMENT_STATE.md) and live MCP. The "Unreleased" wording below belongs to the original 0.2.0 candidate, not present-day operational status. Code acceptance of that candidate is recorded in [release stabilization](docs/RELEASE_STABILIZATION.md). This file is not a second status register.

## 0.2.0 — Unreleased (release stabilization)

Candidate changes relative to the previous main baseline:
- Frozen PoE 3.30 PoB/LuaJIT/bridge with separate real Linux and Windows validation.
- Bounded inspection, defensive metrics, selected mastery and skill/part readback, research queries and comparable snapshot fingerprints.
- Isolated ordinary gear, flasks, passive trees, masteries, clusters and gem-group transformations; exact mutation and reimport checks. Supported combinations only, not a universal legality proof.
- Opt-in offline XML/native share-code import and optional isolated experiments; no URL fetching or persistence of imports.
- Internal-only, gated private variant storage with independent reimport, checksum and bounded metadata.
- Bounded child transport, response correlation, sanitized diagnostics, request/session limits, file identity and request validation.

Not accepted yet: final candidate Windows tests, independent security review, owner GUI and LIVE. Full automatic optimization, all ailment scenarios and compound paid cluster allocation are deferred. No upstream trade access, public save endpoint, owner XML overwrite or automatic deployment. See docs/RELEASE_STABILIZATION.md for evidence and gates.
