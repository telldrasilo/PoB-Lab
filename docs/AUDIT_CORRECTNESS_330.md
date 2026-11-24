# Audit correction candidate (#23)
Based on the deployed PR #22 commit d9a101c. Do not merge/deploy until new Windows CI passes.
- Exact temporary adapter patch fixes synchronization of live and saved flask flags. It leaves pinned upstream files untouched and fails closed if the expected source changes.
- Real Granite and Quicksilver off/on tests assert numeric effect, not merely readback.
- Separates actual passive tree revision from game target; exposes Full DPS inclusion and skill breakdown, available numeric stat names, masteries, specs and item set IDs, additional recovery/charge metrics.
- Experiments report full passive diff, mastery state, changed slots, scenario, no-numeric-change indicator and useful typed rejection reasons. Source invariants are checked on errors as well.
- Existing four MCP schemas remain compatible (item text limit tightened to actual UTF8 limit). No new plugin registration, credential or launcher changes are required for these corrections.
- Full GUI 3.30 parity, advanced queries, gem editing, import/export, and build creation remain open. Do not assume every returned zero is a bug or that every simulated item is legally craftable.
