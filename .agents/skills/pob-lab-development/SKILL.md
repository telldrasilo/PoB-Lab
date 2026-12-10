---
name: pob-lab-development
description: Develop and verify PoB-Lab for both games and shared platform using unified governance, actual local CI and applicable release checks. Not for read-only audit or gameplay advice.
---

# Development workflow

AGENTS.md defines authority; this is procedure only.

1. Restore live main, integration/research context, exact HEAD, common policy, PRODUCT_ROADMAP.md, current state, relevant issues, original criteria, source and actual CI/runtime evidence. Use CI_INFRASTRUCTURE.md for test choice.
2. Select a useful functional outcome with complete applicable criteria. Group related tasks by dependencies and test impact; choose intermediate checks and milestone regression. Do not waive P0 or final gates.
3. Implement coherent code, positive/negative tests and necessary docs; investigate pinned behavior. Review full diff, publish nonforced with expected HEAD, verify readback.
4. Choose actually available checks from CI_INFRASTRUCTURE.md by changed behavior and acceptance boundary. Retain exact SHA and evidence classes. On failure, preserve the first complete bounded diagnostic, source/environment identity and expected/actual result. Determine whether the evidence distinguishes product, test, environment, source transport or uncertain process completion. Run the smallest discriminating check before changing the implicated behavior. After correction, replay the original failure and verify the relevant positive and negative contract, preserving independent reimport. Reuse unchanged evidence only within its original scope. Keep unresolved causes explicit. Record this once in the existing task evidence. Use AGENTS.md boundaries for full applicable regression and required hosted release checks. Avoid duplicate UNIT and unrelated full suites on every small edit.
5. Apply the A–F program: prioritize first useful PoE2 import and immediate delivery blockers, choose FAST/ENGINE/INTEGRATION/RELEASE by impact, investigate test versus product/environment defects, avoid repeat operator commands and SHA copying. Continue permitted independent preparation without moving a frozen tested ref. Stop only at accepted requested scope, concrete blocker or execution limit. No background promises.
6. Update short state and link one durable detailed evidence record; keep unresolved criteria open. Follow REPOSITORY_WORKFLOW.md for integration, review, approvals and rollback. Never rewrite AGENT_EVALUATION.md gates to pass.
