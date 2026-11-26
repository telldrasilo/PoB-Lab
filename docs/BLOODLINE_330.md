# Bloodline / secondary ascendancy

## Current draft evidence (2026-11-26)
The original first-phase notes below are historical. Current #30 has a separate positive 3.30 fixture: catalog of 13 options, select/switch/restore, allocate paid node and independent fresh-engine reimport (WIN 45625856394; baseline 11566e3 also passed WIN 45628858699). Legacy 3_13 fixture absence is reported as `NO_CATALOG_FOR_LOADED_TREE` with tree version, not engine-wide lack of support. Do not revert to the older `UNAVAILABLE_IN_PINNED_ENGINE` interpretation. Fresh WIN on current revision, GUI and owner LIVE remain unverified.

## Historical first phase
PoB PassiveSpec already stores secondaryAscendClassId in XML and exposes curSecondaryAscendClassName. The pinned upstream get_tree returns secondaryAscendClassId but not its name. Our exact temporary adapter exposes both names and inspect reports both IDs/names without raw XML. Simulation rejects any unintended change to primary or secondary ascendancy.
**Not yet implemented:** selecting a different Bloodline, allocating its passives, verifying numerical effects and GUI parity. Do not interpret this diagnostic feature as full Bloodline simulation. For future selection, validate IDs against PoB's alternate_ascendancies and require explicit expected before/after class IDs and full node diff, including secondary start node; fail closed on unexpected removals. No original XML writes.

## Real Windows finding
Pinned engine returned zero Bloodline catalog entries on public fixture (2026-11-24). Do not enable Bloodline selection or assume support. Distinguish unavailable catalog from no Bloodline selected. Verify PoB tree data version and test with a genuine Bloodline-enabled fixture before advancing.
