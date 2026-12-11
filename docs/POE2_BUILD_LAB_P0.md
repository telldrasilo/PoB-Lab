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

Start with level-5 Arc and Rapid Casting I when the required Intelligence
is available. Add level-5 Orb of Storms using a level-5 Uncut Skill Gem
or an existing level-5 gem. Test remnant collection on a stationary boss
and continue casting Arc if the setup fails. Try level-13 Lightning Conduit
when Shock and the mana for the cast are available. A level-13 Uncut Skill
Gem makes the compared Conduit.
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

## Windows and GUI evidence

Research revision `2ef99945d0a1237cc794df8f0b64758906177a08` ran the full
Windows UNIT suite with 464 passes, 40 platform skips and zero failures.
The local test log SHA-256 is
`fb9133a296f70030e38653d0436e515cbb61cfb2c48d1ca65ed0c21260c2c703`.
Its shared VM CI attempt `0e5a1339-a2cf-4065-9dad-37a57fa4f763` passed.
Campaign, endgame, R1 and fixed Windows reported verified receipts
`b2d8089a-2afa-496b-b29e-ae8e07a3a2f6`,
`cdc8851b-1166-4e0a-a21d-129b89799608`,
`7bdb1ab4-7dfd-4a2a-9d09-2a58875dfea2` and
`d05fd515-747a-4c8c-9f36-c9c029adef94`.
Those recipes retain v0.23.1.

Research revision `5bd115c72c6bdb0b50bba197873f8e6ae5ac326c`
passed the same 464 Windows UNIT cases with 40 platform skips and
zero failures. Its exact VM CI attempt
`b5554db6-978a-4f66-9ff8-6cc3706ead3e` verified Campaign, Endgame
and fixed Windows. R1 `6b65989a-0bbb-423c-a439-0d446c5e62c1`
is unverified. The owner-local Show returned stage `engine`, exit
`125` and diagnostic `UNKNOWN`. The PoB MCP projected
`VM_CI_RECEIPT_UNVERIFIED`. The current Linux worker's last scoped
diagnostic needs an owner-authenticated read of the guest log before
any retry or production activation.

The official portable v0.24.0 Windows GUI opened all three exact reimported
XMLs. The official archive SHA-256 was
`21cc9027d50ecdbca77bf6ff317aa9fc00f4f31ad49de81c39fb970ad207857a`.
The UI showed 24.5 average hit for Arc against a regular level-52 target
and 17.2 against the cold boss. The prepared boss showed 22.3 for Arc,
67.4 for infused Arc and 243.7 for Lightning Conduit at explicitly entered
30% Shock. Conduit showed 117.4 in its separate cold control, 94 mana
and 8.019 seconds of displayed cooldown. Arc showed 14 mana, and the
checkpoint showed 654 Life and 17.7 mana regeneration per second. No
GUI scenario edit was saved. The SHA-256 of each reopened XML still
matched the Windows reimport evidence above.

## Managed delivery candidate

The ordinary authenticated gateway has an opt-in binding for the two
PoE2 tools. Lookup has no engine dependency once the binding is installed.
Design accepts the fixed current profile and an explicit availability
list. It uses one capture process and three independently supervised
reimports. Each worker request fits the existing 64 KiB bound. The
private response contains the native share code only after the gateway
checks the exact XML digest and the full readback for each candidate.
Each result card carries the exact skill groups, prerequisites, combat
setup, fallback, measured resource costs and the shared upgrade path.
The gateway withholds every code after partial failure or uncertain
termination. The route persists no build and uses no owner XML.

The protected `poe2-build-lab.json` file enables the pair in the existing
managed Windows profile. `POBLAB_ENABLE_POE2_BUILD_LAB=false` is a local
disable switch. The loopback gateway and existing tunnel both require
private ACLs. The ordered catalog checker expects precisely the two extra
tools after the existing entries only under that binding.
The [Windows host candidate](https://github.com/telldrasilo/PoB-Lab/commit/fbdbe58a26c50d691d0a53901f8b9f829ce9aa6f)
was prepared from installed `23b34287403a1e7ad09511b68e59805d2058f533`.
It keeps the launcher and PoE1 engine pins. The exact catalog helper is a
protected runtime file. Its transition uses the reviewed managed Stop and
Start with a rollback receipt, outside ordinary Update.
The candidate's Windows UNIT run passed 235 out of 240 with five platform
skips. Its exact PowerShell catalog matrix and a temporary Windows ACL
binding check both passed.

The activation plan calls for an independently admitted root-owned
`build-lab-runtime.json` manifest, immutable code/runtime digests and
a separate durable admission root. The proposed `pobbuildlab` account uses
only the distinct `pob2-build-lab-host` identity and the root-managed
`ssh-build-lab-entry.sh`. The key's forced command accepts exactly
`probe-build-lab-v1` and `build-lab-v1` and requires forwarding, agent
and PTY restrictions. The existing namespace guardian and its completion
proof apply to each process. The historical read-only import and CI keep
their own identities, ephemeral test inputs and command allowlists.

The local authenticated MCP test on v0.24.0 returned the three codes only
after four native processes completed, starting with a lookup without
an input build. The test inflated every returned code and matched all
three XML digests. This exercised the gateway, wire and worker. The
Windows-to-guest connection and controlled installation need matching
acceptance. A follow-up within the enrolled R1 recipe exercises the
composed Linux namespace worker at v0.24.0 after retaining the original
v0.23.1 tests and receipt schema. The qualification invokes four isolated
processes and compares the three prepared-window numbers and decoded
artifacts. The probe through the documented `pobadmin` path resolved the
registered host and required interactive authentication. An owner-authenticated
Ubuntu session is needed for the approved one-time provisioning after checks.
The installed App-backed plugin still points at the existing gateway.

### Activation checklist

1. Freeze the accepted research and Windows host revisions. Stage clean,
   exact source and runtime archives from the qualified research SHA and
   v0.24.0 pin. Validate their project and runtime inventories with
   `inspectPreparedArtifact` and retain reviewed digests before installation.
   The local candidate source archive of `5bd115c7` has SHA-256
   `21c7f6cae30b031effa444812997d30559560fa5d3720e807bfb16a91bbdab49`. Its 204 files match the published Git blobs and
   executable modes.
   The current-engine qualification runs unprivileged from ordinary Ubuntu
   and accepts the prepared fixed layout `artifact`, `project`, `scratch`
   and `state`. The prepared artifact contains empty `home` and `tmp`
   mount points. The sandbox mounts private tmpfs over them after binding
   the artifact read-only at `/work`.
2. Use the documented `pobadmin` session to establish the dedicated
   unprivileged account and a root-controlled restricted authorized key.
   Put the reviewed controller and wrapper under
   `/opt/pob-lab-poe2/build-lab-controller`, production code under
   `/opt/pob-lab-poe2/releases/<projectRevision>` and the runtime under
   `/opt/pob-lab-poe2/artifacts/<runtimeDigest>`. Keep the account's
   private scratch and durable state in `/var/lib/pob-lab-poe2/build-lab`.
   The manifest `/etc/pob-lab-poe2/build-lab-runtime.json` contains version 1,
   projectRevision, codeDigest and runtimeDigest, with read access for
   the calculation account and write access for the trusted administrator.
3. Keep the separate Windows key under the owner's protected `.ssh`
   directory and use the existing strictly verified guest host identity.
   Probe both the allowed typed identity response and refusal of an
   unapproved command before a native request. Verify the complete private
   reply through Windows SSH and retain timing and completion evidence.
4. Prepare the protected host binding and reviewed runtime transition only
   after the applicable checks. Check the exact old and new ordered catalogs,
   retain the existing managed launcher and snapshots, and verify rollback
   from a confirmed stopped state. Confirm both approved tools from the
   existing private plugin with no input build, then confirm the three
   reimported digests from its result. Record the installed revision and LIVE
   receipt separately from development runs.

## Corrections after the independent December 10 audit

The source for the initial corrections was `dceb7f9ae6ad83317405153b97628d4cf25952c4`.
The separately tested host candidate for that group was
`ea31eb185fd847e72c1f522c5e94de5ec476dd72`. The installed checkout remained
`23b34287403a1e7ad09511b68e59805d2058f533` when read back.
Windows UNIT recorded 467 passed and 40 skipped for research, 236 passed
and five skipped for the host. The source-only PoE2 import remains opt-in
by a separately provisioned binding. The managed gateway and plugin have
no matching LIVE receipt.

The owner read the retained R1 log for
`b5554db6-978a-4f66-9ff8-6cc3706ead3e`. It records completed
`managed-batches` and `parallel-isolation`, followed by
`INSPECT_CLOSE_UNCONFIRMED / EXECUTE / SANDBOX_PROCESS_FAILED`.
The focused PoB CI-guest check at `4b918bd76ef8e6ec519efce483d965b4ac19b608`
reproduced failure with no worker diagnostic marker. Loading the worker
outside its namespace demonstrated module loading followed by the expected
sandbox refusal. On the same guest, the retained artifact lacked both
`home` and `tmp`. Bubblewrap refused to create `/work/home` after binding
that artifact read-only. In a paired probe under `pobrunner`, the original
layout failed with `Can't mkdir /work/home: Read-only file system`; the
same command succeeded with both mount directories created in advance.
`452f0c27bfada6c7b5cabf0a79de149b3e15ab9a` creates them before packing the
artifact. The bind, the private tmpfs mounts and failure semantics stay
the same. Managed replay `9be65493-67f3-4e61-a131-e947fdfe1106` targets
that exact revision. It finished `PASS / VERIFIED_STAGES` for campaign
`3acb1906-71e6-41b4-b346-e5a8f3a8a9a5`, endgame
`1cc938d7-c000-4401-808a-49e551490dcc`, R1
`1f7f1031-93ad-4cd7-b4df-6ea3f3d8b05d` and fixed Windows
`7a397bf9-0416-41e7-b1f5-cae36a40fb95`. R1 reached completion with the
same exact source revision that adds the missing directories. The
independent SSH diagnostic read of the retained current guest log also
found `POE2_BUILD_LAB_LINUX_FIXED_REIMPORT_PASS`. That read records
a guest observation, while the managed receipt above identifies the
attempt and job.

The new attempt initially waited at `WAITING_FOR_SUPERVISOR`. The
installed parallel supervisor admits jobs only when both the runner home
and `/tmp` meet a 3 GiB free-space floor and `MemAvailable` is at least
1.5 GiB. The owner observed 5,666,756 KiB of available memory and
2,490,998,784 free bytes in `/tmp`. Moving the retained PoB R1 diagnostic
tree to private storage on the main disk under the existing PoB lane lock
raised `/tmp` free space to 3,882,590,208 bytes. The same queued attempt
resumed and all four receipts above came from that attempt. The supervisor
policy and acceptance criteria were unchanged. This is VM CI evidence,
and the separate installed Build Lab LIVE check remains `NOT_RUN`.

### Plannable availability and the first card

The empty availability list returns exact recipes without engine processes.
The complete direct Arc component list selects only B0 when the two later
gems are absent. The worker receives sorted fixed candidate indices and
returns only their files; each gets a fresh process. Both the published
measurements and the native exact record must match the reimported bytes
before any code leaves the service. In the Windows v0.24.0 test, B0 used
two processes and produced the same XML digest as the all-components call,
which used four. Both requests kept B0 at XML SHA-256
`8198b1ef2369a4bb6502be2f7c457f2b11bcacbfe8ab2d9413a300a89fe77378`.
The base-only reply listed `OrbOfStormsPlayer` and
`LightningConduitPlayer` as the respective missing prerequisites.
The independent review identified the earlier structured metric versus
exact record gap, now guarded by a mismatching-metric test.

The checkpoint is a level-52 Witch with one Spell Damage point (node 4739),
weapon set 1, no ascendancy and no quest bonuses. The exact three Magic
item-level-44 recipes each use the +24 Intelligence suffix. Lapis Amulet
adds +15 Intelligence, Sapphire Ring adds +20% Cold Resistance and Topaz
Ring adds +20% Lightning Resistance. Their availability is supplied by the
caller. In the pinned data, Arc level 5 requires character level 14 and
28 Intelligence. Orb level 5 has the same use threshold. Tier 3 opens
Orb of Storms, and a level-5 Uncut Skill Gem engraves or upgrades it to
the measured level. Each declared component ID confirms the precise gem
level, quality or item recipe from the preview. Lightning Conduit level
13 requires level 52 and 92
Intelligence. Rapid Casting I uses one Int support slot and a 5 Intelligence
support budget. This setup is a mechanical checkpoint. It has 654 Life,
no Energy Shield and uneven resistance; no campaign survivability claim
follows from one legal import.

Use Arc as the cold opener and fallback. Try Orb after confirming it is
available. Its 23 mana cast and the remnant pickup add work before the
infused Arc hit. Switch to Conduit only when Arc has applied Shock and
94 mana is available. The compared Arc casts use 14 mana. Sustain,
Shock uptime and cycle DPS remain unknown.

The official 0.5.5f notes list an announcement and supporter-pack update.
The subsequent 0.5.5h notes list separate fixes. This record retains
the requested 0.5.5f target and does not equate v0.24.0 engine evidence
with an in-game 0.5.5f test. The pinned engine data and native probes
support the stated gem thresholds, item recipes and scenario conditions.
The Act 4 -30% is a PoB preset. The 1.0 notes document changes to Arc,
Orb remnant collection and Lightning Conduit's cooldown, so those rules
require separate qualification. [0.5.5f](https://www.pathofexile.com/forum/view-thread/4012719)
· [0.5.5h](https://www.pathofexile.com/forum/view-thread/4016665)
· [1.0](https://pathofexile2.com/community/post/683)
· [Uncut Skill Gem](https://www.poe2wiki.net/wiki/Uncut_Skill_Gem)
· [Orb of Storms levels](https://poe2db.tw/us/Orb_of_Storms)

### Encyclopedia snapshot coverage

Corpus at `457b2320a7602de1f64fcc63c67c0bb930e542bd`, PoB v0.23.1
and tree `0_5`. `WIN ×2` means the original share code passed the exact
PoE2 read-only handler with two fresh Windows engine processes, matching
declarations, selected sets and native structures and leaving the XML
bytes unchanged. `Alias` shares the same XML digest. `Absent` is an
unavailable historical input. `Blocked` is a reproduced refusal. A partial
calculation exposes the unresolved item modifiers identified by its
snapshot checks.
Metrics are conditional on each saved snapshot's actual skill, weapon,
enemy and configuration. Endgame and early stages carry no normalized
upgrade ranking.

| Build | Latest | Hour 3 | Hour 6 | Hour 12 | Day 1 | Week 1 |
| --- | --- | --- | --- | --- | --- | --- |
| Gemling Twister | WIN ×2 | WIN ×2 | WIN ×2 | WIN ×2 | WIN ×2 | Alias latest |
| Martial Artist Flicker Strike | WIN ×2 partial, prefix effect unmodeled | Absent | Absent | Absent | Absent | Absent |
| Varashta Navira | WIN ×2 partial, Puppet Master and Bonded effects | Absent | Absent | Absent | Absent | Absent |
| Oracle Grim Pillars | WIN ×2 partial, suffix and rune effects | WIN ×2 | Alias hour 3 | Alias hour 3 | WIN ×2 | WIN ×2 |
| Infernalist | WIN ×2 partial, suffix, Ward and item effects | Absent | Absent | WIN ×2 | WIN ×2 | WIN ×2 |
| Deadeye Ice Shot | WIN ×2 | Absent | Absent | Absent | Absent | WIN ×2 |

Gemling day 1 has a different Heart of the Well from the final snapshot.
Its four source lines map to six native modifiers. The verification
checks the exact per-line structure, the PercentStat mana recovery tag
and presence of the jewel-sourced modifiers in the calculation.
Oracle week 1 preserved the exact XML digest
`20763fa42c5a883ccb2692523c9a1f7a4c0a6a2edb1b270fd12ec91e2ed1fe7d`.
Two fresh native Windows calculations agreed for the code and XML input
formats. The native evidence retains all six selected tree jewels, including
the Sapphire in the Zarokh's Gift socket granted by the equipped helmet.
It also confirms the equipped gloves' Cadigan's Epiphany rune, their active
Sapphire and the exact modifiers of both jewels in MAIN. The calculation
observed Grim Pillars average damage of 84,934.1775 under the saved config.
The admission applies to this original snapshot digest.
Oracle's final snapshot
`0d1ecb72d8baf99d192cf8ffe48e4db21cefe6f72eda997d71ab86ce65e92898`
retained its 12 tree jewels and glove Sapphire on both fresh imports.
The helmet and corrupted Voices granted three occupied sockets. The
Adorned applied its 48% modifier to eligible corrupted rare jewels
including both radius Sapphires. The readback verified 14 affected nodes
at one radius and 15 at the other, including all corresponding MAIN
modifiers. The result exposes eleven limitations for unmodeled
suffix-effect, Bonded and movement-speed lines, including the offhand's
Bonded command skill cooldown recovery. The saved Grim Pillars
scenario returned 1,551 life and 1,052,377.05 average damage.
Infernalist week 1 passed the same two Windows input forms at original XML
digest `9d5155db4451c65b5f8b03afd99169b643016386d8e43c1e8823f9e9e0a2e928`.
The glove Sapphire retained its Shapeshifted condition and life-on-kill
PercentStat modifier. MAIN also retained the two distinct critical damage
modifiers from Heart of the Well, including the spell-only flag. The saved
scenario returned 1,841 life and 131,515.9112096 Living Bomb average damage.
The original Martial Artist final snapshot
`b41e9b8ba8011254a3fa6044a371ff61838bad49287438efe5f5fdd87ec9436d`
preserves its four tree jewels and the glove Sapphire on both fresh Windows
imports. MAIN retains the Energy Shield and critical modifiers from the
Very Large Time-Lost Sapphire on 13 small and seven notable allocated
nodes, along with their passive effect modifiers and weapon-set-1
conditions. PoB 0.23.1 leaves the regular Sapphire's 48% Increased Effect
of Prefixes partially parsed and does not apply it. The two original
imports retained the line and returned it as `UNMODELED`. A separate
disposable diagnostic confirmed identical engine observations when only
that line was omitted. The original calculation of 173,829.10348807383
Flicker Strike average damage is partial.
Varashta's two original-snapshot imports preserved XML
`d8e31782e8efb3dbff6af9c6b97748ffc3555c9e170742f0e93339ab1e82d85b`.
They verified both corrupted Time-Lost Sapphires, the Corrupted Blood
immunity and the nine paid disconnected notable allocations from the
corrupted From Nothing around Mind Over Matter. MAIN retained the two
sets of radius-derived critical modifiers in Navira's minion calculation.
The saved scenario observed 12,324 minion life, 760,934.853952 minion
average damage and 411,761.28460606 minion TotalDPS. The pinned engine
only partially parsed maximum Puppet Master stacks and Command Skill
mana cost efficiency. It left the Bonded temporary minion limit and
faster minion revival unmodeled. The result lists all four limitations
and does not establish minion uptime or cycle DPS.
Infernalist day 1 imports Thrashing Vines from its saved weapon set 2.
Its two nested Sapphire minion modifiers are verified in the native
modifier database. No claim is made about their uptime or contribution
to the active player skill. Hour 12 imports Essence Drain; the saved
TotalDPS field evaluates to zero and is insufficient to rank the build.
Deadeye week 1 preserves Point Blank and its alternative Far Shot in the
pinned choice graph. The selected Point Blank state passes native readback.
Its Heart of the Well preserves the two-percent mana-on-kill tag. Against
the Darkness supplies two radius callbacks for 13 allocated non-attribute
small or notable nodes. The MAIN modifier database retains the weapon-set-1
condition on the affected weapon-set node. Both native imports used the
original XML digest `9116a7fbfff5264e680ef723c6782b4fbea554cce017a3ca0f152cd7f863d706`.
The final Deadeye snapshot
`4c06c3ad9e6a16e2a4446fe139ad0746b23c15e492d16caafd1072f7b4332f38`
preserves its eight occupied tree sockets. Two fresh imports confirmed
Zarokh's Gift from the equipped helmet and sockets 26178 and 62152 from
the corrupted Voices. MAIN retained all three socketed Sapphire modifier
sets, including the corrupted Sapphire's explicit critical-ailment tag.
Against the Darkness applied both damage modifiers to the five occupied
radius notables, and Heart of the Well retained its original four
modifiers. The saved Ice Shot calculation observed 1,507 life and
388,243.9994565496 average damage.
The final Infernalist snapshot
`64b4561f882282f739c8399ebe30cc5c4dc7a2cbc2be4759d982359e98caf4a0`
retained all ten tree jewels. Helmet and Voices grants supplied sockets
11184, 26178 and 62152. From Nothing around Conduit retained nine paid
disconnected notables. Controlled Metamorphosis retained five, including
both weapon modes. The calculations verified the two Megalomaniac
notables, the Spark-specific Prism bonus and all four Time-Lost modifiers
on 16 common notables. The selected Comet observed 4,046,764.2432974996
average damage. Twelve limitations cover suffix effects, Runic Ward,
Headhunter, Remnant pickup and Bonded runes.

The candidate HTTP import route and a separate cold import agreed for
all 17 original files in 34 Windows engine processes. Thirteen passed
the scoped calculation without an identified unresolved item modifier.
Four final snapshots explicitly return partial calculations. The test
retained source bytes and independently verified the selected native
structure. Installed plugin acceptance remains a separate gate.

Managed VM CI replay `64c568ba-5f66-4c47-bb12-08496046f7c0` on
`c2499e7d52a12ae61d9badc7707ac89a859237b4` completed all four tasks with
`PASS / VERIFIED_STAGES`. Campaign, endgame, R1 and fixed Windows job IDs
were `2ae87bc7-b2fd-4cf3-abf5-add9507b7c3b`,
`67d599d8-1651-4e32-b840-93390e1cffd5`,
`fd84536f-0df7-4e2b-9064-62fd90afab95` and
`5b7fce40-1eb5-4e6e-8a41-3d3ca169fba0`. The fixed CI cases and the
original-corpus Windows repeats above are separate evidence.

The exact Deadeye host/readback candidates are research
`c3cd36762b50477ec763f8003bc5db2cc4c0820d` and host
`57f839c629a2f076eb14378b07c6fbdcdd96f6da`. The host requires the full
13-row radius proof for this digest. The original completed two native
Windows imports through the candidate `pob_import_build` HTTP handler.
A temporary copy with a different lightning resistance roll returned
`R2_ITEM_MOD_PARSE`. No installed readback is attributed to either candidate.

## 11 December — connected import and update readiness

Work started from research
`19669ca0d3c6ed1f17c162f0f4e48934e96c51ae`. Integration draft #43
remained at `1a2a399b6990ca0ce6c5e3ea3929e646622f1739`; all eight
common governance blobs matched the research tree. The encyclopedia was
read at `68c564e2f87bc8c8141577ef7d9bb02e05b1e9bc` without editing it.
The owner reported maintenance on the PoE2 website. These checks use
existing public fixtures and do not depend on personal character export.

### Observed connected import

The existing private `pob_import_build` route accepted explicit
`game: "poe2"` with the original Oracle25 and Mercenary41 share codes.
Each input was called twice. Full JSON responses matched exactly within
each pair, including the source XML SHA-256, selected structure, scenario,
stats and missing-data statuses. Both report PoB2 **0.23.1**, target
`0_1`, tree `0_5`, `VERIFIED_NATIVE_ACTIVE_SUBSET`,
`structuralVerification: PARTIAL` and `game1_0: UNVERIFIED`.

| Original input | Observed selected state | Life / ES | Reported TotalDPS | Calls |
| --- | --- | --- | ---: | ---: |
| Oracle25 | Druid1, level 25, Bonestorm group 2, weapon set 1 | 472 / 154 | 284.89726637756576 | 2 identical |
| Mercenary41 | no ascendancy, level 41, Twister group 8, weapon set 2 | 785 / 15 | 774.3255986988412 | 2 identical |

These are the saved enemy-82/Pinnacle scenarios with effective, buffs and
combat enabled. They are not normalized campaign damage comparisons.
`skillPart` and the three net-recovery fields remain `MISSING`.
Mercenary's saved source cache records Intelligence 43 against a
requirement of 51; the response does not report every gem requirement.
Successful import is not a whole-build legality or sustain verdict.

A controlled in-memory copy of Oracle25 changes only the Item 7 boots
line `+11% to Lightning Resistance` to `+12% to Lightning Resistance`.
This stays within the 11–15 range of `LightningResist2` in the pinned
[v0.23.1 item data](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/7d6f530cbdab20389ff8bc6ba97a37ac27f74e41/src/Data/ModItem.lua);
the source boots are item level 15. Two calls of that copy also matched.
Observed LightningResist changed **−49 → −48**, LightningMaximumHitTaken
**420 → 423**, and TotalEHP **481.0275015067961 → 481.98192115264214**.
All other exposed stats, context and structure stayed equal. Original
fixture bytes were rehashed and unchanged. No candidate export is stored
or general affix/mutation support claimed.

The full unique responses, repeat hashes, input hashes, exact change and
pre-change CI attempt are recorded once in
[connected-import-2026-12-11.json](https://github.com/telldrasilo/PoB-Lab/blob/787a973ad266c2bcd0c820f35cf1cd09ccf600b3/research/poe2/evidence/connected-import-2026-12-11.json).
Two calls through one route are an operational repeat, not independent
proof of a fresh process or general export/reimport. Available
`pob_status` reports `gateway_ready` and `330-bounded-import-1`, but
does not expose the installed project SHA. Therefore runtime attribution
and the full LIVE gate remain open. This is separate from Build Lab
design/export on v0.24.0 and from the source-format guard below.

### Actual upstream state and repeatable preparation

The checked [stable release is v0.24.0](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/releases/tag/v0.24.0),
source `473b801a0c64ab8d735f92077334e49134c4c8c5`, published
8 December. The audited development source is
[`7de4b423be69f8b1d794ca69c1b533ff244a3684`](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/tree/7de4b423be69f8b1d794ca69c1b533ff244a3684).
It declares and contains tree `1_0`; its manifest still says 0.24.0
and its target remains `0_1`. Neither string identifies complete
game-data compatibility. Exact gem registrations for the requested
**Charged Slash** and **Ready Stance** are absent from this source's gem registry.
An inherited `v1.0.0` tag points to 2016 history, not a new PoB2
release for the game's 1.0 update.

At 08:01:54 UTC the dev branch had advanced to
`45fa34211c8f920adbe704b239be1159bfb96861`. Its two additional commits
change only `CONTRIBUTING.md` and `docs/updatingUniques.md`. The audit
continues to identify the frozen `7de4b423…` source explicitly.

[update-source-audit.mjs](../research/poe2/update-source-audit.mjs)
reads selected Git objects from a separately prepared local source clone.
It requires an exact 40-hex commit, disables Git lazy fetching, and
neither executes Lua nor installs dependencies. It records file identities,
the tree declaration and actual tree file, target/manifest values, and
gem-to-granted-effect-to-skill-definition links for a fixed brief.
Unknown or missing data stays explicit. Its result is always
`NOT_QUALIFIED`: source availability is a prerequisite, not a native,
gameplay, release or pin-admission result.

Example, with an already populated source clone:

```sh
node research/poe2/update-source-audit.mjs \
  --repo /path/to/upstream \
  --revision 7de4b423be69f8b1d794ca69c1b533ff244a3684 \
  --tree 1_0 --brief witch-campaign-boss-shock

node research/poe2/update-source-audit.mjs \
  --repo /path/to/upstream \
  --revision 7de4b423be69f8b1d794ca69c1b533ff244a3684 \
  --tree 1_0 --brief duelist-charged-slash-ready-stance
```

The static stable/dev results and their exact file hashes are in
[update-readiness-2026-12-11.json](https://github.com/telldrasilo/PoB-Lab/blob/787a973ad266c2bcd0c820f35cf1cd09ccf600b3/research/poe2/evidence/update-readiness-2026-12-11.json).
No new upstream revision was executed or admitted by this package.

### New export-format boundary

The audited upstream
[ItemsTab](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/7de4b423be69f8b1d794ca69c1b533ff244a3684/src/Classes/ItemsTab.lua)
prefers integer `weaponSet` and saves it on Items/ItemSet.
[SkillsTab](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/7de4b423be69f8b1d794ca69c1b533ff244a3684/src/Classes/SkillsTab.lua)
saves `set3`, and
[PassiveSpec](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/7de4b423be69f8b1d794ca69c1b533ff244a3684/src/Classes/PassiveSpec.lua)
supports the third tree set. The enrolled v0.23.1 observer verifies only
the older boolean weapon selection and two sets.

An integer-only export was already refused before this change. The
demonstrated gap was narrower: a legacy-tree XML retaining its old
boolean could also declare integer `weaponSet="3"`, a third tree set,
a skill's third-set flag or an empty third-set equipment slot and still
be parsed as the legacy selected set. The new declaration guard refuses
those unsupported fields before dispatching the native engine, including
inactive sets and empty third-set declarations. Existing legacy
`nil/false/true` and first/second-set behavior remain supported.

The [before/after parser evidence](https://github.com/telldrasilo/PoB-Lab/blob/787a973ad266c2bcd0c820f35cf1cd09ccf600b3/research/poe2/evidence/update-format-guard-2026-12-11.json)
uses the exact original Oracle25 fixture and records the previous source
SHA and candidate module hash. Focused tests cover XML and code,
active/inactive declarations, zero inspector calls on refusal and a
successful legacy call after the refusals. This source change is not
represented as installed-runtime acceptance.

### Remaining qualification

Local validation of this source package used Node 24.24.0:
`node --test --test-reporter=spec tests/*.test.mjs research/poe2/*.test.mjs`
passed **523/523**, with zero failures or skips (7.588 seconds).
`node scripts/check-source.mjs` and `git diff --check` passed. This is
local source validation. Exact-revision managed VM receipts are separate;
the pre-change four-task PASS is retained with its original source SHA.

A matching 1.0 candidate must first have the required game data and
reviewed format semantics. Then use the existing isolated qualification
path for version readback, both-game regression, native public scenarios,
actual third-set semantics and applicable independent reimport/GUI
criteria. The current PoB2 0.23.1 enrollment and the separately authorized
0.24.0 research profile stay unchanged. Whole-cycle recovery, game-client
parity and the owner's actual build remain separate work; website
maintenance does not prevent the public-source preparation above.
