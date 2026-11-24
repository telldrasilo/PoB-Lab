# Mastery effect simulation
New set_mastery_effect operation selects one effect for an already allocated mastery node. IDs must exist in the pinned engine getMasteryOptions response, not merely fit a numeric range. Uses upstream updateTreeDelta on a disposable XML copy; rejects unexpected node changes and verifies masteryEffects readback. Original build never saved. Tests cover bounds and duplicate selection; real Windows mastery-effect selection is **not yet confirmed**. No mastery allocation or removal via this operation. A multi-operation transaction may still be rejected if a preceding tree change invalidates prevalidated options.

Windows smoke now attempts an engine-offered effect on an allocated mastery in the public fixture. If none exists, it reports a coverage gap rather than a false pass.

Safety: mastery-effect operations cannot be combined in the same request with spec switching or passive-node delta. Their available effects are dependent on the selected tree; reject such mixed requests until stage-by-stage option revalidation exists.
