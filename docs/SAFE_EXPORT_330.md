# PoB Lab 3.30 — private verified XML variants (draft only)

## Trust boundary

The existing public MCP catalog stays unchanged; **there is no public export/save/list tool**. Normal simulations use `captureXml=false` and do not write build XML. The new `Lab.saveCandidateVariant(name, changes)` is an **internal-only** method and is disabled unless both `experimentsEnabled` and `privateVariantsEnabled` are explicitly true in the trusted local Lab configuration. Neither HTTP client arguments nor an upstream tool may select a destination path or a filename.

`saveCandidateVariant` uses the already bounded, owner-approved XML source reader and a disposable engine; source and scratch SHA-256 are checked after the operation. Mutations must pass `validateExperiment`, operation readback and semantic parity in the original engine. XML must then be loaded and checked in a **different, freshly started PoB process**. Any failure prevents persistence.

## Private artifact contract

`src/variant-store.mjs` accepts only an internally supplied `MEASURED_PRIVATE_COPY` result with `REIMPORT_VERIFIED_INDEPENDENT_HEADLESS`, `source_file_unchanged=true`, expected pinned engine SHAs and a valid 5 MiB-or-smaller PoB XML string.

Output is confined by the production caller to `workspace/variants/`, which is gitignored and separate from the owner's Builds folder. It creates random, lower-case hexadecimal IDs and uses `wx` with mode `0600` for both `variant-<id>.xml` and `variant-<id>.json`. The directory is created with mode `0700` when possible. It refuses symlink/junction-like directory components and existing names, checks written XML length and SHA-256, calls file `sync`, cleans newly created files on failure and rejects new writes when 50 XML variants are already present. Existing artifacts are never overwritten, automatically deleted or copied back to Builds.

The JSON manifest records the source and XML SHA-256 digests, 40-character pinned PoB/LuaJIT/upstream commit SHAs, relevant scenario, tree version, operation types/parameters and a bounded numeric summary. Raw item text is replaced by a digest. It omits source paths, user build names and raw XML. The result returned to the internal caller is limited to opaque variant ID, size, checksum and verification status; `gui_parity` remains `UNVERIFIED`.

Tests include refusal of unverified results, invalid XML, path-like IDs, symlinks, existing names, manifest collision cleanup, concurrent collision and the capacity limit. The Windows real-headless smoke exercises the private save against a **synthetic fixture** and reads back the stored checksum, pins and unchanged original. Do not count these tests as successful until the relevant CI run is green.

## Pending work

- Positive real Windows CI on the latest P1 commit, including the stored file SHA check.
- True filesystem/ACL/reparse/TOCTOU adversarial test on the owner Windows system. Node's path-component check cannot close all races; `0600`/`0700` depend on platform and umask.
- Multi-process capacity enforcement: current 50-entry check is not an atomic global quota; exclusive per-file creation *is* atomic. Do not promise a hard cross-process quota.
- Explicit retention/recovery workflow, storage-full and permission-denied injection, cancellation/recovery, optional sanitized listing contract and operator UX.
- GUI 3.30 parity and LIVE plugin deployment remain **unverified**. No merge or deployment is authorized.

Pinned upstream versions remain unchanged. Keep raw gear, private paths, secrets and the Trade API out of CI and public responses.
