# PoB-Lab — current CI and verification strategy

Owner-approved unification 2026-12-09. AGENTS.md and REPOSITORY_WORKFLOW.md retain authority and final gates. This does not authorize new enrollment, guest/config/credential/pin/settings changes or installation.

## Actual execution
Observed 2026-12-09: existing Windows managed gateway/launcher -> fixed durable single-slot CI queue -> dedicated Ubuntu PoB-CI via existing restricted SSH dispatcher. Tools get_ci_status, submit_ci_job, get_ci_result; actual status authoritative. Four enrolled recipes: linux-offline (source and all Node UNIT); linux-poe2-engine (same UNIT + full synthetic native); linux-poe2-public-campaign (same UNIT + two fixed public cases); linux-poe2-public-endgame (same UNIT + fixed Gemling). Dispatcher fetches only exact current research/poe2-engine tip, not PR43/general builds. Keep ref frozen while job requires it; duplicate recipe/revision returns existing record, don't invent commit to retry. No arbitrary command/path/URL/owner input; no admission/recovery bypass. See [dispatcher](https://github.com/telldrasilo/PoB-Lab/blob/b8e1600d0e80d88568265106ed522b7ae133c684/scripts/ci/pob-ci-ssh.sh), [queue](https://github.com/telldrasilo/PoB-Lab/blob/b8e1600d0e80d88568265106ed522b7ae133c684/src/local-ci-queue.mjs), [host adapter](https://github.com/telldrasilo/PoB-Lab/blob/b8e1600d0e80d88568265106ed522b7ae133c684/src/local-ci-ssh.mjs), [managed lifecycle](https://github.com/telldrasilo/PoB-Lab/blob/b8e1600d0e80d88568265106ed522b7ae133c684/docs/MCP_MANAGED_LIFECYCLE.md). Read actual installed receipt/health; owner-operated reviewed Update at exact approved SHA with idle queue, protected state and rollback, no redundant installer.

Existing hosted workflows on PR/main perform Linux/Windows UNIT and real PoE1 Linux/WIN. Live main's four required hosted contexts unchanged. Local CI primary for routine tasks it actually supports; hosted checks remain applicable for release or where no local coverage. Do not register owner hardware as GitHub self-hosted runner. Historical private runner, old quota and hosted migration are not current instructions: [original runbook](https://github.com/telldrasilo/PoB-Lab/blob/b8e1600d0e80d88568265106ed522b7ae133c684/docs/CI_INFRASTRUCTURE.md).

## Intermediate vs final checks
| Change | Sufficient intermediate checks (by impact) | Final acceptance |
| --- | --- | --- |
| Docs/governance only | Consistency, exact common blobs, diff/readback | Required checks on final merge revision still required |
| Pure parser/projection logic | Focused positive/negative UNIT, complete UNIT for package as needed | Applicable complete UNIT and native if affected |
| Narrow mechanic/fixed public case | Relevant existing recipe or independently verified focused test | Full applicable regression at functional milestone |
| Shared engine/IO/dispatch/contract/isolation | Targeted plus complete affected platform/game checks | Both-game/integration and all applicable release gates |
| Persistence/GUI/LIVE/patch | Actual dedicated matching acceptance | Required REIMPORT/WIN/GUI/LIVE/current patch evidence |

Engine recipes already run full UNIT; avoid separate UNIT by default unless early diagnosis materially helps. Never claim unavailable targeted suite executed. Full applicable regression mandatory at significant milestone, shared semantics change, integration/release; no removal of positive/negative cases, source invariance or independent observations. Old evidence remains exact tested SHA; docs-only tree equivalence is not fresh PASS.

## Performance work (pending)
Actual durations: offline ~15s, endgame ~70–84s, campaign ~94s, full ~350s. Last 12 related jobs total 1344.963s: two full 700.083s, seven endgame 520.656s, campaign 94.439s, two offline 29.785s. Sequential diagnostic failures sometimes necessary. Full runner has 48 managed cases plus initial trials/isolation; each real recipe refetches three pins and recompiles LuaJIT/luautf8. Stage timing and resources not yet measured.
Batch now; profile cold/warm phases; evaluate immutable pin/toolchain/platform-keyed dependency cache and reusable source archive with provenance/invariance; bounded subsystem groups and two-worker independent parallelism only if measured helpful. Preserve isolated mutable roots, all checks and original full suite semantics; no cached PASS replacing actual run. Do not add general infrastructure or enlarge existing CI authority under this task. New recipe/cache trust/guest/queue/wire/installation changes need applicable review and approval. No claimed acceleration until measured.

## Operations
Use exact status/result; CPU load not completion proof. FAIL/UNVERIFIED/recovery distinct; no force recovery/history deletion/blind retry. Prepare independent scoped work during frozen job. Record evidence once and short handoff. Never use fixed CI as production calculation service.
