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

### Acceptance by exact revision

**G1 development candidate.** Research
`b15c5f4a308d25ef04d4189ac593d054d3ee3464` completed managed VM CI run
`913b7196-8eb5-466e-b25a-ead55d8a897b` with four
`PASS / VERIFIED_STAGES` receipts. The candidate loopback HTTP checks on
Windows exercised mechanic search, full progression and direct Arc alone.
Ubuntu staging independently generated and reimported all three fixed
candidates using PoB v0.24.0. The prepared runtime digest is
`a92bbbe7ef1b2ad51c7d34e6d9873f55350f16e742c168b554440b3faa7fff27`.
The initial Windows host candidate was
`28f81e73b77dc4e10b3b9f4fc0d207365e52857e`. Initial guest enrollment tooling was
`bec7bafedd6c8e21c6ce3fdb384a1b5abd1d6483`.

**G2 development candidate.** The corpus-wide Windows results above use
research `19669ca0d3c6ed1f17c162f0f4e48934e96c51ae` and the initial host candidate
`781191d003ed8d260ea431e6472676da16063792`. The exact host candidate's
Windows `npm run check` completed with 237 passed, five skipped and no
failures. The PoB v0.23.1 Linux R1
recipe includes the original Gemling latest and day 1 and Oracle,
Infernalist and Varashta latest snapshots. It checks source identity,
two separate engine runs, expected scope and scratch and state cleanup.
Managed run `b1a30528-fe90-46d4-b7fb-f11e85fa01d3` passed campaign,
endgame and fixed Windows. R1 ran 510/510 UNIT cases successfully. The
fixed guest diagnostic then identified a reset connection during the
dependency fetch, before engine startup. The controller recorded
`PROCESS_FAILED` and confirmed termination for R1 job
`00dbd7bd-8969-42a9-9528-e70c00f40a81`. The PoB receipt projection kept the
result `VM_CI_RECEIPT_UNVERIFIED`. The installed controller reported its
queue idle, then admitted one explicit rerun of the same project and
source as `8dc9999f-65e9-411b-b25b-95c3ce71f8db`. The rerun passed fixed
Windows; the campaign job `7139135f-af37-4416-9260-8acbd77354ff`
and endgame job `827f8e6e-7c80-42e9-9e1f-a0bd6075b294` returned
`PROCESS_FAILED / engine / 128 / UNKNOWN`. R1 job
`b529f34d-24b3-4dd5-9e62-2a76c74d1473` returned the same status after
510/510 UNIT cases. The fixed guest diagnostic read a stable log
(SHA-256 `80a9e7abc625c3a965dca4bcaa603cf542a707b641d864c3296de9a06fd90ac4`)
showing `curl 92` and an HTTP/2 `CANCEL` during the dependency fetch.
The archive calculation had not started. The controller confirmed
termination for all three Linux failures; the PoB receipt projection
reports `UNVERIFIED` for that rerun.

Subsequent exact rerun `7edc298e-0a57-407f-a003-efe4037010ef` passed all
four stages. The campaign, endgame, R1 and fixed Windows job IDs were
`8ee8b213-53b6-4370-aa0f-42b33c1a99e4`,
`c4ed7f94-6cdd-4d9a-8d36-c532e591e8de`,
`0c603eb3-8618-4e0b-976a-82116c57d281` and
`6afdc689-520b-4580-bad3-10d6ad4fda77`. The fixed Ubuntu diagnostic
matched the exact R1 recipe and revision, recorded 510/510 UNIT and
read both `POE2_ARCHIVE_LINUX_REIMPORT_PASS` for the five originals and
`POE2_BUILD_LAB_LINUX_FIXED_REIMPORT_PASS` for the three current candidates.
The bounded read reported the full log SHA-256
`84752a49457c8b3482064cea6646001954392c496dd55fd8ca6b9060e13d9552`.

**Installed acceptance.** The original Windows host read back as
`68fa247f92c362bc1220e8de6ec51b3e4e41ff83` with plugin status
`gateway_ready`. The initial Build Lab preparation receipt preceded
a fixed SSH authentication refusal. The shared guest preparation and
enrollment package for the separate profiles is
`f1a4b41ed9ecc8a8886c024a723bc404fcc9c9a5`. The previous guest installer
returned exit 65 in the independent project inventory, before writing
the Build Lab SSH key. GNU `cp --no-preserve=mode` reset executable
regular files to non-executable permissions. The correction retains
the qualified execute bits while still clearing group/other write and
special bits and verifying the same code and runtime digests. The actual
Ubuntu paired probe recorded source mode 755, original copy 644 and
corrected copy 755 with equal bytes. Both dedicated guest installs
returned installation receipts. The fixed SSH probes independently
matched both manifests. The G2 runtime digest is
`fe6e27a24b66579f40286abc7790c85b054805ace8d44ff6934b31a6cecbaee3`.

The first Windows G1 transition reached the binding write and then
rolled back to the original host with `ROLLED_BACK_RUNNING`. The actual
Windows PowerShell 5.1 catalog invocation reproduced
`NativeCommandError` from the successful ACL helper's progress
stream under the launcher's `Stop` preference. The corrected
catalog check consumes the helper's bounded stdout receipt and
requires exit 0 without changing the caller's error preference.
The actual Windows test accepts the protected binding and rejects an
extra Everyone rule, a missing binding and an out-of-order tool list.
The corrected host revisions are G1
`0d6df92261c0876f3b7a3b642a870d8437c33c65` and G2
`f7003efc5bd1453b01197ab20ca465633ccbdfa8`. The Windows promotion
package `352f4f34b62be2f3ef1d11e3c7e652dd676bac48` pins these exact
hosts. Archive promotion requires the installed G1 host and its
protected binding first. With temporary Git checkouts, native fixtures
passed `Preflight` and `Check` in mixed case for each profile, refused
wrong revisions, an existing target binding and an absent guest receipt,
and observed no launcher call or installation writes. The fixtures
substituted the SSH transport checks.
Both corrected Windows transitions completed with `TRANSPORT_STARTED`.
G1 attempt `90b82010bea84d0f9abb5108394ffe67` ran on its exact host.
The authenticated installed gateway independently issued direct Arc
from the base-only request, retained its XML digest in the full
request and listed the two missing later gems for the blocked variants.
G2 attempt `3785fd64834145ebb0d9b238b46171ac` installed
`f7003efc5bd1453b01197ab20ca465633ccbdfa8` before the tunnel correction.
The installed archive gateway independently reimported Gemling latest,
Gemling day 1 and Varashta latest with their original XML digests,
three tree jewels each, and respective limitation totals of zero, zero
and four. The public legacy import smoke passed before and after the
transition with identical source digest and declared engine pins.
The installed archive gateway also repeated the entire 17-original
corpus in 34 cold imports with matching exact XML digests and responses.
Its four partial results were Martial Artist (1 limitation), Varashta
(4), Oracle (11) and Infernalist (12).
The restored current gateway answered the existing ChatGPT plugin's
`pob_status` and returned the exact VM CI run with four PASS.

The actual local stdio bridge of the installed tunnel advertised ten
tools including both Build Lab operations and the optional PoE2
import selector. The previous 30-second bridge returned JSON-RPC
`-32000` for the full scenario at 30,010 ms. The PoB-only correction
sets a 90-second deadline for the exact Build Lab design method.
The candidate reuses the existing stdio/authentication layer and
retains default deadlines for mechanics lookup, archive and PoE 1.
Before activation, the actual candidate bridge completed mechanics
lookup in 11 ms, direct Arc in 14,817 ms and the full scenario in
30,229 ms. Gemling day 1 returned and reimported identically in
7,617 and 12,290 ms at the default deadline. The candidate host is
`8345a0b10c18eb57e0c59ce191e235c09ae23473` with 238 Windows tests
passed and five skipped. The exact Windows promotion package is
`fb6470e75245f49b416ee8522918d0fa46af3f43`.
Transition `c6437102da124e3a8f771b718b5e6997` completed with
`TRANSPORT_STARTED`. The clean installed Windows readback is
`8345a0b10c18eb57e0c59ce191e235c09ae23473` and the running tunnel
uses the installed PoB-specific bridge. Both guest bindings were
retained byte-for-byte. Through the installed stdio bridge, the G1
mechanics, direct and full operations passed in 10, 14,623 and
29,449 ms respectively. Through the same installed bridge, G2 returned
the original Gemling day-1 digest and its three jewels on both runs,
completed in 6,869 and 6,533 ms.

**ChatGPT plugin LIVE.** On 11 December 2026 the installed host was
`8345a0b10c18eb57e0c59ce191e235c09ae23473`, with plugin status
`gateway_ready`. The actual plugin accepted two calls to
`pob_import_build` with explicit `game=poe2` and the same original
Gemling day-1 code from corpus revision
`457b2320a7602de1f64fcc63c67c0bb930e542bd`. Both replies matched
each other in full, retained all three tree jewels and returned XML
SHA-256 `19ba67bbe8457e9593e0c594fc926899095f46acbb39d293794c815e3da0b69b`.
G2 is `GO` for this historical import scope through the plugin.

Before the catalog update took effect in a fresh chat, G1 was
`NO-GO` for ChatGPT plugin LIVE. The live tool registry
still omitted `pob_find_mechanics` and `pob_design_poe2_build`
after the owner refreshed the plugin and a subsequent request
reached the same installed host. A fresh read of the installed
tunnel stdio catalog still returned ten tools, including both.
The G1 lookup, direct-only and full calls through ChatGPT are
`NOT_RUN`. G1 installed gateway and stdio acceptance above stays
within its recorded scope. Compare the existing plugin's approved
tool list to the installed catalog. [Tool metadata refresh](https://developers.openai.com/plugins/deploy/connect-chatgpt#refresh-metadata)

**G1 ChatGPT plugin LIVE — GO on 11 December 2026.** A fresh chat
with the existing PoB-Lab plugin called the two installed tools directly.
The preceding Windows readback identified host
`8345a0b10c18eb57e0c59ce191e235c09ae23473`. In the new chat
`pob_status` returned `gateway_ready` and adapter
`330-bounded-import-1`. All three calls used `poe2-pob2-0240-tree-05`
(PoB2 `0.24.0` at `473b801a0c64ab8d735f92077334e49134c4c8c5`).

- **Lookup.** `pob_find_mechanics` returned 7 Shock entries with
  prerequisites and source provenance, including Arc and Orb of Storms
  as applicators and Lightning Conduit as a Shock user. Coverage was
  `PARTIAL_CATALOG`; the request used no input build.
- **Base-only direct Arc.** Arc, Rapid Casting I and the three declared
  Intelligence jewellery items yielded one code after fresh reimport.
  The blocked variants named the exact missing gems, Orb of Storms
  and Lightning Conduit. Capture SHA-256
  `0e98e5ebd5eaad0d44906772fe51f9de687f9c54af463889d1b5e8f0a1f7e0bd`.
- **Full Witch case.** Declaring both later gems yielded all three
  variants with `REIMPORT_VERIFIED_FIXED_SCOPE` and zero blockers.
  Capture SHA-256
  `a02a9ead9af6621c3fc2b4b7e9dbd0ca0aa83d47218306db91474b77384342e9`.
  The direct Arc code and XML digest were identical in both calls.

An independent decode of the returned codes matched their XML SHA-256
values and the earlier fixed native receipts.

- `direct-arc`: `8198b1ef2369a4bb6502be2f7c457f2b11bcacbfe8ab2d9413a300a89fe77378`.
- `orb-infusion`: `eac68b345f54ab36c56c25ef24a66b8e73f4b9482d73e5967e9f23064452f056`.
- `conduit-payoff`: `8c1f208e401db62e8a530d6105478017eadbde321fd63fea2ad6ade5b5e6e700`.

These results cover the fixed level-52 Witch scenario. Patch `0.5.5f`
compatibility remains unverified. Shock uptime, mana sustain and cycle
DPS remain unmeasured.
