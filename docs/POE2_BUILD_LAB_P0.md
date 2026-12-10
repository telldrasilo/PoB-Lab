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
  Game-client compatibility with 0.5.5f remains unverified.
- [Current upstream release](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/releases/tag/v0.24.0):
  PoB2 v0.24.0 at `473b801a0c64ab8d735f92077334e49134c4c8c5`.
  Its data still declares target `0_1` and latest tree `0_5`. Tree and gem
  SHA-256 are `52cc4b3e7900b157c16c4c5ac9d8ffd4d78898a18f8ecce973c84beaab4e7f52`
  and `9c748de5622b2e52d90f15b13277d7d5440a69b673dd57042ead49c23072765a`.
  The engine audit verifies exact source file objects and uses a separate
  local Windows headless source copy. The enrolled recipes retain v0.23.1.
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
  comparison uses per-scenario semantics. The private authenticated response
  can deliver PoB share codes and the SHA-256 of each verified XML.
- Preserve all five build tool names and their schemas and keep PoE2
  inspection separate. Existing VM CI executes only declared tests.
  Chat tool registration, production executor qualification, matching
  Windows/GUI, LIVE and artifact delivery retain their acceptance gates.

## Fixed native scenario evidence

Implementation `37b1fafb31b9a92b86ad6a317b5215949970c497`. Windows
development checks passed 153 of 187 PoE2 unit tests with 34 platform
skips and zero failures. Source syntax and diff checks passed. V0.23.1
and v0.24.0 passed assembly, distinct scenario readback, incompatible
gem rejection and exact reimport of all three serialized candidates.
The two runs used independent disposable source trees and fresh LuaJIT
processes. Code/data blobs used by each process matched the corresponding
upstream Git objects. The native modules were built with local MSVC from
the enrolled LuaJIT and luautf8 pins. This is Windows headless evidence
for the fixed scope. The managed Windows VM, GUI, game-client behavior
and installed LIVE are separate checks.

The original candidate `0e16f46ff6c2b92d1a83edf8ad813598b6a6cec7`
reached VM CI attempt `2afd7162-acf7-4aa9-bd4c-2b8bf0f3de08`.
Its Windows job `b56c2dbe-2330-45c3-bb58-13992888eb96` failed with
`PROCESS_FAILED`. Local replay found a Lua multi-return error in
jewellery construction, ring-specific mod storage and an erroneous
20% Shock expectation. The revised candidate passed the original
transaction locally with the corrected calls and explicit 30% readback.
The standalone v0.24.0 audit also exercised its distinct Item and
ModList constructor API.

### Results on both engine profiles

- Pack preset. Arc averages **24.525** damage per hit and costs 14 mana.
- Cold boss preset. All three versions start with Arc at **17.1675**
  average damage per hit.
- Prepared boss with observed 30% Shock. Direct Arc averages **22.31775**.
  Arc with a Lightning Infusion averages **67.4492**. Orb of Storms
  costs 23 mana to place. The preparation requires the orb to expire and
  its remnant to be collected.
- Lightning Conduit averages **117.425** without Shock and **243.7435**
  in the 30% Shock snapshot. It costs 94 mana and has an 8-second
  cooldown in the pinned skill definition. Keep its per-use damage
  separate from Arc's repeatable cast rate.
- The checkpoint has 654 Life, 0 Energy Shield and 0 reserved Spirit for
  all three variants. Largest modeled hits taken for physical, fire,
  cold, lightning and chaos are respectively 654, 503, 595, 595 and 654.
  Recovery, sustain, shock uptime and damage across the whole cycle
  remain unknown. The evidence gives no numerical overall ranking.

Start with Arc and Rapid Casting I when the required Intelligence is
available. Add Orb of Storms when a tier 3 uncut gem is available. Test
remnant collection on a stationary boss and continue casting Arc when
the setup fails. Treat Lightning Conduit as the later option with a
tier 13 uncut gem, an open timing window and enough mana for the cast.
The availability of the declared jewellery in a particular stash is
unknown. The reproducible comparison uses the same three pieces and
one connected Witch passive in every version.

### Evidence identities

- PoB 2 0.23.1 capture SHA-256:
  `5f507d7f289e2cf73edb707d74fe9216705e2aba1aa8cd6dc8995a4ea8f451ee`.
- PoB 2 0.24.0 capture SHA-256:
  `a02a9ead9af6621c3fc2b4b7e9dbd0ca0aa83d47218306db91474b77384342e9`.
  Direct Arc XML `8198b1ef2369a4bb6502be2f7c457f2b11bcacbfe8ab2d9413a300a89fe77378`,
  Orb XML `eac68b345f54ab36c56c25ef24a66b8e73f4b9482d73e5967e9f23064452f056`,
  Conduit XML `8c1f208e401db62e8a530d6105478017eadbde321fd63fea2ad6ade5b5e6e700`.
  These identify the bytes used in the development reimport.

The local index counts loaded definitions for the supported data families
and keeps an explicit gap for environment mechanics. Only eight definitions
have effect semantics in this checkpoint. The counts describe data rows.
Profile attribution remains
explicit even when the two audited releases produce identical numbers.

## Managed delivery candidate

The ordinary authenticated gateway has an opt-in binding for the two
PoE2 tools. Lookup has no engine dependency once the binding is installed.
Design accepts the fixed current profile and an explicit availability
list. It uses one capture process and three independently supervised
reimports. Each worker request fits the existing 64 KiB bound. The
private response contains the native share code only after the gateway
checks the exact XML digest and the full readback for each candidate.
The gateway withholds every code after partial failure or uncertain
termination. The route persists no build and uses no owner XML.

The Windows host uses the existing private transport's fixed addressing,
strict SSH host key check and permission checks. An explicit
`POBLAB_ENABLE_POE2_BUILD_LAB` opt-in and protected `poe2-build-lab.json`
binding are required. The Linux guest has a separately admitted
`build-lab-runtime.json` manifest with independently checked code/runtime
digests, a separate durable admission root and two exact forced-command
names. The namespace guardian and its completion proof apply to each
native process. Existing read-only import and VM CI recipe bindings keep
their current files and command names.

The local authenticated MCP test on v0.24.0 returned the three codes only
after four native processes completed, starting with a lookup without
an input build. The test inflated every returned code and matched all
three XML digests. This exercised the gateway, wire and worker. The
Windows-to-guest connection, Linux namespace execution of the new
operation, and controlled installation need matching acceptance. The
host check found that the production PoE2 SSH identity and guest
bindings are absent. The installed App-backed plugin points at the
existing gateway. Its package does not hold MCP tool implementations.
