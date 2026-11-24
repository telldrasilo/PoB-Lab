# Bloodline / secondary ascendancy (first phase)
PoB PassiveSpec already stores secondaryAscendClassId in XML and exposes curSecondaryAscendClassName. The pinned upstream get_tree returns secondaryAscendClassId but not its name. Our exact temporary adapter exposes both names and inspect reports both IDs/names without raw XML. Simulation rejects any unintended change to primary or secondary ascendancy.
**Not yet implemented:** selecting a different Bloodline, allocating its passives, verifying numerical effects and GUI parity. Do not interpret this diagnostic feature as full Bloodline simulation. For future selection, validate IDs against PoB's alternate_ascendancies and require explicit expected before/after class IDs and full node diff, including secondary start node; fail closed on unexpected removals. No original XML writes.

## Real Windows finding
Pinned engine returned zero Bloodline catalog entries on public fixture (2026-11-24). Do not enable Bloodline selection or assume support. Distinguish unavailable catalog from no Bloodline selected. Verify PoB tree data version and test with a genuine Bloodline-enabled fixture before advancing.
