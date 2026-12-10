# PoE 2 Build Lab P0 (#44)

## BL-00 — profile and first case

Target game patch is PoE 2 **0.5.5f**, selected by the owner on 10 December 2026. The
[1.0 release FAQ](https://store.steampowered.com/news/app/2694490/view/698783137904199598)
announces launch at 22:00 Moscow time on 11 December. The 1.0 Duelist,
two-handed sword, Ready Stance and Charged Slash are a separate brief.
Keep their playability and numerical qualification open.

- Research baseline `2b0759c2d912251cd1a4f007cf007922b75f8980`,
  [#44](https://github.com/telldrasilo/PoB-Lab/issues/44), integration draft
  [#43](https://github.com/telldrasilo/PoB-Lab/pull/43). The installed VM CI
  observed the baseline and all four existing jobs passed in
  `c4228f4d-a562-4378-84a2-2b58d8d113d1`. See the
  [VM CI acceptance record](https://github.com/telldrasilo/PoB-Lab/blob/aaf51fb1e728190d6a0bd01389dc2a5315e780c7/docs/VM_CI_INTEGRATION.md).
- Enrolled research calculation profile: PoB2 0.23.1,
  `7d6f530cbdab20389ff8bc6ba97a37ac27f74e41`, target `0_1`, tree
  `0_5`. SHA-256 of `src/TreeData/0_5/tree.lua` is
  `20a3a60289ad8275860bfef2b9943f0144f7beaea3d38af603e7a473bda2e055`.
  The SHA-256 of `src/Data/Gems.lua` is
  `1ccea00a77c66dded39ee6c5d477d705c0e2602348d752982d075ac56136ffe1`.
  Evidence for this profile does not establish 0.5.5f compatibility.
- [Current upstream release](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/releases/tag/v0.24.0):
  PoB2 v0.24.0 at `473b801a0c64ab8d735f92077334e49134c4c8c5`.
  Its data still declares target `0_1` and latest tree `0_5`. Tree and gem
  SHA-256 are `52cc4b3e7900b157c16c4c5ac9d8ffd4d78898a18f8ecce973c84beaab4e7f52`
  and `9c748de5622b2e52d90f15b13277d7d5440a69b673dd57042ead49c23072765a`.
  Audit these files by SHA. The shared tree label does not imply identical
  data. Keep the enrolled pin and its baselines as they are.
- The installed gateway reports `330-bounded-import-1`. The PoE2
  inspection startup binding and the experiment/lookup contracts have
  separate activation and readback requirements.

### Brief

Build a late-campaign Witch lightning caster that can open fights against a
single boss without preloaded effects. Favor an easy start and recovery
after a missed setup. Compare direct Arc, an Orb of Storms setup that can
supply a Lightning Infusion when its orb expires, and a separate Lightning
Conduit payoff window after Shock. Arc remains the clear and fallback action
in all three. Model a level 52 checkpoint with the Act 4 resistance preset,
without quest bonuses, ascendancy or weapon swap.
Assume access to the named gems and jewellery only when explicitly stated.
SSF or trade and actual inventory remain unknown. Use no price estimates.

For Orb of Storms, the target must stay in range long enough for bolts and
the player must collect the remnant for an Infusion. For Lightning Conduit,
the boss has to be Shocked while the skill is available. Treat projectile
overlap, repetitions, sustained Shock, acquisition and encounter timings
as unverified until observed. A 30% Shock scenario is a controlled input.
Overcharge strengthens and reflects Shock. Shock Conduction propagates
Shock from another enemy. Neither enters the single-target starter list.

### Compatibility proposal

- Candidate `pob_find_mechanics` accepts a fixed profile ID, a bounded
  localized effect query, an optional allowed relation filter and a result
  limit of 1–12. No XML, build name, path, URL or arbitrary data source.
  Return entries, provenance, relation/conditions and family coverage.
- Candidate `pob_design_poe2_build` accepts a supported brief ID with
  profile and actor constraints, plus explicitly confirmed availability.
  It returns typed blueprint IDs, requirements, scope and experiment
  results only after a verified bounded executor completes. Unknown
  profiles and unsupported interactions return explicit refusals. Native
  comparison uses per-scenario semantics. A candidate artifact may become
  available by opaque ID after a fresh reimport and acceptance of the
  private storage path. No public storage or caller-provided path.
- Preserve all five build tool names and their schemas and keep PoE2
  inspection separate. Existing VM CI executes only declared tests.
  Chat tool registration, production executor qualification, matching
  Windows/GUI, LIVE and artifact delivery retain their acceptance gates.
