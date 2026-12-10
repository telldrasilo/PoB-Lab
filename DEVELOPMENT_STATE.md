# PoB Lab • current handoff

10 December 2026. Recheck live refs and installed state on entry. [Strategy](docs/PRODUCT_ROADMAP.md) owns priority. The [previous snapshot](https://github.com/telldrasilo/PoB-Lab/blob/f8d8a9f4153956e603330dcc4c5efa21abe2c6d8/DEVELOPMENT_STATE.md) preserves source, quota, exact receipts, earlier ACL and archive failures, and staging experiments. Detailed milestones remain in [#44](https://github.com/telldrasilo/PoB-Lab/issues/44).

## Current dependency

- Work in `research/poe2-engine` for the first practical PoE2 import. Resolve [integration draft #43](https://github.com/telldrasilo/PoB-Lab/pull/43) separately. Accepted main is `70dfa4a9d79333175e63bed28bf2635c0eca0751`.
- Last owner-reported installation is `4f3fee64038a18ae1f547dbd634059fcf86432e5`. MCP readback showed gateway_ready, adapter 330-bounded-import-1 and PoE1 import/simulation. The new diagnostics, retry metadata and PoE2 launcher profile are source candidates. PoE2 production imports remain disabled.
- Job `137b28cc-3511-4373-9fe0-b0e9f4f38c23` on `515097ea77c55b8172e2ce7e380e93ef519f407f` remains UNVERIFIED / EVIDENCE_UNVERIFIED. Four recipes are enrolled. Zero queued with recovery_or_busy true is blocked. The owner's campaign log recorded 410 UNIT passes and successful LuaJIT compilation, followed by archive quota exhaustion before numerical acceptance. The earlier 51ba3db8 recovery is complete.
- Owner Windows Check at `6e59cc4` passed streams, native checks and 416 Node tests with 36 platform skips. The later transition stopped on a wrong receipt before recovery or Stop. The owner requested minimal storage and queue repair. The candidate bounds public and R1 staging to two full working trees, including ordinary failure paths. Native acceptance of that scheduling change remains pending. Detailed evidence is in #44.

## Next actions

1. Complete only the already approved 137b28cc queue recovery using the existing staged wrapper, current guest evidence and exact acknowledgment. Keep the original history. Read back the result, queue and working PoE1 gateway before any submission.
2. Qualify a frozen campaign candidate through the enrolled CI, then endgame and the revised R1 schedule. Measure actual storage and runtime. The source-level two-tree bound and the successful old oracle25 baseline do not establish full numerical acceptance. The dispatcher already fetches these scripts, so no diagnostic installation is needed for this test.
3. The broader [diagnostic transition](docs/CI_DIAGNOSTICS.md#apply-the-scoped-transition) remains separately approved and deferred during the minimal repair. Installed controller, runtime and guest dispatcher remain unchanged. Any future application keeps its original checks and receipts.
4. Finish the [production import dependencies](docs/POE2_IMPORT_INTEGRATION.md) including separate enrollment, identity and lifecycle, combined PoE1 regression and separately authorized activation and LIVE. Reuse the accepted compiler prerequisites. LF-Performance-Lab is not a standing PoB executor.

Pins/profile remain **PoB2 0.23.1 / tree 0_5**: PoB `7d6f530cbdab20389ff8bc6ba97a37ac27f74e41`, LuaJIT `2460b3ff93a1c955de3d62cfc825de7d68dc272e`, UTF8 `1bb70d45208d4033dcc75efee968be70534dd3ab`. Fixed Linux/Windows numerical acceptance at **ae89891f432a48390bf790669214f71ddae11d0d** remains valid in its original scope: [Linux](https://github.com/telldrasilo/PoB-Lab/issues/44#issuecomment-7548175238), [owner offline Windows/MSVC](https://github.com/telldrasilo/PoB-Lab/issues/44#issuecomment-7551611013). Actual game 1.0, matching GUI and general independent REIMPORT remain open.

Original unresolved criteria remain: #31/#32 P0 correctness/security, #34 storage, #35 release, #13/#23 upstream/measurement, #3/#4 GUI/LIVE, #39/#40 transforms, #37/#41 conditions, #36 optimizer, #38/#42 data/craft/stash and #44 R1–R6. No issue is closed by this preparation.
