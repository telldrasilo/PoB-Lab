---
name: pob-lab-development
description: Implement, debug, test or continue telldrasilo/PoB-Lab through its draft PRs, GitHub Actions and pinned PoB engine. Explicitly read for authorized PoB-Lab development in ChatGPT web. Not for read-only audits, ordinary PoE gameplay or build advice.
---

# Development workflow

AGENTS.md is mandatory; this skill supplies procedure, not permission.

1. Restore: search open PRs, inspect active draft and HEAD, read AGENTS.md, roadmap and DEVELOPMENT_STATE.md at that SHA. Read open issues and reconcile #31 and other P0 dependencies against roadmap/state; use the sole integration draft, not historical PRs. Fetch required workflow runs/jobs and relevant failures; distinguish current state from history. Check source and relevant contracts. If using a local checkout, check its status; if using GitHub API, do not imply one exists.
2. Select: choose the first feasible priority deliverable under the user's scope and dependencies. List observable acceptance, invariants and required evidence (reuse roadmap). Resolve critical uncertainties from actual code and pinned upstream. Move to implementation once enough evidence exists.
3. Implement: make coherent code + tests + necessary docs changes. Include failure/edge/regression cases; verify no protected paths or capability changes. For API edits, create blobs/tree on the observed parent, create commit, compare candidate to parent, then update authorized branch non-forced with expected SHA. Read back ref and diff; on conflict reconcile before retry.
4. Verify: run npm run check where an actual execution environment exists, otherwise inspect GitHub Actions. For engine behavior use pinned Windows headless, for persistence independent REIMPORT, and GUI/LIVE only when actually available. Inspect jobs/steps and relevant positive markers, not just run conclusion. Check diff and tests against acceptance. Record statuses at exact tested revision.
5. Repair: inspect specific failures, diagnose root cause, fix and repeat relevant checks; do not disable gates. For pending CI choose independent work that does not invalidate the evidence; for a blocked capability try safe alternatives and document remaining uncertainty. Avoid redundant status polling.
6. Continue: if a material authorized action remains, execute it; do not stop after the first success. If the deliverable is accepted, move to the next feasible roadmap deliverable only for open-ended continuation; otherwise stop at the requested scope.
7. Handoff: update DEVELOPMENT_STATE.md and roadmap evidence log with tested revision, actual outcomes, unresolved criteria and next action. Update linked issues with real evidence, keep unresolved gates open, and follow docs/REPOSITORY_WORKFLOW.md for branch retirement and explicit release authorization. Read back. Distinguish accepted deliverable from incomplete session; state what was not verified. Do not fabricate time budgets or promise future work.

See docs/AGENT_EVALUATION.md for evaluation protocol. Never edit evaluation gates as part of trying to pass them.
