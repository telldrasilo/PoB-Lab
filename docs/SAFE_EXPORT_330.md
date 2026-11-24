# Safe export foundation (not user-facing)

The simulation engine optionally captures candidate XML from its disposable PoB process after mutation readback. This is disabled by default, never exposed by existing MCP calls, and capped at 5 MiB.

With capture enabled, the engine reimports the candidate XML and verifies class, ascendancies, allocated passive nodes, mastery selections, equipped item identity and flask flags, plus selected DPS and defence stats with a 1 ppm / 0.01 tolerance. On mismatch it fails closed with `EXPORT_REIMPORT_MISMATCH`. Windows integration smoke now exercises capture and reimport with a level change. **No user-facing export or disk write is enabled.** A second fresh headless PoB process now independently reloads the candidate and verifies selected numeric stats, passive node deltas, and mastery selections. GUI compatibility remains unverified.

Next: exclusive output directory writes with server-generated names. Never accept arbitrary paths or overwrite source files.
