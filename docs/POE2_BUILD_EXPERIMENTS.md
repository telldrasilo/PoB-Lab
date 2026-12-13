# PoE 2 imported-build experiments

<a name="primary-candidate"></a>

## Primary operation contract

Use [the primary engine](POE2_IMPORT_INTEGRATION.md) for all supported classes. Omit profileId for ordinary use; the [source definition](../research/poe2/primary-profile.mjs) and installed catalog identify the accepted profile. Historical profiles require explicit replay. Use either input and format or build_name and source_file_sha256 from the previous inspect. The file remains read-only. Omit stageLevel for the full build. Explicit stageLevel exports only the linked Level N slice. The caller must identify the raw skill group, skill and weapon set. Only sets 1 and 2 are supported. Use exportScenario to obtain a verified code and pob_publish_draft to create a separate draft. An identical publication is idempotent. Verify the saved file by reading it back. A draft label alone does not prove measurement.

The exact bounded [experiment schema](../research/poe2/build-experiment-contract.mjs) and [primary handler](../research/poe2/primary-lab.mjs) define supported edits, scenarios, limits and current readback. The primary contract reuses the five operation families (toggleSupport, setGemLevel, removePassive, replaceAscendancy, setItemResistance) and five scenario fields (leeching, minionsInPresence, enemyPenetration, resistancePenalty, maximumResistancePenalty). They remain bounded operations, not arbitrary build transformations or proof of timed sustain/uptime. Historical restrictions below apply to the archived input/profile, not all primary builds. Use [#44](https://github.com/telldrasilo/PoB-Lab/issues/44) for remaining acceptance scope.

## Historical Package 1 evidence

Package 1 candidate for [issue #44](https://github.com/telldrasilo/PoB-Lab/issues/44).
Engineering base is 7e4a76383787b5cb40339e1a160f061f9375d885. The isolated
experiment profile is poe2-pob2-0240-tree-05, PoB 2 v0.24.0
(473b801a0c64ab8d735f92077334e49134c4c8c5), target format 0_1, tree 0_5.
The game patch is unverified. The existing read-only v0.23.1 profile and
fixed Build Lab design retain their own contracts and evidence.

## Follow-up development packages

The next two implementation briefs are stored beside this Package 1 record.
They are prepared tasks, not implemented or accepted capabilities. Start from
the current [development state](../DEVELOPMENT_STATE.md) and resolve live refs;
the repository copies are sufficient without a separate chat attachment.

| Package | Task and acceptance |
|---|---|
| 1 — static experiments | This document: controlled edits, comparable scenarios, technique lookup and verified candidate export |
| [2 — action sequences](POE2_BUILD_PACKAGE_2.md) | Check a bounded sequence over time: conditions, costs, recovery, external events and the first blocked or unknown step |
| [3 — combinations and progression](POE2_BUILD_PACKAGE_3.md) | Build supported alternatives and checkpoints, determine transition prerequisites and costs, and retain a working fallback |

Package 2 consumes Package 1 observations. Package 3 can prepare static
checkpoints after Package 1; only its dynamic prerequisites depend on the
corresponding verified part of Package 2. Current product priorities and
release/activation requirements remain in the existing project documents.

## Candidate MCP contract

The authenticated gateway can receive a trusted experiment binding in tests
or candidate composition. Deployment requires compatibility review and
owner approval. Historical availability statements below apply only to the recorded revision.

- **pob_experiment_poe2_build**, version 1, requires explicit game, pinned
  profile, caller-provided XML or native share code, action, operations and
  scenarios. Requests accept up to 60,000 input bytes and 768 KiB decoded XML.
  The action identifies the raw source socket group, effect ID and weapon set.
  Part and stat set are optional validated selections. The native group index
  is read back from the effect, source/slot, weapon eligibility and gem bundle.
  Ambiguous groups and alternate active effects within a single group are
  outside this candidate's supported scope.
- One candidate uses up to four typed edits and up to four static scenarios.
  The supported edits toggle a specific support, change a normal active gem
  level, remove one terminal common passive, substitute one legal terminal
  node of the same ascendancy or replace one plain explicit elemental/chaos
  resistance value on unshared ordinary rare gear. Existing attribute
  choices and jewel assignments are preserved. Passive changes may not
  cascade or increase an existing budget deficit. Multiple independent
  sets, auto-level and newer weapon declarations are refused.
- Each scenario is applied to source and candidate. It can inherit values
  or supply Leeching, Presence, elemental penetration, ordinary resistance
  loss or maximum resistance loss. The last two use native synthetic
  modifiers and have their own readback. Leeching and Presence report
  configured and effective values separately. Explicit false Leeching
  removes the forced override. Native behavior can still enable Leeching.
  A forced Presence value does not establish a usable minion.
- The result includes source identity, skill/gem and support diagnostics,
  combat context, costs, resource pools, regeneration, leech, attributes,
  passive allocation and budgets, five maximum hits and EHP separately.
  Reported deltas require the same observed comparison context. Missing
  or invalid metrics carry null. Action sequencing, uptime, sustain, Glory
  sequencing and minion death/Infernal Flame dynamics remain outside the
  static model. A verified export may retain a disclosed requirement or
  budget deficit from its source.
- Optional exportScenario selects one verified result. Capture preserves
  the source document on a disposable copy and checks the native mutation
  readback. Verification starts an independent engine process and imports
  exactly the proposed artifact, without reapplying edits or selections.
  Its selection, metrics, configuration and private fingerprint must match.
  The fingerprint includes gems, weapons, passive modes, jewels, inventory
  modifiers, modifier ranges, runes and slot activation. The response returns
  a private native share code and SHA-256 on success. It creates no durable
  build and returns no raw XML or private fingerprint.
- **pob_find_mechanics** keeps existing queries and relation semantics.
  The candidate adds the explicit kind "techniques" for the pinned profile.
  This search operates on [16 packaged cards](../research/poe2/technique-corpus.md),
  identifies each verification boundary and links to its evidence. It does
  not run the engine or browse the encyclopedia at request time.

## Qualification

The public matrices use corpus bc41b402e73e96628c1d13c7618cb6733fe16f0e
and the original machine-readable records. A standalone Windows run uses
the exact upstream Git objects and pinned executable/module hashes. The
existing Linux R1 Build Lab phase adds a fixed public Oracle25 experiment
and its independent reimport alongside the existing three fixed designs.
No VM registration or recipe identifier changes.

Angormus's historical ElementTree preprocessing normalizes literal
attribute whitespace during parsing and emits numeric whitespace entities
on output. PoB's pinned XML reader can lose the meaning of multiline
configuration values in that representation. The independent control
replays the historical serialization and preserves literal attribute
whitespace for a second trial. Keep the original reference numbers and
report differences when the preserved source produces a different result.

## Evidence on 2026-12-11

Product candidate [83d027017e8df59f4c992f0adcd1f2e7a754ff45](https://github.com/telldrasilo/PoB-Lab/commit/83d027017e8df59f4c992f0adcd1f2e7a754ff45),
tree 63664d63340c7606793097e7998011ce7f4a322c. Windows qualification used [3e212917b183701929a9d4796cf6e848261cde14](https://github.com/telldrasilo/PoB-Lab/commit/3e212917b183701929a9d4796cf6e848261cde14),
which changes only two qualification files. The VM CI research ref remained
frozen on 83d027017e8df59f4c992f0adcd1f2e7a754ff45.

### Windows native and independent reimport

The public qualifier ran with Node 24.19.0, exact PoB engine tree
3e901c580c218554a0db711c33641bf0b2551610, and the Windows LuaJIT/UTF8 binaries checked by SHA-256.
It finished with `POE2_PUBLIC_EXPERIMENT_WINDOWS_HEADLESS_PASS`.

- **Angormus** — 10 records, 8 unique. Preserved weapon allocations and
  the intended terminal ascendancy swap. The historical and corrected
  controls were independently rerun for all 10 records. For original
  Kitavan, ColdMaximumHitTaken is 6510 with the original
  multiline configuration and 6483 after historical
  normalization. The old values were reproduced and retained. Penetration
  at 20 and resistance loss at 20 treated as different axes.
- **Sheriff** — 6 records, 4 unique. The four Life/Mana costs are 30/477,
  508/0, 508/0 and 508/0 in the documented order. Mana is 741 without
  Blood Magic and 0 with it. Atalui gives 40% extra Physical from its
  support, and Blood Rush remains allocated. The source has 25 points
  in each weapon set against PoB's reported 24-point limit. The edit
  does not increase the deficit. The raw group 12 corresponds to native
  group 11 and the selected gem retains 20/20/+1, effective level 31.
- **Atlas** — 4 Rend and 4 Oil records, 2 unique each. Rend leech reaches
  157.96567066475/s for 2.4138596403775s. Oil speed changes from 10.1352
  to 11.1684 with explicit Leeching, and its mana cost remains 45.
  Group mappings 3→2 and 7→6, weapon set 2 and the 22 Dexterity deficit
  were verified.
- **Benk** — 6 records, 4 unique. AverageHit and AverageDamage were
  checked separately. Pact with Presence assumed at one raises each
  from 91075.23125 to 118397.800625 in this example. Wolf Life 1759 and
  WolfLimit 0 were observed, with the source's automatic Presence at 0.
- The 30 matrix records include 10 repeated requests with equal
  complete replies. Each candidate was reimported in a fresh process.
  Separate Oracle25 item/gem qualification used three scenarios and an
  independently verified artifact `53ca6220228128d92101d66897c0683131f26c80dca3495a871eebb0457f1840`.
- Wrong weapon set, stat set, allocation mode, corruption, configuration,
  rune slot and modifier range were all refused. In the four latter
  cases the numerical fields were identical and fidelity still rejected
  the artifact. An invalid ascendancy substitution and invalid item and
  passive requests were also refused.

### Regression and review

- Broad local Windows source and UNIT check during implementation ran
  540 tests with 500 PASS, 40 platform/privilege skips and 0 failures.
  The separate-session review reran the 17 exact candidate result,
  gateway and search tests. All passed. The reviewer verified the
  subsequent two-file qualification-only correction separately.
- Six acceptance queries ranked their intended technique first. All 16
  bundled card blobs matched the pinned source. All 38 unique case and
  evidence paths resolved in that same tree.
- The installed plugin still recalculated the known public Oracle25
  import (source SHA-256 `d168c9b2ea1ce80df3eb3e4ab6c9382727c3602531997680685ee2396e9a2d8f`)
  and returned direct Arc after reimport with the known SHA-256
  `8198b1ef2369a4bb6502be2f7c457f2b11bcacbfe8ab2d9413a300a89fe77378`.
  This is regression evidence for the installed capabilities. The plugin
  does not attest its installed project SHA, and Package 1 LIVE has not run.
- [GitHub Windows headless](https://github.com/telldrasilo/PoB-Lab/actions/runs/48757529689)
  stopped at `npm run check` before launching the engine. It reported
  273 PASS, 33 FAIL and 6 SKIP in 312 tests. The failed Windows path
  guards, managed-status/VM CI tests and workflow are unchanged from
  the base. Some stacks show rejection during parent path validation.
  The specific rejected path and predicate were not recorded.

- [GitHub Linux headless](https://github.com/telldrasilo/PoB-Lab/actions/runs/48757525122)
  reached native legacy engine calculations and reimports, then ended with
  exit 124 during the existing current-masteries suite. The overall hosted
  check failed. Automatic approval review rejected an additional local
  PoE 1 Windows smoke as outside the owner-authorized PoE 2 scope.

### VM CI on the frozen product revision

Managed attempt `78f7c858-b239-476b-87c0-5f6d7c2c5e49` returned **PASS**, source digest
`84d9af9ea87e33aed3e4081f86a19011ce17db3a2d2a2ec075a89f079aca2bb7`. The results below were read through the installed
PoB-Lab connector.

- campaign — PASS / VERIFIED_STAGES, `8bdf51e7-c7cf-4eb8-9b76-641a4f084fcf`.
- endgame — PASS / VERIFIED_STAGES, `414f67d1-b452-4c3b-91b8-2f1c93decbcd`.
- r1 — PASS / VERIFIED_STAGES, `64fb4510-d451-4909-a703-d4301c9e4094`.
- windows-native — PASS / VERIFIED_STAGES, `23fe914a-9d73-46c7-ab90-34de1ed5ba5e`.

The Linux R1 runner requires the native v0.24.0 Oracle25 item experiment,
a +1 LightningResist delta and fresh-process reimport before its terminal
success receipt. It also reruns the fixed Build Lab constructor. The
managed receipt attests the existing recipe and successful completion.
It does not expose the experiment's individual console marker or change
the older R1 envelope's scope.

### Historical research decision for Package 1

**GO for the reviewed internal Package 1 scope.** Static experiments,
qualified exports and offline technique search have native and independent
review evidence. **NO-GO for release or activation.** Both hosted checks
remain red. Matching game-patch and GUI qualification and LIVE of the new
MCP contract are outstanding. The installed catalog has not been changed.
This decision predates the 0.24.0 host activation. The [subsequent activation record](https://github.com/telldrasilo/PoB-Lab/blob/ed7a741/docs/POE2_BUILD_EXPERIMENTS.md) and the [current connector qualification](https://github.com/telldrasilo/PoB-Lab/pull/43#issuecomment-7627978552) record the deployed scope. Action sequencing and progression remain Packages 2 and 3.
