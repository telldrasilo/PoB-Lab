# Historical transition for PR #43

This is the pre-installation record of 11 December. Use the [managed lifecycle](MCP_MANAGED_LIFECYCLE.md) and [quick update guide](POB_QUICK_UPDATE.md) for subsequent operations; [the dated state after #46](https://github.com/telldrasilo/PoB-Lab/blob/f50501cbaaf3741d3db4cbfe6d2a099c9e64d278/DEVELOPMENT_STATE.md) is historical evidence, not current routing. Preserve these original acceptance cases. Do not replay enrollment or use an old research tip to update the current product.

## Identities observed on 11 December 2026

| Component | Installed source or runtime | Release candidate |
| --- | --- | --- |
| Windows checkout | `28cd68c61faf89f46683fac031d19d5c42529919`, clean tracked files. The older ordinary-update receipt records `4f3fee6`. | Use the accepted exact merge SHA from the final PR receipt, as a detached checkout. |
| PoE1 | [Engine, bridge and LuaJIT pins](UPSTREAM_LOCK.json) matched the installed checkouts and runtime stamp. | Same pins. |
| PoE2 archive | Project `19669ca0d3c6ed1f17c162f0f4e48934e96c51ae`, runtime digest `fe6e27a24b66579f40286abc7790c85b054805ace8d44ff6934b31a6cecbaee3` | Preserve archive reads and the qualified 0.23.1 data. |
| PoE2 design / experiment | Project `b15c5f4a308d25ef04d4189ac593d054d3ee3464` / `d272fedff15bf11ac63ceba3457b65cd2a6e2188`, runtime digest `a92bbbe7ef1b2ad51c7d34e6d9873f55350f16e742c168b554440b3faa7fff27` | Preserve the 0.24.0 campaign Witch brief and historical experiments. |
| PoE2 1.0 | No installed binding observed | [Candidate profile and three pins](../research/poe2/migration-1_0-profile.mjs), `0_1` target, `1_0` tree. Activation requires an independently verified immutable code and runtime inventory. |
| VM CI | Fixed PoB registration on `refs/heads/research/poe2-engine` | Keep this binding for research. Use PR checks on the integration ref. A shared VM run can attest the release SHA only if the enrolled executor admits that exact SHA. An unregistered ref requires a separate registration decision. |

## Catalog and rollout

| Existing MCP operation | Candidate catalog change |
| --- | --- |
| `pob_find_mechanics` | Adds profile ID `poe2-pob2-0250-tree-10` to keyword lookup. Results distinguish exact source definitions and references to archived builds and craft cards. |
| `pob_import_build` | Existing explicit `game=poe2` and XML/code fields. An independently supplied 1.0 adapter routes by the declared trees, checks the selected action, repeats the observation and compares a cold reimport. |
| `pob_design_poe2_build` | With a separately bound 1.0 executor, adds the `ranger-lightning-arrow-campaign` brief and availability IDs for a normal Crude Bow and level 1/2 Lightning Arrow. An empty list shows the missing components. |
| `pob_experiment_poe2_build` | With that binding, admits one `setGemLevel` for the active gem or `toggleSupport` for an existing Rapid Casting I in its selected group. The active weapon set and imported static scenario must match. Only `exportScenario=1` requests the independently reimported code. |

The pre-transition numerical catalog named `poe2-pob2-0240-tree-05`. The proposed delta lives in source and qualification only. Record the exact ordered `tools/list` response and compare both profiles before approved catalog activation.

### Managed execution boundary

The current [Windows transport](../research/poe2/windows-readonly-transport.mjs) and guest admit three fixed contracts for archive inspection, Build Lab and experiments. Both ends validate the historical experiment wire before execution. The [startup](../src/poe2-readonly-startup.mjs) verifies a protected six-field manifest containing VM identity, host key alias, exact project revision, immutable code digest and runtime digest. The 0.25.0 Lua worker has its own bounded request and observation format. The sealed calculation account currently has no admitted executor for that format.

An installation candidate therefore needs a reviewed fixed guest worker for 0.25.0, cold-root and termination guarantees, host protocol validation at both ends and a separately approved immutable binding. Its inventory must include the worker, normalizer, compatibility loader, full release data, LuaJIT and UTF8 library. Record platform-specific digests from the actual numerical qualification. Preserve the three historical worker identities and verify them after rollback. A qualification supervisor or CI credential cannot serve as this production binding.

1. Review the exact head, base, merge tree, checks and independent review in [PR #43](https://github.com/telldrasilo/PoB-Lab/pull/43). On acceptance and explicit merge approval, verify the resulting main commit, tree and post-merge jobs. Use that commit as the sole release target.
2. Before an approved rollout, use the installed controller to check current runtime, worker and idle admission. Verify hashes of previous program files, fixed binding manifests, pins, original Builds and tunnel configuration locally. Keep private state and credentials local. Qualify the complete new code/runtime inventory in isolation, including authenticated discovery, refusal, import, measured comparison and cold reimport. Check startup of every retained profile.
3. The pre-transition updater required the research tip, ancestry and unchanged protected paths. This first transition crosses those boundaries. Its expected result is preflight refusal before Stop. Use the separately reviewed first-transition migration only after exact acceptance and rollout approval. Preserve the previous complete controller, checkout and bindings for rollback. Never point the currently enrolled CI watcher at the release branch as a side effect.
4. Use the existing lifecycle transaction for drain, verified stop, switch, readiness and restored state. After a confirmed failure and verified unchanged private state, restore the recorded complete prior configuration and recheck discovery and the Oracle25 control. An uncertain exit, dirty source or changed protected snapshot requires recovery review.
5. In one owner acceptance session, use the level-12 Act 1 Ranger with a normal Crude Bow, Lightning Arrow level 1, weapon set 1 and an ordinary level-12 enemy. Open its code in the matching PoB2 GUI and through the existing ChatGPT connector. In Configuration, verify the Act 1 resistance penalty (0%) and all 17 configurable quest rewards unclaimed. The passive tree has zero points spent. Native Life is 174, Mana 92 and each elemental resistance 0%. The Spirit base is zero and PoB2 0.25.0 displays 1 because its resource calculation has a minimum of one. Raise Lightning Arrow to level 2 and import the returned code into a fresh GUI build. DPS changes from 5.9631101695 to 6.1679347826 and ManaCost from 6 to 7. Compare class, skill/part, sets, enemy, configuration and displayed metrics. Record per-type max hits and EHP separately where available. Repeat the existing owner-local PoE1 baseline and verify the protected snapshots and other tunnel health. Record only bounded observations and digests.

The observed host, archive and historical experiment identities above identify the rollback baseline. The exact post-merge revision, qualified 1.0 runtime inventory, the remaining matching GUI cases and rollout receipt are outstanding. The isolated 0.25.0 GUI reproduced the two fixed Act 1 Ranger variants at display precision.
