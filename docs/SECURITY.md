# Security

- Only bind 127.0.0.1; use the existing owner-authenticated tunnel with TLS; never expose an unauthenticated PoB endpoint.
- Separate 24+ character application bearer token supplied by process env/Windows secret store, never GitHub. Reject unapproved Origin.
- Only allow a single regular, non-symlink XML basename from an explicit local directory (max 5 MB). Reject traversal, separators and unexpected filenames.
- Every analysis clones to a fresh temporary directory; upstream POB_DIRECTORY points only there. Source builds are never written or overwritten.
- Restrict public tools to explicit schemas. Maximum eight changes per simulation, single engine job, 45-second upstream call timeout, 64KB HTTP body limit. No arbitrary Lua, JS, filesystem paths or shell from ChatGPT.
- Disable upstream Trade API and never pass PoE account cookies. Redact internal path/error detail from public errors.
- Record PoB version, upstream revision, active spec and config. Never assert same-version GUI parity without actual confirmation.
- Unverified: Windows tunnel identity, plugin interoperability, actual Lua engine. These are rollout gates, not passed tests.
