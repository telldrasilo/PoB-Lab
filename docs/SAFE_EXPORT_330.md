# Safe export foundation (not user-facing)

The simulation engine can now optionally capture a candidate XML from the **disposable PoB process**, after all mutation readback checks. This is off by default and never returned by the existing MCP `pob_simulate` call. The XML is capped at 5 MiB and checked for a PoB root marker. No file writes or user-visible export endpoint are enabled yet.

Next gate: reload the captured XML into a fresh engine and verify selected tree, mastery, item-set and item stats; then write only under a dedicated output directory with a server-generated filename and exclusive create (`wx`). Never accept an arbitrary output path and never overwrite the source. GUI import compatibility and numeric parity remain unverified.
