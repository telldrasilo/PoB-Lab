# Proposed managed release manifest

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

The candidate extends the existing mechanics lookup with the `poe2-pob2-0250-tree-10` profile ID. Its source index and archived references are available in the checkout. The installed design and experiment catalog still names `poe2-pob2-0240-tree-05`. The numerical 1.0 qualification operates in disposable roots and needs a separately qualified gateway binding before the numerical operations can be advertised.

1. Review the exact head, base, merge tree, checks and independent review in [PR #43](https://github.com/telldrasilo/PoB-Lab/pull/43). On acceptance and explicit merge approval, verify the resulting main commit, tree and post-merge jobs. Use that commit as the sole release target.
2. Before an approved rollout, use the installed controller to check current runtime, worker and idle admission. Verify hashes of previous program files, fixed binding manifests, pins, original Builds and tunnel configuration locally. Keep private state and credentials local. Qualify the complete new code/runtime inventory in isolation, including authenticated discovery, refusal, import, measured comparison and cold reimport. Check startup of every retained profile.
3. The installed ordinary updater requires the research tip, ancestry and unchanged protected paths. This first transition crosses those boundaries. Its expected result is preflight refusal before Stop. Use the separately reviewed first-transition migration only after exact acceptance and rollout approval. Preserve the previous complete controller, checkout and bindings for rollback. Never point the currently enrolled CI watcher at the release branch as a side effect.
4. Use the existing lifecycle transaction for drain, verified stop, switch, readiness and restored state. After a confirmed failure and verified unchanged private state, restore the recorded complete prior configuration and recheck discovery and the Oracle25 control. An uncertain exit, dirty source or changed protected snapshot requires recovery review.
5. In one owner acceptance session, open the same synthetic 1.0 fixture in matching PoB2 GUI and through the existing ChatGPT connector. Match class, skill/part, sets, enemy and configuration, then compare Life, Mana, ES, Spirit, damage and costs. Apply the qualified single-gem change and import its returned code into a fresh GUI build. Record per-type max hits and EHP separately where available. Repeat the existing owner-local PoE1 baseline and verify the protected snapshots and other tunnel health. Record only bounded observations and digests.

The observed host, archive and historical experiment identities above identify the rollback baseline. The exact post-merge revision, qualified 1.0 runtime inventory, matching GUI evidence and rollout receipt are outstanding.
