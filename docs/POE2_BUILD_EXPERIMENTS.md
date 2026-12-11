# PoE 2 imported-build experiments

Package 1 candidate for [issue #44](https://github.com/telldrasilo/PoB-Lab/issues/44).
Engineering base is 7e4a76383787b5cb40339e1a160f061f9375d885. The isolated
experiment profile is poe2-pob2-0240-tree-05, PoB 2 v0.24.0
(473b801a0c64ab8d735f92077334e49134c4c8c5), target format 0_1, tree 0_5.
The game patch is unverified. The existing read-only v0.23.1 profile and
fixed Build Lab design retain their own contracts and evidence.

## Candidate MCP contract

The authenticated gateway can receive a trusted experiment binding in tests
or candidate composition. Deployment requires compatibility review and
owner approval. The installed startup has no experiment binding.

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
