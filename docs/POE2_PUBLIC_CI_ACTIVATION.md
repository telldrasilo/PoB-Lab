# Public PoE2 CI recipes • activation record

Historical scope only. The managed product now runs independently of local CI. Follow [current verification rules](CI_INFRASTRUCTURE.md) for product integration. Do not use these enrollment steps for routine updates.

The original campaign and endgame enrollment was a one-time transition. Check the actual enrolled recipes with `get_ci_status`. Use [CI infrastructure](CI_INFRASTRUCTURE.md) for execution and [operational state](../DEVELOPMENT_STATE.md) for current blockers. An already enrolled recipe needs no new activation to run an eligible check.

## Acceptance and history

- [Original campaign scope, exact execution contract and negative cases](https://github.com/telldrasilo/PoB-Lab/blob/f8d8a9f4153956e603330dcc4c5efa21abe2c6d8/docs/POE2_PUBLIC_CI_ACTIVATION.md#L5-L31) retain the fixture digests, pinned revisions, complete ordered observations, explicit unknowns, typed outcome and independent validation requirements.
- [Endgame requirements and authorization](https://github.com/telldrasilo/PoB-Lab/blob/f8d8a9f4153956e603330dcc4c5efa21abe2c6d8/docs/POE2_PUBLIC_CI_ACTIVATION.md#L49-L59) cover the separate fixed case. A campaign result cannot satisfy endgame, synthetic, Windows, GUI or production acceptance.
- [Checkout conversion](https://github.com/telldrasilo/PoB-Lab/issues/44#issuecomment-7544259687), [root attributes correction](https://github.com/telldrasilo/PoB-Lab/issues/44#issuecomment-7544530044) and [completed recovery](https://github.com/telldrasilo/PoB-Lab/issues/44#issuecomment-7544588586) document the original byte mismatch. Keep each approved fixture byte-identical through checkout and staging. A mismatch stops the affected qualification.
- [Full transition record](https://github.com/telldrasilo/PoB-Lab/blob/f8d8a9f4153956e603330dcc4c5efa21abe2c6d8/docs/POE2_PUBLIC_CI_ACTIVATION.md) retains the initial activation, backup and rollback requirements. Historical enrollment commands apply only to that transition.

For a present failure, consult the [diagnostics contract](CI_DIAGNOSTICS.md). The [prior one-incident recovery](POE2_CI_INCIDENT_RECOVERY.md) is complete and must not be replayed.
