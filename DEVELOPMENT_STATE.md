# PoB Lab • current handoff

10 December 2026. Recheck live refs and installed state on entry. [Strategy](docs/PRODUCT_ROADMAP.md) owns priority. The [previous snapshot](https://github.com/telldrasilo/PoB-Lab/blob/f8d8a9f4153956e603330dcc4c5efa21abe2c6d8/DEVELOPMENT_STATE.md) preserves source, quota, exact receipts, earlier ACL and archive failures, and staging experiments. Detailed milestones remain in [#44](https://github.com/telldrasilo/PoB-Lab/issues/44).

## Current dependency

- Work in `research/poe2-engine` for the first practical PoE2 import. Resolve [integration draft #43](https://github.com/telldrasilo/PoB-Lab/pull/43) separately. Accepted main is `70dfa4a9d79333175e63bed28bf2635c0eca0751`.
- On 10 December the managed checkout HEAD matched the owner-reported `4f3fee64038a18ae1f547dbd634059fcf86432e5`. Earlier MCP readback showed gateway_ready, adapter 330-bounded-import-1 and PoE1 import/simulation. The new diagnostics, retry metadata and PoE2 launcher profile are source candidates. PoE2 production imports remain disabled.
- The candidate [local workflow](ci/project.json) names the three native Linux recipes. Each includes UNIT. The [installed route](docs/CI_INFRASTRUCTURE.md#actual-execution) still requires the current research tip. Discovery alone proves neither execution of a topic branch nor Windows enrollment.
- The approved storage-incident recovery is complete: job `137b28cc-3511-4373-9fe0-b0e9f4f38c23` is FAIL / OWNER_RECOVERY_CONFIRMED, with its original evidence and timestamps preserved. MCP independently confirmed the result. The existing four-recipe queue accepted subsequent jobs and released its slot automatically after each completion. Final readback was zero queued, no active job and recovery_or_busy false; the PoE1 gateway remained ready.
- Exact source `72204211d6ec95841ae0fd092f2922a908bb886e` passed native campaign, endgame and full revised R1 on the owner VM. The public results matched their complete fixed baselines. The [two-tree schedule](docs/POE2_IMPORT_INTEGRATION.md#public-native-qualification-preparation) is qualified for these runs; Git objects, toolchains, logs and pre-existing directories are outside that bound. Peak storage, remaining quota and old-directory inventory were not measured. Detailed job IDs, durations, source validation and the earlier `6e59cc4` Windows Check are recorded once in [#44](https://github.com/telldrasilo/PoB-Lab/issues/44).

## Next actions

1. Finish the [production import dependencies](docs/POE2_IMPORT_INTEGRATION.md) including separate enrollment, identity and lifecycle, combined PoE1 regression and separately authorized activation and LIVE. Reuse the accepted compiler prerequisites. LF-Performance-Lab is not a standing PoB executor.
2. The broader [diagnostic transition](docs/CI_DIAGNOSTICS.md#apply-the-scoped-transition) remains separately approved and deferred. The completed repair used the existing dispatcher and queue; installed controller, runtime and guest dispatcher remain unchanged. Any future application keeps its original checks and receipts and begins from the recovered current state.

Pins/profile remain **PoB2 0.23.1 / tree 0_5**: PoB `7d6f530cbdab20389ff8bc6ba97a37ac27f74e41`, LuaJIT `2460b3ff93a1c955de3d62cfc825de7d68dc272e`, UTF8 `1bb70d45208d4033dcc75efee968be70534dd3ab`. Fixed Linux/Windows numerical acceptance at **ae89891f432a48390bf790669214f71ddae11d0d** remains valid in its original scope: [Linux](https://github.com/telldrasilo/PoB-Lab/issues/44#issuecomment-7548175238), [owner offline Windows/MSVC](https://github.com/telldrasilo/PoB-Lab/issues/44#issuecomment-7551611013). Actual game 1.0, matching GUI and general independent REIMPORT remain open.

Original unresolved criteria remain: #31/#32 P0 correctness/security, #34 storage, #35 release, #13/#23 upstream/measurement, #3/#4 GUI/LIVE, #39/#40 transforms, #37/#41 conditions, #36 optimizer, #38/#42 data/craft/stash and #44 R1–R6. No issue is closed by this preparation.
