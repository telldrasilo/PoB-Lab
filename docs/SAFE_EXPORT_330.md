# PoB Lab 3.30 — private verified XML variants (draft only)

## Trust boundary

The existing public MCP catalog stays unchanged; **there is no public export/save/list tool**. Normal simulations use `captureXml=false` and do not write build XML. The new `Lab.saveCandidateVariant(name, changes)` is an **internal-only** method and is disabled unless both `experimentsEnabled` and `privateVariantsEnabled` are explicitly true in the trusted local Lab configuration. Neither HTTP client arguments nor an upstream tool may select a destination path or a filename.

`saveCandidateVariant` uses the already bounded, owner-approved XML source reader and a disposable engine; source and scratch SHA-256 are checked after the operation. Mutations must pass `validateExperiment`, operation readback and semantic parity in the original engine. XML must then be loaded and checked in a **different, freshly started PoB process**. Any failure prevents persistence.

## Private artifact contract

`src/variant-store.mjs` accepts only an internally supplied `MEASURED_PRIVATE_COPY` result with `REIMPORT_VERIFIED_INDEPENDENT_HEADLESS`, `source_file_unchanged=true`, expected pinned engine SHAs and a valid 5 MiB-or-smaller PoB XML string.

Output is confined by the production caller to `workspace/variants/`, which is gitignored and separate from the owner's Builds folder. It creates random, lower-case hexadecimal IDs and uses `wx` with mode `0600` for both `variant-<id>.xml` and `variant-<id>.json`. The directory is created with mode `0700` when possible. It refuses existing symlink/junction-like directory components **before** directory creation and checks the destination against canonical Builds before the experiment and again before persistence. It verifies both files through their exclusive read/write handles (bounded readback, content equality, file identity, link count and size), calls file `sync`, cleans newly created files on failure and rejects new writes when 50 XML variants are already present. A non-recursive `.write-lock` directory serializes cooperating writers across processes; contention or a stale lock fails immediately with `VARIANT_STORE_BUSY`. Existing artifacts are never overwritten, automatically deleted or copied back to Builds.

The JSON manifest records the source and XML SHA-256 digests, 40-character pinned PoB/LuaJIT/upstream commit SHAs, relevant scenario, tree version, operation types/parameters and a bounded numeric summary. Raw item text is replaced by a digest. It omits source paths, user build names and raw XML. The result returned to the internal caller is limited to opaque variant ID, size, checksum and verification status; `gui_parity` remains `UNVERIFIED`.

Tests include refusal of unverified results, invalid XML, path-like IDs, symlinks, existing names, manifest collision cleanup, concurrent collision and the capacity limit. The Windows real-headless smoke exercises the private save against a **synthetic fixture** and reads back the stored checksum, pins and unchanged original. **WIN run 45625856394 (HEAD cd9e9b4) passed**, as did UNIT run 45625856424 on Linux and Windows; that same WIN log positively confirms allocated paid Bloodline node independent reimport and malformed XML rejection. Later changes must be verified on their own revisions.

## Internal read-only inspection (draft, not MCP)

`src/variant-inspect.mjs` exposes an internal-only opaque-ID inspector. `Lab.inspectStoredCandidate` requires the same two trusted feature flags as saving and rechecks separation from the original Builds directory. It never creates directories. It checks the absence of a writer lock, opens metadata and XML via bounded read-only handles, rejects symlinks/hardlinks and file identity changes, verifies both SHA-256 and metadata provenance shape, and returns **allowlisted numeric metadata and checksums only**. It does not return XML, source names, raw item properties or paths. Its `PRIVATE_VARIANT_CHECKSUM_VERIFIED` status attests current stored-byte integrity, **not** a new independent PoB process or owner GUI parity. Internal `listStoredVariants`/`Lab.listStoredCandidates(limit)` additionally enumerate at most 50 opaque IDs, reject incomplete XML/manifest pairs, and verify selected summaries sequentially with an explicit 1–50 bound; the public MCP schema remains unchanged. Manual edits to both manifest and XML are not cryptographically authenticated; keep the workspace restricted.

## Cancellation and operational errors

The internal `saveCandidateVariant(name, changes, {signal})` accepts an optional `AbortSignal`. Cancellation is checked before the experiment, after the independent engine verification and at storage-stage boundaries; the storage writer also forwards the signal to the file-handle write and rolls back newly created files. **It does not interrupt the running PoB subprocess**, so a cancellation during calculation only takes effect after that subprocess finishes. No public MCP cancellation contract is enabled.

For storage, `VARIANT_CANCELLED`, `VARIANT_STORAGE_FULL` (ENOSPC/EDQUOT), `VARIANT_ACCESS_DENIED` (EACCES/EPERM) and `VARIANT_IO_ERROR` are sanitized internal outcomes rather than exceptions echoing private filesystem paths. Unit tests exercise aborted-before-write behavior, collision rollback and actual partial file writes followed by deterministic synthetic ENOSPC/EDQUOT/EACCES/EPERM/abort errors at XML or manifest write stages. These are not real Windows ACL, physical disk-full or crash tests. Rollback checks the file identity captured from the exclusive handle before unlinking; if cleanup cannot be established, `VARIANT_ROLLBACK_FAILED` leaves the writer lock in place for manual recovery. A lock release failure reports `VARIANT_LOCK_RELEASE_FAILED` rather than implying success. Path-based identity checks do not eliminate hostile TOCTOU races.

## Manual recovery after a failed rollback or interrupted writer

This is an owner-local offline maintenance procedure, not an MCP operation or an automatic repair. Stop all Lab processes and other writers first; a busy lock is not proof of a crash. A retained `.write-lock` after `VARIANT_ROLLBACK_FAILED` means cleanup was uncertain, not that the partial variant is usable. `VARIANT_LOCK_RELEASE_FAILED` can occur after both artifacts were written; do not blindly retry or assume nothing was saved.

Inspect the actual ignored variants directory locally, checking for unexpected links/reparse points, incomplete XML/JSON pairs, and any unrelated files. Do not follow linked components or touch Builds. Preserve complete pairs and back up questionable artifacts separately before manual removal or relocation. Never upload owner XML or manifest contents to CI or chat. Only after all writers are confirmed stopped and the cause has been resolved may the owner remove an empty stale lock non-recursively; never remove a nonempty or unfamiliar lock. Restart and verify complete artifacts with the internal checksum inspector before using them; this does not imply fresh-engine or GUI parity. A fresh experiment and independent reimport are required to recreate a failed candidate. This procedure has not been tested under actual Windows crash/ACL conditions.

## Pending work

- Positive real Windows CI on the **current** P1 inspection changes; baseline cd9e9b4 completed successfully, but later commits add an additional internal readback and an overlap guard.
- True filesystem/ACL/reparse/TOCTOU adversarial test on the owner Windows system. Node's path-component check cannot close all races; `0600`/`0700` depend on platform and umask.
- Cooperative multi-process capacity: the exclusive lock covers capacity check and both writes. This is not a hard quota against unrelated programs modifying the directory. A crash may leave an incomplete pair or stale `.write-lock`; stop all writers and inspect artifacts manually before removing an empty stale lock. Do not automatically remove another process's lock. ACL, crash recovery and Windows hostile reparse races still need acceptance.
- Explicit retention/recovery workflow, real storage-full and permission-denied fault injection, in-flight cancellation/crash recovery and operator UX. Sanitized internal list/inspect now exists but is **not** a public MCP API; tests must pass on their current SHA before acceptance.
- GUI 3.30 parity and LIVE plugin deployment remain **unverified**. No merge or deployment is authorized.

Pinned upstream versions remain unchanged. Keep raw gear, private paths, secrets and the Trade API out of CI and public responses.
