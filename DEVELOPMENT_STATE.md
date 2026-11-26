# PoB Lab — operational state

Snapshot observed 2026-11-26. This is a resume aid, not authority. Resolve live HEAD and CI on every entry; this document intentionally records the observed parent rather than its own future SHA.

- Active draft: [PR #30](https://github.com/telldrasilo/PoB-Lab/pull/30), branch `feat/330-safe-export-foundation`, base `feat/330-mastery-effects`.
- Observed product revision: `11566e3133f4168d922b0bd27f7b7235660b6524`.
- UNIT: PASS on that revision, [45628858849](https://github.com/telldrasilo/PoB-Lab/actions/runs/45628858849); Linux and Windows jobs successful.
- WIN: PASS on that revision, [45628858699](https://github.com/telldrasilo/PoB-Lab/actions/runs/45628858699); all listed job steps successful, including pinned engine, Bloodline, two masteries, bridge smoke and authenticated local CI MCP.
- REIMPORT: historical positive independent acceptance at cd9e9b4 (45625856394); inspect precise positive markers for claims on later revisions. WIN success alone is not a separate assertion about every branch of the tests.
- GUI / owner LIVE: UNVERIFIED for 3.30/current deployment. CI-local MCP is not owner LIVE.
- Current deliverable: P0 remaining security and P1 internal private variant persistence hardening. No P0/P1 completion claimed.
- Next: inspect latest WIN markers and source for private listing/cancellation; review remaining P0 security (XML parser/decompression, Windows reparse/TOCTOU/ACL, token/origin, stdout/stderr, concurrency/cleanup). Then implement feasible deterministic permission/ENOSPC/mid-write cancellation and crash/retention tests without weakening guards. Track real filesystem limitations separately. Move to independent P2 only when dependencies permit.
- Governance rollout: AGENTS.md v2, development/review skills and web eval protocol added as documentation-only changes; behavioral evaluation not yet executed. Preserve product test evidence at its actual SHA and inspect new HEAD CI separately.
- Boundaries: no merge/deploy, owner Builds mutation, public persistence endpoints, Trade API, credentials or upstream pin changes.
