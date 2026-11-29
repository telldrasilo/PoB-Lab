# Release stabilization — 0.2.0 (unreleased)

Owner approved feature freeze on 2026-11-29. This is a working release record, not a release authorization, not a substitute for AGENTS.md or REPOSITORY_WORKFLOW.md.

## Scope and provenance

- Integration draft #30, branch feat/330-safe-export-foundation, base main `b68b2c30e6a69b88bc91ab65fb6eb20182dfda39`.
- Feature scope boundary `208a2f207003688902148506e98b0152f5677bcd`: complete the existing outer-cluster regression, fix defects, add regression tests, align docs/version. Do not publish further feature commits here.
- Deferred branch [feat/post-release-ailments](https://github.com/telldrasilo/PoB-Lab/tree/feat/post-release-ailments) at `bd5681c81c2328682974d8a77c3f5e5997a1a610` preserves same-transaction paid cluster allocation (`452cb69`) and effective ailment observation (`bd5681c`); neither is accepted. Resume only in next cycle after reconciling with released history. #36 optimizer, #37 extended conditional audits, #38 Craft Lab and #41 new scenario controls remain backlog. Existing issues remain open; no requirements removed.
- Do not confuse feature freeze with final candidate freeze. Record exact final head/base, merge checkout, declared pins and selected runtime hashes after fixes; test that revision. Preserve history with a merge commit if allowed by verified repository rules. No tag, merge or deployment now.
- Package version 0.2.0 is provisional/unreleased and matches the existing serverInfo.version; package remains private. No npm publication.

## Evidence at feature boundary

| Check | Evidence | Status |
|---|---|---|
| Linux UNIT | [46270842558/job 141371175777](https://github.com/telldrasilo/PoB-Lab/actions/runs/46270842558/job/141371175777) | PASS 165/165, no fail/skip |
| Linux real engine / independent reimport | [46270842566/job 141371175824](https://github.com/telldrasilo/PoB-Lab/actions/runs/46270842566/job/141371175824) | PASS |
| Windows UNIT | 46270842558/job 141371176067 | failure without steps |
| Windows real engine / REIMPORT | 46270842575/job 141371175930 | failure without steps |
| Independent review | separate session required | not performed |
| Branch protection/rulesets | branch metadata: protected=false, checks empty; detailed protection/rulesets APIs 403 | no enforced checks reported; full settings not verified |
| GUI / LIVE | owner-local only after separate rollout approval | unverified |

Prior `a31fbb5` full real Linux [46269457683/job 141366853020](https://github.com/telldrasilo/PoB-Lab/actions/runs/46269457683/job/141366853020): multipart selection, compound tree/gear/gems, upstream invalid slot partial insert reproduced and project rejection verified (#13), Granite armour 638→2438, Quicksilver movement 1.49→1.89, Jade evasion 1745→4025, offline import and authenticated loopback RPC, concurrent/rejected baseline/external snapshot, private variant provenance/checksum/write and LINUX_PINNED_ENGINE_REIMPORT_PASSED. Linux UNIT 165/165. Synthetic public fixtures only; no owner runtime claim. Old Windows PASS 11566e3 is historical. Prior account notice expected Windows quota reset 2026-12-01; verify actual fresh job execution rather than assume restoration.

## Release blocker disposition

- #31: synthetic repeat/parallel/rejected/external snapshot/flask controls positive on previous revision; verify final candidate and Windows. Owner observed inconsistency remains unresolved until exact local runtime reproduction/verification; no optimizer-ready claim.
- #32: initial source review of primary transport, child env, file guards, input decode, HTTP admission and private storage done in development session; not independent. Current bounded transport replaces original upstream TS client. Remaining real Windows filesystem ACL/reparse/TOCTOU, subprocess behavior and parser/security regression; require explicit evidence/disposition and independent security review.
- #34: prior synthetic real verified persistence positive; actual Windows permission/disk-full/crash/retention recovery still required. Keep storage internal and gated, no public save/retrieval.
- #35: fresh Linux UNIT, real Linux, Windows UNIT, pinned WIN, independent REIMPORT; no skips or older SHA as substitute. Verify branch protection through owner-accessible GitHub settings or authorized tool (403 via current integration).
- #13/#39/#40: retain exact current-pin negative item, offline import and included transform regressions. Owner GUI/LIVE/end-to-end acceptance separate; unfinished operations not silently claimed or accepted.

## Gate checklist (final candidate only)

- [ ] Review actual current diff and issue disposition, fix all material release defects.
- [ ] Confirm docs/contracts/version and safe rollback instructions.
- [ ] Freeze exact final candidate/base and record workflow checkout SHAs.
- [ ] Linux UNIT and full pinned real Linux PASS; independent REIMPORT positive and negatives.
- [ ] Windows UNIT and full pinned WIN PASS; independent REIMPORT positive and negatives.
- [ ] Independent review and required security/Windows storage evidence; no weakened gates.
- [ ] Verify branch protection/rulesets and allowed merge strategy; no bypass.
- [ ] Explicit owner approval for accepted SHA; then ready/merge only, verify resulting main and post-merge checks.
- [ ] Separate authorization for controlled local update, GUI parity, LIVE smoke and rollback. Do not equate code acceptance with live deployment.

## Rollback and rollout preparation

Record previous accepted main SHA and separately the actual installed local revision (currently unknown). Preserve the existing clean checkout, local environment, token and launcher configuration without copying secrets to GitHub. Keep original Builds read-only; use synthetic fixtures for CI. If any local acceptance fails, stop using the candidate and restore the recorded previously working revision and launcher flags through the existing owner-approved process; no arbitrary cleanup or reset. See REPOSITORY_WORKFLOW.md and IMPORT_ACCEPTANCE.md. No rollout commands have been executed.

## 2026-11-29 — release stabilization, cluster manifest readback (#34/#35)
- Feature boundary 208a2f207003688902148506e98b0152f5677bcd Linux UNIT [46270842558/job 141371175777](https://github.com/telldrasilo/PoB-Lab/actions/runs/46270842558/job/141371175777) PASS 165/165, full real Linux [46270842566/job 141371175824](https://github.com/telldrasilo/PoB-Lab/actions/runs/46270842566/job/141371175824) PASS including REAL_COMPOUND_TREE_GEAR_OUTER_CLUSTER_AURA_MAIN_REIMPORT_AND_ROLLBACK_PASSED, REAL_BASELINE_CONCURRENT_REJECTED_AND_EXTERNAL_SNAPSHOT_PASSED, REAL_PRIVATE_VERIFIED_VARIANT_WRITE_PASSED and LINUX_PINNED_ENGINE_REIMPORT_PASSED. Windows jobs failed without steps; GUI/LIVE unverified. Published documentation/version alignment 307c204a6cab9d5042187365cb973d12d9786759 by expected-head fast-forward; fresh real Linux 46272144199 in progress, UNIT 46272144287 queued, Windows 46272144185 failure. Preserve this regression before publishing defect repair.
- Static audit identified concrete schema-2 reader/writer mismatch: privateChanges redacts all four item-bearing operations, but variant-inspect reconstructed only equip_item before validateExperiment. Valid cluster manifests consequently fail with VARIANT_BAD_METADATA. Repair reconstruction for equip_cluster/equip_nested_cluster/replace_cluster, keep exact original operation validation and reject raw item text, invalid digest, unknown fields and malformed graph/refund/socket even with recomputed hashes. Add real filesystem synthetic store/inspect/list roundtrip and negative tests; not yet executed. No schema change, new capabilities or weakened gates. Publish repair after predecessor CI; fresh Linux/Windows/REIMPORT required. #34 still open, physical Windows ACL/crash/disk-full and independent review outstanding. No merge, deployment or owner XML changes.

## 2026-11-29 — incomplete variant catalog write gate (#34)
- Read actual writer/reader and crash tests. Reader rejects unmatched XML/JSON ID sets; writer only counted XML names, so after interrupted XML-only save and offline lock removal an unrelated write could succeed while list remains broken. Under existing writer lock, check both ID sets, capacity in either namespace, preserve target collision diagnostic and reject unrelated incomplete pairs before any file creation. No deletion or automatic recovery, no claim of validating all pre-existing pair contents or OS crash durability. Tests add XML-only, manifest-only, equal-size mismatched IDs with byte preservation and unaffected complete-pair inspection, plus actual killed-child XML-stage recovery refusal. Quota fixtures now create paired names to isolate the quota invariant, retaining concurrent and stale-lock checks. Existing exclusive write/rollback, independent reimport and private gate unchanged. Prepared successor after 00e81b5; fresh CI pending, no feature additions or merge/deployment. Direct checkout from execution container still unavailable (GitHub DNS resolution failure).

## 2026-11-29 — release storage acceptance and merge rules (#32/#34/#35)
- Observed draft PR #30 HEAD `4f6bfb7f4a0aaef47856fa060513ec1cc3807539`, base `b68b2c30e6a69b88bc91ab65fb6eb20182dfda39`, GitHub synthetic merge SHA `c0b8a033bbcb79370786a8ccc247955a7e664022`, mergeable=true, mergeable_state=unstable. 307c204 Linux UNIT 165/165 [46272144287/job 141375215335](https://github.com/telldrasilo/PoB-Lab/actions/runs/46272144287/job/141375215335), real Linux [46272144199/job 141375214710](https://github.com/telldrasilo/PoB-Lab/actions/runs/46272144199/job/141375214710) PASS. 4f6bfb7 UNIT 46273485749 queued, real Linux 46273485751/job 141379393764 running; Windows 46273485745 fails before acceptance. Do not cancel the current regression.
- GET branches/main reports protected=false, protection.enabled=false, no required status checks, enforcement_level=off. Full branch-protection endpoint returns integration 403; rulesets list returns 403 explicitly requiring GitHub Pro or a public repository; effective branch-rules endpoint is not available through this connector. Do not infer full policy/owner settings beyond reported metadata. Existing manual release gates remain binding. No repository settings, visibility or billing changes; explicit owner approval for tested SHA still required.
- Test-only successor: route existing compound cluster fixture through actual Lab immutable-source check, independent reimport, private save, inspect and list in a disposable store; confirm checksums, redaction, source invariance and candidate Life. Require REAL_PRIVATE_COMPOUND_CLUSTER_VARIANT_STORE_INSPECT_LIST_PASSED. Add Windows-only CI test on synthetic RUNNER_TEMP data for actual NTFS junction workspace/ancestor rejection and deny-create ACL, byte invariance, removal of test deny and successful retry. Require WINDOWS_REAL_JUNCTION_WORKSPACE_REJECTION_PASSED and WINDOWS_REAL_ACL_DENIAL_AND_RECOVERY_PASSED. No new runtime capability, no production path/credentials, no relaxation of existing tests. This does not attest hostile TOCTOU, physical disk-full, OS power loss, or owner ACL. Fresh real Linux/WIN and UNIT still required. Direct git checkout in execution container verified DNS failure; no claim of fresh full local execution. No independent review or deployment performed.

## 2026-11-29 — first-run Windows token file creation (#32)
- Static audit of scripts/start-readonly-mcp.ps1 found a create-before-ACL window: WriteAllText writes token bytes using inherited permissions and only then applies a protected ACL. The existence check also does not make creation exclusive, and catch cleanup could delete a competing file. No historical credential disclosure is asserted.
- Use the .NET Framework FileStream constructor with FileSecurity and FileMode.CreateNew, applying the protected current-user ACL at creation before writing bytes (Microsoft Learn: https://learn.microsoft.com/en-us/dotnet/api/system.io.filestream.-ctor?view=netframework-4.8). Write/flush through exclusive handle; on failure stop without overwriting or deleting an existing file. Keep existing token format, subsequent owner/ACL verification, launcher feature gates and tunnel unchanged. A partial newly created protected file may require manual owner remediation. No token read, creation, rotation, settings change or deployment performed in development.
- Windows UNIT now requires a dedicated PowerShell 5.1 synthetic test for protected ACL, exact byte readback, exclusive collision rejection and unchanged existing ACL/content; require WINDOWS_PRIVATE_FILE_CREATE_NEW_PROTECTED_ACL_PASSED. Existing real Windows launcher smoke retained. Not a general hostile parent-directory/reparse/TOCTOU guarantee; fresh Windows execution and independent review remain required. The prepared Windows storage Node script's exact Git blob f013f802c363f2dd031fc1f196a9a889e1534874 passed node --check on container Node 22.16.0; no Windows runtime claim. Publish after predecessor regression; no feature expansion or merge/deploy.
