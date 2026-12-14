# PoB-Lab — verification strategy

[AGENTS.md](../AGENTS.md) and the [repository workflow](REPOSITORY_WORKFLOW.md) define authority and final gates. Apply the [manifesto](EXCESS_WORK_MANIFEST.md) before selecting checks. Identify the decision a new result could change. Reuse existing evidence within its exact scope. A required gate is sufficient reason for a run.

## Product integration uses GitHub Actions

- The [unit workflow](../.github/workflows/ci.yml) and the real PoE1 [Linux](../.github/workflows/engine-linux.yml) and [Windows](../.github/workflows/engine-smoke.yml) workflows run on PRs and pushes to main. Required contexts observed on 12 December 2026 were linux, windows, headless-linux and headless-windows. Verify live rules before release.
- The [PoE2 native workflow](../.github/workflows/poe2-migration.yml) adds Linux and Windows jobs for its defined paths. Require the applicable evidence for affected behavior. A workflow outside its path filter has no result for that commit. Do not infer a failure or a pass. A manual workflow run requires an actual coverage need.
- Hosted PoE2 native qualification runs two independent shards per platform: early (the stable 1.0 suite plus 12 Knight measurements) and late (7 Knight measurements, the desktop/negative controls and primary continuity). Keep baseline, repeat and cold reimport in the same trial chain. Each platform check requires successful results from both shards at the workflow SHA; one shard is not a full pass. The default local qualification remains unchanged.
- Keep the accepted suite intact. Check the exact SHA, tested merge tree, inputs, platforms and job conclusions. A matching tree can explain reuse of a prior observation. It cannot satisfy a separate required check or substitute for an actual measurement. Avoid adding a local repeat of a test already included in the chosen run without a concrete diagnostic reason.
- The production launcher works independently of local CI. The existing Ubuntu calculation environment serves admitted PoE2 requests. It is not a prerequisite for desktop updates or source preparation.

## Intermediate vs final checks

| Change | Sufficient intermediate checks (by impact) | Final acceptance |
| --- | --- | --- |
| Desktop PoB update | Official update outcome and displayed version | No Lab change or CI |
| Available build/profile | Check the specific selection and measurement needed for the question | No product CI for normal use |
| Prepare upstream sources with the existing helper | Version, exact tag, archive and manifest checks | Stop at source match or PREPARED_ONLY. No activation |
| Change the standalone helper | Test its affected native entry and positive and refusal cases | Product merge checks still apply |
| Lab engine or dependency change | Check identity, the requested action and refusal, then [operation continuity](POB_QUICK_UPDATE.md#преемственность-при-смене-движка) on the target pin | Applicable acceptance for the changed Lab integration. No new upstream feature suite by default |
| Docs/governance only | Consistency, exact common blobs, diff/readback | Required checks on final merge revision still required |
| Pure parser/projection logic | Focused positive/negative UNIT, complete UNIT for package as needed | Applicable complete UNIT and native if affected |
| Narrow mechanic/fixed public case | Relevant existing recipe or independently verified focused test | Full applicable regression at functional milestone |
| Shared engine/IO/dispatch/contract/isolation | Targeted plus complete affected platform/game checks | Both-game/integration and all applicable release gates |
| Persistence/GUI/LIVE/patch | Actual dedicated matching acceptance | Required REIMPORT/WIN/GUI/LIVE/current patch evidence |

## Execution and evidence

Select focused syntax and unit checks for local edits, real native checks for engine behavior, combined coverage for shared changes and full applicable regression for integration and release. Retain all positive, negative, source invariance, independent reimport and final acceptance requirements. Run the smallest check that distinguishes likely causes before a fix. Retry a transient failure only after confirmed completion. Keep the first diagnostic and avoid speculative changes.

Record the result once. An old SHA, skipped test, mock, timeout, cancellation or unconfirmed exit cannot establish a fresh pass. Keep working on independent tasks while frozen jobs run. Poll at useful intervals. Distinguish elapsed time from summed runner time. Never run unrelated experiments or repeat a suite to fill time.

## Reducing CI feedback time without reducing coverage

1. **Measure before changing the pipeline.** Use the Actions jobs and step timestamps for the exact revision and attempt. Record queue time, wall time to the final gate, and total runner time separately (per OS when relevant). Identify the longest chain of dependent jobs, then its longest steps. Attribute a timeout to the actual job, step or subprocess limit. Do not assume the platform cap was reached, or optimize setup, caches or archives unless their measured cost justifies it.
2. **Parallelize independent work first.** Split by test data and dependencies, not by line count. Give each parallel job the same pinned inputs and an isolated workspace. Keep an experiment's baseline, repeat, independent cold reimport and negative controls together wherever they depend on the same setup. Preserve test scripts, platform coverage and acceptance criteria when evaluating a CI-only change. Add another shard only if it removes a measured bottleneck and concurrency is available.
3. **Keep one required result per existing check.** The aggregate runs after its expected jobs and passes only when every applicable job succeeded for the tested revision. Failure, cancellation, missing evidence or an unintended skip must not produce a green gate. An optional workflow outside its path filter is not a failure or a pass. Do not filter an entire required workflow out at the trigger. Keep fast focused checks for iteration and the full applicable gates for merge.
4. **Verify the gain at the integration point.** Compare one representative complete run with the baseline; note differences in revision, load and platform. Review the actual cases and final conclusions, not step names alone. Track both wall time and compute cost: parallel jobs can shorten the wait while consuming more runner minutes. Do not rerun the old suite blindly or increase the timeout as a substitute for finding the bottleneck. After the base branch moves, verify the applicable checks for the new merge candidate.

Historical example: the [Windows split](https://github.com/telldrasilo/PoB-Lab/actions/runs/49239133009) took 14m16s from the start of the two Windows jobs to the successful aggregate, with 27m47s across the two Windows runners. The [earlier serial Windows job](https://github.com/telldrasilo/PoB-Lab/actions/runs/49228616826/job/151446979924) took 25m32s. This is evidence about those runs, not a time guarantee or a controlled same-revision benchmark.

## Historical VM CI and recovery

The [enrolled scope, queue ownership, recovery restrictions, performance measurements and outstanding criteria](https://github.com/telldrasilo/PoB-Lab/blob/00be3630e42fdbe67958483ffc8666fc8b255aec/docs/CI_INFRASTRUCTURE.md) and [VM integration record](VM_CI_INTEGRATION.md) remain available for explicitly scoped historical work. The old research tip, scheduler and single-slot dispatcher do not route product work. Do not enroll a new ref, repair that system, use a private machine as a public runner, or alter another project. Preserve its state and uncertain-exit restrictions. Never use fixed CI as a production calculation service. No new retry, cache trust, guest, credential or controller authority is granted here.
