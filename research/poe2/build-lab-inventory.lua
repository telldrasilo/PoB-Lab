-- SPDX-License-Identifier: GPL-3.0-only
-- Inventory of loaded PoB definitions. Counts do not attest gameplay coverage.
local function count(t, keep)
  local n = 0
  for _, value in pairs(assert(t)) do
    if not keep or keep(value) then n = n + 1 end
  end
  return n
end

return function(b)
  local n = {active = 0, persistentMeta = 0, support = 0, lineage = 0}
  for _, gem in pairs(data.gems) do
    if gem.grantedEffect then
      local tags = gem.tags or {}
      local family
      if gem.grantedEffect.support then
        family = tags.lineage and "lineage" or "support"
      else
        family = (tags.persistent or tags.meta) and "persistentMeta" or "active"
      end
      n[family] = n[family] + 1
    end
  end
  n.itemGranted = count(data.skills, function(skill) return skill.fromItem end)
  n.itemMods = count(data.itemMods.Item)
  n.passives = count(b.spec.tree.nodes)
  n.jewels = count(data.itemBases, function(base) return not base.hidden and base.type == "Jewel" end)
  n.weaponSets = b.maxWeaponSets
  n.socketables = count(data.itemMods.Runes)
  n.flasksCharms = count(data.itemBases, function(base)
    return not base.hidden and (base.type == "Flask" or base.type == "Charm")
  end)
  return n
end
