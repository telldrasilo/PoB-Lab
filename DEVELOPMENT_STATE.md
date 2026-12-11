# PoB Lab • current handoff

11 December 2026. Recheck live refs and installed state on entry. [Strategy](docs/PRODUCT_ROADMAP.md) owns priority. The [previous snapshot](https://github.com/telldrasilo/PoB-Lab/blob/19669ca0d3c6ed1f17c162f0f4e48934e96c51ae/DEVELOPMENT_STATE.md) preserves the earlier source, runtime and recovery records. Detailed milestones remain in [#44](https://github.com/telldrasilo/PoB-Lab/issues/44).

## Current dependency

- Work in `research/poe2-engine` for the first practical PoE2 import. Resolve [integration draft #43](https://github.com/telldrasilo/PoB-Lab/pull/43) separately. Accepted main is `70dfa4a9d79333175e63bed28bf2635c0eca0751`.
- The current connected MCP successfully imported public Oracle25 and Mercenary41 twice each, reporting PoB2 0.23.1 / tree `0_5`, with identical repeated responses. A controlled ordinary boot-resistance change also produced a repeatable native delta. [The dated record](docs/POE2_BUILD_LAB_P0.md#11-december--connected-import-and-update-readiness) distinguishes this operational observation from full LIVE qualification. Current `pob_status` reports `gateway_ready` and adapter `330-bounded-import-1` but no installed project SHA. Runtime `23b34287403a1e7ad09511b68e59805d2058f533` belongs to the [earlier managed transition record](https://github.com/telldrasilo/PoB-Lab/blob/aaf51fb1e728190d6a0bd01389dc2a5315e780c7/docs/VM_CI_INTEGRATION.md), not a fresh revision attestation.
- The owner's VM CI watches the local `research/poe2-engine` ref. Its [verified workflow](https://github.com/telldrasilo/PoB-Lab/blob/d0ec10d6f7e687fd30a382e21c1382f73097db46/ci/project.json) passed Campaign, Endgame and full R1 including UNIT on Ubuntu, plus `windows-poe2-fixed` on the disconnected `LF-Performance-Lab` through a separate PoB account. Windows full public baseline comparisons passed in attempt `ee15a866-986a-42fd-87ee-998474879ab8`; the [receipt and scope](https://github.com/telldrasilo/PoB-Lab/blob/8fe755ff5dc5007ff2c27c25b75f76d69a8af63f/docs/POE2_WINDOWS_QUALIFICATION.md#managed-workflow) retain the evidence. Earlier Linux checks at `f285c56bd952ad21e1a0aa234739ab0c53ca3e46` passed before and after a host reboot. Keep the published research tip fixed during a run. See [current CI operation](docs/CI_INFRASTRUCTURE.md).
- The installed bridge synchronized research `2b0759c2d912251cd1a4f007cf007922b75f8980` and reported all four verified jobs in `c4228f4d-a562-4378-84a2-2b58d8d113d1`. See its [unattended acceptance](https://github.com/telldrasilo/PoB-Lab/blob/aaf51fb1e728190d6a0bd01389dc2a5315e780c7/docs/VM_CI_INTEGRATION.md#unattended-acceptance-on-both-vms). The VM CI product boundary is fixed test inputs.
- The approved storage-incident recovery is complete: job `137b28cc-3511-4373-9fe0-b0e9f4f38c23` is FAIL / OWNER_RECOVERY_CONFIRMED, with its original evidence and timestamps preserved. MCP independently confirmed the result. The existing four-recipe queue accepted subsequent jobs and released its slot automatically after each completion. Final readback was zero queued, no active job and recovery_or_busy false; the PoE1 gateway remained ready.
- Exact source `72204211d6ec95841ae0fd092f2922a908bb886e` passed native campaign, endgame and full revised R1 on the owner VM. The public results matched their complete fixed baselines. The [two-tree schedule](docs/POE2_IMPORT_INTEGRATION.md#public-native-qualification-preparation) is qualified for these runs; Git objects, toolchains, logs and pre-existing directories are outside that bound. Peak storage, remaining quota and old-directory inventory were not measured. Detailed job IDs, durations, source validation and the earlier `6e59cc4` Windows Check are recorded once in [#44](https://github.com/telldrasilo/PoB-Lab/issues/44).
- Fresh pre-change CI readback for `19669ca0d3c6ed1f17c162f0f4e48934e96c51ae` showed all four enrolled tasks PASS / VERIFIED_STAGES in attempt `7edc298e-0a57-407f-a003-efe4037010ef`; queue idle, no recovery. The full compact attempt is retained with the [connected-import evidence](research/poe2/evidence/connected-import-2026-12-11.json). It qualifies that source, not the unknown installed runtime revision. Earlier UNVERIFIED attempts retain their history.

## Imported-build experiments

Package 1 passed release qualification and the exact paired Windows and
Ubuntu revisions are installed. The [canonical record](docs/POE2_BUILD_EXPERIMENTS.md#package-1-release-qualification)
contains GitHub and VM CI receipts, independent review, activation and MCP
checks. **Package 1 connector LIVE GO on 11 December 2026** for the
Oracle25 acceptance case. `pob_experiment_poe2_build` on PoB 2 v0.24.0
raised LightningResist from -49% to -48% and returned
`REIMPORT_VERIFIED_EXPERIMENT_SCOPE` after a fresh-process reimport.
A separate `pob_import_build` on PoB 2 v0.23.1 returned the same artifact
SHA-256 `ec217b75ab0ba159d2b13861c77db279345098b5767a5edc7e5452ca8a850138`.
All 15 compared context fields, the Bonestorm gem group and all 36 shared
observed numeric metrics matched within rounding. Game 1.0 and GUI parity
remain unverified. Continue this workstream with Package 2.

The follow-up implementation briefs are now in the repository:
[Package 2 — action sequences](docs/POE2_BUILD_PACKAGE_2.md) and
[Package 3 — combinations and progression](docs/POE2_BUILD_PACKAGE_3.md).
Package 2 passed the bounded Atlas mana model and the full local Windows
unit regression (519 PASS / 0 FAIL / 40 SKIP). Fresh PoB 2 v0.24.0
readback distinguishes Base and Empowered. Empowered has a 45 Mana
upfront cost and a 43 Mana/s measured rate. The opt-in continuous model
applies them in that order and stops before the first charge maintenance
boundary. Actual game debit ticks and charge interaction, separate native
Windows qualification and independent review remain open. Package
3 remains a prepared brief. The [package map](docs/POE2_BUILD_EXPERIMENTS.md#follow-up-development-packages)
records the dependencies.

## Next actions

1. Prepare matching 1.0 qualification using the [source audit and format boundary](docs/POE2_BUILD_LAB_P0.md#11-december--connected-import-and-update-readiness). Stable PoB2 remains v0.24.0 at the recorded check. The audited dev revision has tree `1_0` and a new weapon-set format, but exact Charged Slash / Ready Stance entries are absent from its gem registry. Static source presence does not admit an engine or change existing pins. Personal website export waits for the owner-reported maintenance to finish; public fixtures support ongoing work.
2. Reconcile exact installed-runtime identity and the separate Build Lab binding/managed-transition acceptance. The [earlier Linux sandbox failure was corrected and passed the four-task replay](docs/POE2_BUILD_LAB_P0.md#corrections-after-the-independent-december-10-audit); it is not the current blocker. Preserve the [production isolation requirements](docs/POE2_IMPORT_INTEGRATION.md), applicable PoE1 regression, rollback and private result check. A v0.23.1 read-only import does not establish v0.24.0 Build Lab design/export LIVE. LF-Performance-Lab remains the standing fixed Windows CI executor.
3. The broader [diagnostic transition](docs/CI_DIAGNOSTICS.md#apply-the-scoped-transition) remains separately approved and deferred. That repair kept the project runtime. The separate VM CI worker now coordinates access with a shared guest supervisor. The optional diagnostics transition is still pending. Any future application keeps its original checks and receipts and begins from the recovered current state.

Pins/profile remain **PoB2 0.23.1 / tree 0_5**: PoB `7d6f530cbdab20389ff8bc6ba97a37ac27f74e41`, LuaJIT `2460b3ff93a1c955de3d62cfc825de7d68dc272e`, UTF8 `1bb70d45208d4033dcc75efee968be70534dd3ab`. Fixed Linux/Windows numerical acceptance at **ae89891f432a48390bf790669214f71ddae11d0d** remains valid in its original scope: [Linux](https://github.com/telldrasilo/PoB-Lab/issues/44#issuecomment-7548175238), [owner offline Windows/MSVC](https://github.com/telldrasilo/PoB-Lab/issues/44#issuecomment-7551611013). Actual game 1.0, matching GUI and general independent REIMPORT remain open.

Original unresolved criteria remain: #31/#32 P0 correctness/security, #34 storage, #35 release, #13/#23 upstream/measurement, #3/#4 GUI/LIVE, #39/#40 transforms, #37/#41 conditions, #36 optimizer, #38/#42 data/craft/stash and #44 R1–R6. No issue is closed by this preparation.
