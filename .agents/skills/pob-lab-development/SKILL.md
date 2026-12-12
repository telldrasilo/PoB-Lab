---
name: pob-lab-development
description: Implement changes to PoB-Lab, its integration with both games and shared platform. Use pob-update for ordinary desktop or source updates.
---

# Development workflow

Follow [AGENTS.md](../../../AGENTS.md). Open the [mandatory manifesto](../../../docs/EXCESS_WORK_MANIFEST.md) before choosing a solution. Identify the smallest change that delivers the requested behavior. Revisit the relevant case before adding a dependency, expanding scope or repeating a costly run. If the existing product already solves the task, use it and stop.

1. Restore live main, integration/research context, exact HEAD, common policy, PRODUCT_ROADMAP.md, current state, relevant issues, original criteria, source and actual CI/runtime evidence. Use [CI selection](../../../docs/CI_INFRASTRUCTURE.md) and standard GitHub Actions for integration.
2. Select a useful functional outcome with complete applicable criteria. Group related tasks by dependencies and test impact; choose intermediate checks and milestone regression. Do not waive P0 or final gates.
3. Implement coherent code, positive/negative tests and necessary docs; investigate pinned behavior. Review full diff, publish nonforced with expected HEAD, verify readback.
4. Choose actually available checks from CI_INFRASTRUCTURE.md by changed behavior and acceptance boundary. Retain exact SHA and evidence classes. On failure, preserve the first complete bounded diagnostic, source/environment identity and expected/actual result. Determine whether the evidence distinguishes product, test, environment, source transport or uncertain process completion. Run the smallest discriminating check before changing the implicated behavior. After correction, replay the original failure and verify the relevant positive and negative contract, preserving independent reimport. Reuse unchanged evidence only within its original scope. Keep unresolved causes explicit. Record this once in the existing task evidence. Use AGENTS.md boundaries for full applicable regression and required hosted release checks. Avoid duplicate UNIT and unrelated full suites on every small edit.
5. Prioritize the requested outcome and its actual blockers. Resolve SHAs and collect evidence without routine owner transfers. Prepare independent work without moving a frozen ref. Stop when the requested outcome is verified or the next step is genuinely blocked.
6. Compare the result with the original outcome and manifesto. Remove unnecessary changes from your diff. Update short state and link one durable detailed evidence record; keep unresolved criteria open. Follow REPOSITORY_WORKFLOW.md for integration, review, approvals and rollback. Never rewrite AGENT_EVALUATION.md gates to pass.
