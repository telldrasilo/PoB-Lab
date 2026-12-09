# PoE2 read-only integration candidate (#44)

Current source contract for the owner-approved A–F preparation. AGENTS.md and PRODUCT_ROADMAP.md retain authority and acceptance. Startup is not bound to this runtime; no account/key, guest/controller, installed launcher, public schema, production pin or deployment is changed by preparing these sources. Detailed earlier candidate history is preserved at [the previous integration document](https://github.com/telldrasilo/PoB-Lab/blob/43eddeefdb67f68b5ce9a3d52895a21826385c34/docs/POE2_IMPORT_INTEGRATION.md), with actual evidence in [#44](https://github.com/telldrasilo/PoB-Lab/issues/44).

## User-facing contract

The existing import handler advertises an optional game selector only when a trusted PoE2 adapter is injected. Omitted game and explicit poe1 retain the existing PoE1 Lab. Explicit poe2 accepts the bounded native XML/code inspection contract, rejects query/changes/path and never falls back to PoE1. The validated projection includes numeric observation, scenario context and active tree, gems and core equipment identities/requirements; no raw XML, item modifiers or unrestricted inventory output. Structural/effective-config coverage remains partial. Existing PoB2 0.23.1/tree 0_5 fixed qualification does not establish game 1.0 or matching GUI fidelity.

The one-shot worker receives at most 64 KiB of strict version/game/inspect/input/format JSON and returns at most 1 MiB. Its client independently checks the supplied source identity and the bounded native projection. Busy and uncertain completion affect this PoE2 adapter only. Fixed CI is never a service for owner builds.

## Composed Linux runtime

`createLinuxReadonlyRuntime` composes the existing native inspector, snapshot supervisor, project-code guard and fixed Linux sandbox executor. All paths, expected code/runtime digests, optional preparation hook and outer UID belong to an independently admitted local controller, never to the request. The production composition requires a separate durable state root.

1. The project-code guard verifies the complete admitted project inventory before dispatch and after confirmed execution. The fixed project archive contains LICENSE, THIRD_PARTY_NOTICES.md, package.json, docs, research/poe2, scripts/lua and src. It excludes a mutable .git checkout, .env files, owner workspace, Builds and vendor data. Required entry files alone are not dependency-closure proof; actual native qualification executes the archived release.
2. The runtime artifact inventory covers ordinary bounded files, paths, executable bits and content digests. An independently accepted expected digest is mandatory. A fresh private snapshot must match that digest before native execution.
3. The supervisor atomically claims a private active directory, writes and fsyncs its bounded pending marker and directories before dispatch. A new process refuses an existing claim; it cannot replay, expire or clear it by guessing a PID or age. Successful cleanup precedes removing that process's own claim. Crash, uncertain execution, changed input/source or cleanup failure retains state and scratch. Recovery requires independent proof that the old scope stopped.
4. The exact input XML is created once by the outer supervisor. The fixed worker uses trusted --readonly-input launch configuration and independently verifies those bytes. The engine snapshot and project are mounted read-only; this mode cannot enable mutation, sequence or capture. The old managed-inspector path still creates a new input itself and retains its original refusal to reuse an input file.
5. The executor creates a fresh empty network namespace and separate user, PID, mount, IPC, UTS and cgroup namespaces. Only read-only system libraries, the accepted project, the fresh read-only runtime and private process/device mounts are available. No host root, home, /etc, credentials, CI state or other project workspace is mounted. Three 16 MiB private tmpfs mounts provide HOME, TMPDIR and /tmp; other mounts including the root filesystem are read-only.
6. The fixed Node worker is namespace PID 1. A separate bubblewrap status descriptor, unavailable to the worker, must report a different PID namespace and its init's successful exit. All pipes must close before a successful result. The supervisor then verifies tracked engine/runtime/input bytes, removes scratch and durable claim, and only then releases the reply. The worker's JSON OK alone cannot certify scope completion.

The default snapshot-copy path runs outside native resource limits. The existing fixed campaign has an outer file-size limit, so its trusted preparation creates an additional fresh copy before that limit; the supervisor adopts it by rename and applies the same full identity checks. No numerical predicate or existing CI limit is relaxed.

## Resource bounds and prerequisites

| Bound | Scope |
| --- | --- |
| Request 64 KiB; combined worker output 1 MiB; bubblewrap status 4 KiB | One invocation |
| Native wall-time at most 120 seconds, bounded close/kill grace | Node observer plus independent external timeout |
| Address space 4 GiB, CPU 120 seconds, file 2 MiB, 256 file descriptors, core dump disabled | Each native process |
| NPROC 64 | Applied after creating the fresh user namespace; retained and observed inside worker |
| Node old-space 256 MiB | Fixed Node worker |
| 16 MiB each for /work/home, /work/tmp and /tmp | Three private tmpfs mounts |
| Runtime inventory 768 MiB/8192 entries; project inventory 64 MiB/4096 entries | Trusted preparation and admission |

These are not aggregate cgroup memory/CPU guarantees. Actual memory headroom and the shared VM's resource policy must be qualified before enrollment; cgroup namespace creation alone is not a resource controller. Snapshot preparation uses separately bounded admitted inputs. An uncertain retained snapshot blocks further requests rather than accumulating retries.

The fixed system tools are timeout, unshare, prlimit, bubblewrap and the accepted Node executable. Bubblewrap capabilities are checked without installing anything; known upstream 0.8.0 has the required flags. An unavailable namespace/capability fails closed. The ordinary non-root account is required; the existing fixed CI's namespace-root case is accepted only after verifying its actual one-user mapping to the expected non-root outer UID. Source tests and public native CI do not establish a new production account's installed permissions.

## Host/guest transport candidate

The Windows transport and guest forced entry are preparation only. They use the existing VM resolver and a proposed separate `pobreadonly` identity with fixed `pob2-readonly-host` key. CI identity, key, dispatcher, queue and recipes are not reused for calculations. No new listener or general remote command is introduced.

The trusted host configuration contains only VM identity/MAC/host-key alias and independently expected project revision, project digest and runtime digest. Fixed commands are `probe-v1` and `inspect-v1`. The probe reports protected configuration identity, not native or LIVE acceptance. Only after exact identity comparison is the bounded request sent through SSH stdin with EOF. A fixed ASCII expected-identity header precedes the unchanged worker request; the guest compares that header with the same protected manifest used for this invocation before decoding or launching the calculation. A configuration change between probe and inspect therefore refuses instead of running a different release. The header only checks equality; it cannot select a release, path or command. The transport budget is the fixed header plus the existing 64 KiB body. No XML, path, revision, shell fragment or caller command enters SSH argv. Strict host-key/public-key authentication and forwarding restrictions remain mandatory.

The proposed guest controller is installed outside releases under `/opt/pob-lab-poe2/controller`. It reads only `/etc/pob-lab-poe2/runtime.json`, an ordinary bounded root-owned file with an owner-controlled parent. Its exact fields are version 1, projectRevision, codeDigest and runtimeDigest. These derive the fixed `/opt/pob-lab-poe2/releases/<revision>` and `/opt/pob-lab-poe2/artifacts/<digest>` roots. Scratch/state are separate under `/var/lib/pob-lab-poe2`. The forced wrapper checks the dedicated account and command and bounds its controller invocation to 180 seconds. The independently grouped native watcher retains its own at-most-120-second deadline plus 5-second escalation even after controller death; the wrapper's exit alone is not proof that all descendants have already stopped. It creates no account, key, directories or manifest itself.

A failed VM/configuration probe is known not to have submitted a calculation and does not poison the host adapter. Failure after dispatch is quarantined; there is no automatic retry. A host restart cannot clear the guest's durable pending claim. Transport status is bounded local observation and does not start the VM or issue a probe. Contract/child-process tests with a substituted Windows spawn are not actual Windows OpenSSH, Hyper-V or cross-host acceptance.

## Remaining activation work

Before enabling a production binding, independently admit the exact controller, code/runtime manifests and OS prerequisites, enroll the dedicated identity and restricted key, and qualify its ownership and access isolation. Prepare a consolidated managed-launcher migration with an isolated preflight while PoE1 stays available, fixed opt-in binding, private configuration protection, rollback and durable receipt. The ordinary Update path must continue rejecting protected controller/startup changes; this package does not authorize bypassing it or executing a mutable branch beside owner data.

Run actual Windows host SSH/ACL/lifecycle and fixed public calculations through the accepted guest, plus applicable combined PoE1 regression, schema compatibility, failure/restart and approved activation/LIVE. Reuse the accepted Windows compiler and old fixed numerical evidence where unchanged; do not reinstall it or silently enroll LF-Performance-Lab. Full game/GUI/REIMPORT/version gates remain as scoped by the canonical roadmap. No saved variants or broader mutations are enabled here.

A–F B1 retry history and E managed revision metadata remain separate prepared source features: same-revision retry requires confirmed prior exit, and its SQLite history is created only on actual retry. Existing idle state remains unchanged. Those candidates and the new runtime are not installed merely because their source is present. Record exact actual CI/revision evidence once in #44 and keep DEVELOPMENT_STATE.md factual.
