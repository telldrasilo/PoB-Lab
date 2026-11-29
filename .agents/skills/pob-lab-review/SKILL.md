---
name: pob-lab-review
description: Independently audit PoB-Lab changes, instruction compliance, security, evidence and acceptance. Use for read-only review of a specified revision or deliverable, not for implementation or deployment.
---

# Read-only review workflow

Read AGENTS.md, roadmap, state and relevant contracts at the reviewed revision. Obtain original task, parent and candidate SHAs, actual diff and required evidence independently of the implementation report.

Check scope and protected paths first; then behavior against acceptance, root-cause reasoning, failure cases, test adequacy, and semantic invariants. Trace actual CI run/jobs/steps to tested SHA; inspect positive markers when necessary and identify skips. Verify no unsupported GUI/LIVE, security or numerical claims. For instruction audits use docs/AGENT_EVALUATION.md; distinguish static consistency from observed agent behavior.

Report findings by severity with file/line or run evidence, criterion affected, concrete remediation and PASS/FAIL/UNVERIFIED per criterion. A material missing check prevents acceptance. Do not infer independence from self-review: use a separate chat/session for an independent evaluation. Do not modify code, PRs, policy, builds or settings unless separately authorized.
