# PoB-Lab — repository workflow and release gates

> **Current cycle update:** PR #30 is merged, protected main `70dfa4a9d79333175e63bed28bf2635c0eca0751`, post-merge checks PASS. The single-integration-draft rule remains; start the next cycle from accepted main and resolve actual open PR live. The #30 branch and prior self-hosted routing descriptions below are historical. See [product roadmap](PRODUCT_ROADMAP.md). No policy/gate change or branch deletion authorized.


Owner-approved reorganization 2026-11-26. This document does not authorize merging main, deployment, credential changes or weakened acceptance.

## Branching model

- Stable `main` at observed b68b2c30e6a69b88bc91ab65fb6eb20182dfda39; active integration draft #30 on `feat/330-safe-export-foundation` (keep existing name to retain runner routing and links), base main (retarget verified). Resolve actual HEAD/base/status live. One integration PR per cycle; optional short-lived topic branches based on integration branch, not a new long-lived stack.
- Historical #22/#24–#29 remain as PR records; supersede only after confirming exact ancestry and content in #30, review threads accounted for, retarget #30 to main. Close as superseded, not merged or accepted. No force push. Do not automatically delete head branches that still serve as PR bases or local deployment references.
- Before deleting historical merged branches: confirm current exact SHA matches recorded final PR head, merged target exists in main ancestry, no open PR uses branch as base or head, check owner local worktrees/automation/deployment references. Because squash/rebase can lose commit ancestry, create durable archive tags at original heads and verify remote tag SHA before deletion. GitHub connector does not expose tag/ref deletion or tag creation; cleanup needs owner CLI with existing authentication or an explicitly authorized capable tool. Do not report deletion until verified. Keep original refs until then.

## Reconciliation of divergent draft history

Observed #30 pre-consolidation HEAD 3f75746d4db7a25271bfa664c5c033c968d7be9e. #24 tip was two commits ahead of #25's merge base b635e694; #27 tip one commit ahead of #28's merge base 6f1ecf02. Compared exact affected blobs and lines: #24's array guards (masteries/specs/itemSets) and existing slot-4 Quicksilver test with positive movement delta are present unchanged in #30; #27's catalog status and legacy-fixture diagnostic are superseded by tree-specific `NO_CATALOG_FOR_LOADED_TREE`, catalogTreeVersion, and separate positive 3.30 test. Retain current behavior; preserve both divergent tips as additional parents of the consolidation commit. Historical Bloodline note remains as history, not current state. No source/test logic changes in this reconciliation.

| Historical draft PR | Branch | Recorded head |
|---|---|---|
| #22 | `feat/330-engine-item-simulation` | `d9a101c7d76d6bfff7849322e69a9e84b76f58ca` |
| #24 | `feat/330-audit-correctness` | `fc8757d2c8054ba68adad5e211e6f02f306c22da` |
| #25 | `feat/330-research-queries` | `04da3a117463f0f678bab3c4d823306e477b2bac` |
| #26 | `feat/330-stat-weights` | `93ff9c01007c1a6591795990da9af0be305ac683` |
| #27 | `feat/330-bloodline-diagnostics` | `56b9413949d6e29fe95d310671f95d5d1611bed6` |
| #28 | `feat/330-configuration-switches` | `190e4da576e7181566a8b040771a7e116c430abe` |
| #29 | `feat/330-mastery-effects` | `34a17830b6f315a89bb4dfa0384724e1415a6efd` |

## Historical merged branch inventory

Audited 17 branch tips equal final heads of merged PRs; re-check immediately before any deletion. Recorded original head and main merge commit enable recovery. Do not assume `git branch --merged` covers squash-merged heads. Branches remain until safe archive/deletion confirmed; no local clone access via GitHub connector.

| Merged PR | Branch | Original tip | Main merge commit |
|---|---|---|---|
| #1 | `feat/gateway-foundation` | `43f7677c7e7abb56ee1b8d30014d4ce8848b5cbf` | `4649aa62105e609905aebc4120471d064e37258b` |
| #5 | `fix/restore-incomplete-vendor-clone` | `b46ac2dba7fd12ee436e25d6326b2073fe3b63cb` | `ea8944f42c6265fcf8f34396df110e226ca95134` |
| #6 | `feat/windows-lua-compatibility-preflight` | `08e27e0d713e5a50ee369b14d7007c41f3f361a0` | `06908676ddc1f310401acf9d9bf7511e85b27e20` |
| #7 | `feat/pinned-official-luajit-cli` | `54dd3fbb613d914cdefe99617a4b04b1158d1c92` | `5a93df2a5b3b6a712e0840d3b3f08adadf2d1840` |
| #8 | `fix/luajit-bytecode-module-path` | `34f6201fecb3de951e21337396226eec0a3bfd48` | `62deaeb10db6170e295dd9504fc84df09516bacf` |
| #9 | `fix/windowsps51-luajit-require` | `7fb488e9150d108592a41c4e2b133f94d00ca6d0` | `a8ad99c1ee6e57ac78f5059ec7fd0d63b1712ecb` |
| #10 | `feat/headless-engine-smoke` | `e6689d4d804522e5264c8a1777abb37c5758c1fd` | `d41901f58b8a6e2aa9264d2b99d1c58993dd40dd` |
| #11 | `fix/headless-luajit-path` | `9e5367b3d795163b71cfe98145e12fa619c6d800` | `f73a531cfd97276ca12fbcbd9ecd7e89e9108751` |
| #12 | `fix/headless-pob-magic-header` | `fcb89ecc8b449b2a25338afed956c7196b6a7a6a` | `f30d1a471d861c9c325e9f0fd50227578b7cf465` |
| #14 | `feat/read-only-real-build-parity` | `632b0627ad5d3c99568d8582f0e8079e75d12d29` | `710d7f7c448f3c27cc9bb42056120f27dee9cbc0` |
| #15 | `feat/isolated-one-variable-experiments` | `1318dc0bce08ffcac3ddad45ca6636b409a4a40d` | `df25c5aa5b234f64162fc6f3a128459262927b49` |
| #16 | `feat/structured-build-audit` | `195ff212926039a0b095c62d5c6baf76dca07e11` | `59698d1fd197f29148ed823738ece8ab00da54ed` |
| #17 | `feat/measured-gem-candidates` | `7554f202be4fbb05fbf89e729e66c6244471554b` | `ad7fd534754f1b4dbdfad005ebe89954591e45cf` |
| #18 | `feat/chatgpt-readonly-secure-tunnel` | `92ccfc0aedfc93cedb540a87243cab7be4805608` | `d14d999092d33bcbdc4c479ba374380289b40924` |
| #19 | `fix/mcp-client-metadata-compat` | `dd8ec2a1f47e3745de2ebb758371014c279992ad` | `409cf0f9dc1e012762822ae32c3db8454c4f8da8` |
| #20 | `feat/read-only-diagnostics-v1` | `095bad172ef9a5c0515df3d8028f33ec4f68e86f` | `22ed84afc904559744a63ac9264f2b1753409913` |
| #21 | `feat/safe-item-affix-signals` | `a150f4b8c115b503db0ce6ef754b31887086a04c` | `b68b2c30e6a69b88bc91ab65fb6eb20182dfda39` |

## Work queue and evidence

Roadmap is strategic scope and criteria; issues are actionable work; DEVELOPMENT_STATE is operational handoff. Read all open issues at each development entry. Priority is encoded in titles and roadmap (custom label management not assumed). Link issues and tested commit/run/job evidence; use comments to record verified completion. Do not close an issue solely because code exists or a PR was closed. Historical #2 remaining exact current-version GUI/max-hit/export/flask requirements transfer to #4/#35 and #3; preserve original notes. #13 revalidate current pins; #23 retain unresolved measurement/upstream gaps, cross-link #31–#36. #31 P0 is unresolved: do not claim state leakage before reproduction.

## Release process (no automatic deployment)

1. Freeze exact candidate head/merge base and pins; run complete Linux UNIT, Windows UNIT, real pinned WIN and independent REIMPORT, security regressions and independent review. Linux real-engine is extra evidence, not replacement. Record job logs and positive fixtures, no skips counted as PASS. Cancelled superseded CI runs do not constitute acceptance.
2. Review open blockers (#31/#32/#34/#35), acceptance matrix and diff; owner explicitly authorizes merge to main only for accepted code. No force push, auto-merge, or release on missing checks. If host quota blocks required checks, leave draft open.
3. Separate GUI parity on exact matching owner save/config/pins and LIVE private MCP checks at known deployed revision (#3/#4). Owner must separately authorize local update/deployment; use a controlled candidate and rollback to known-good revision, keep original Builds immutable, verify tunnel authentication, tool schema and actual calls, no Graphite/WoW changes. Do not label full 3.30 compatibility or optimizer ready before required GUI/LIVE evidence. Code acceptance, merge, deployment and live acceptance are distinct events.

See [CI infrastructure](CI_INFRASTRUCTURE.md), [roadmap](AUTONOMOUS_ROADMAP_330.md), [state](../DEVELOPMENT_STATE.md), [AGENTS](../AGENTS.md).

## Reorganization result and pending ref retirement

Verified #30 is the sole open draft, base main, consolidation c4ecea9078b8b540a6c777d4577e499b33efc573. #22/#24–#29 closed as superseded, each exact head verified ancestor; no merges to main. #2 closed as duplicate tracking, not completed; #3/#4/#13/#23/#31/#35 updated, #32–#36 created. All old branch refs still present; no tag or delete-ref capability through the connector. Priority titles are authoritative until label tooling is available. Branch protection/rulesets not inspected.

For owner-side archival/deletion after checking local worktrees, scheduled tasks, deployment references and open PR dependencies, use existing authenticated clone with origin verified as this private repository. For each row of the historical merged inventory, substitute exact branch, original SHA and PR number; re-fetch and verify remote current tip matches. Example for PR #1 (PowerShell, no embedded credentials):

```powershell
$b = 'feat/gateway-foundation'
$sha = '43f7677c7e7abb56ee1b8d30014d4ce8848b5cbf'
$tag = 'archive/pr-1'
git remote get-url origin
git worktree list --porcelain
# Check remote branch and fetch exact object. Abort on mismatch/error.
$line = git ls-remote --exit-code origin "refs/heads/$b"
if ($LASTEXITCODE -ne 0 -or ($line -split '\s+')[0] -ne $sha) { throw 'Remote tip changed; stop' }
git fetch origin "refs/heads/$b"
if ($LASTEXITCODE -ne 0) { throw 'Fetch failed' }
# Create durable remote lightweight tag first. Never overwrite an existing tag.
git push origin "${sha}:refs/tags/$tag"
if ($LASTEXITCODE -ne 0) { throw 'Archive failed; stop' }
$line = git ls-remote --exit-code origin "refs/tags/$tag"
if ($LASTEXITCODE -ne 0 -or ($line -split '\s+')[0] -ne $sha) { throw 'Archive tag mismatch; stop' }
# After confirming no branch dependencies, delete with expected-SHA lease.
git push "--force-with-lease=refs/heads/${b}:$sha" origin ":refs/heads/$b"
if ($LASTEXITCODE -ne 0) { throw 'Delete refused; stop' }
# Verify remote tag still exists and original branch no longer exists.
git ls-remote origin "refs/tags/$tag" "refs/heads/$b"
```

The lease protects deletion against intervening remote tip changes, not against undiscovered local dependencies. No forced history rewrite is authorized; this lease is solely for explicitly approved branch deletion. Repeat only for the 17 recorded merged PRs after rechecking each; keep integration/main and any referenced refs. Do not run this example blindly. Historical draft refs are not part of the 17-branch cleanup request. The instructions are not evidence of execution.

## Hosted CI migration — prepared, not accepted

The candidate switches both Linux jobs to standard ubuntu-24.04 and retains windows-latest. All four job names and test steps remain; engine workflows run on pull requests without path filters, main pushes and workflow_dispatch. All checkouts disable credential persistence; jobs have contents:read, no secrets or pull_request_target. The temporary private audit workflow is removed from this candidate, but historical workflows remain in earlier refs: unregister every self-hosted runner before any public switch. Complete the separate private audit first. The new hosted environment and Windows checks remain unverified until fresh runs; no acceptance or settings changes implied. See docs/PUBLICATION_READINESS.md.
