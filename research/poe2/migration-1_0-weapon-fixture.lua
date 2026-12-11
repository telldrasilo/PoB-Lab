-- SPDX-License-Identifier: GPL-3.0-only
-- Fixed candidate-only fixture; called by the disposable 0.25.0 smoke.
local M = {}
local dir = assert(arg[0]:match("^(.*[/\\])"))
local observer = dofile(dir .. "migration-1_0-weapon-observe.lua")
local slots = {"Weapon 1", "Weapon 1 Swap", "Weapon 1 Set 3"}
local function check(ok, code) assert(ok, "POB2_WEAPON_FIXTURE_" .. code) end
function M.prepare(b, refresh)
  observer.exerciseFixedUnlock(b, refresh)
  local tab = b.itemsTab
  check(#tab.itemOrderList == 0, "EMPTY_INVENTORY")
  -- Identical low-tier ordinary weapons isolate effective item identity from
  -- stat differences. No crafted or custom modifiers or granted mastery.
  for _, slot in ipairs(slots) do
    local item = new("Item"):Item("Rarity: NORMAL\nWooden Club\nItem Level: 1\nImplicits: 0\n")
    check(item.baseName == "Wooden Club" and item.rarity == "NORMAL"
      and tab:IsItemValidForSlot(item, slot), "ITEM")
    tab:AddItem(item, true)
    tab.slots[slot]:SetSelItemId(item.id)
  end
  tab:PopulateSlots()
  local spec = b.spec
  local node = assert(spec.nodes[59779])
  check(node.dn == "Armour and Evasion" and node.type == "Normal" and not node.alloc
    and not node.ascendancyName, "NODE")
  spec.allocMode = 3
  spec:AllocNode(node)
  spec.allocMode = 0
  check(spec.allocNodes[59779] == node and node.allocMode == 3, "ALLOCATE")
  b.configTab.input.enemyLevel = 60
  refresh()
end
function M.select(b, set, refresh)
  check(set == 1 or set == 2 or set == 3, "SET")
  local group = assert(b.skillsTab.socketGroupList[b.mainSocketGroup])
  group.set1, group.set2, group.set3 = set == 1, set == 2, set == 3
  refresh()
end
function M.record(b, set, xml)
  local n = observer.capture(b)
  local env, tab, spec = b.calcsTab.mainEnv, b.itemsTab, b.spec
  local out = env.player.output
  check(b.characterLevel == 60 and not b.characterLevelAutoMode and spec.curClassName == "Duelist"
    and n.ascendancy == "Duelist1" and n.additionalWeaponSet and n.manifoldAllocated
    and n.paidAscendancy == 2 and n.convertedWeaponPoints == 6 and n.paidPassives == 1
    and #n.freeAscendancyNodes == 0 and #n.weaponNodes == 1
    and n.weaponNodes[1][1] == 59779 and n.weaponNodes[1][2] == 3, "TREE")
  local group = b.skillsTab.socketGroupList[b.mainSocketGroup]
  local skill = env.player.mainSkill
  local effect = skill.activeEffect.grantedEffect
  local gem = assert(group.gemList[1])
  check(effect.id == "SparkPlayer" and gem.gemData and gem.gemData.grantedEffect.id == effect.id
    and gem.level == 1 and gem.quality == 0 and gem.enabled and not skill.disableReason
    and n.selectedSet == 1 and n.effectiveSet == set and n.conditions[set]
    and env.enemyLevel == 60 and env.configInput.enemyIsBoss == "None"
    and not env.enemyDB:Flag(nil,"Condition:Shocked"), "ACTION")
  local seen = {}
  for _, slot in ipairs(slots) do
    local id = n.loadedSlots[slot]
    local item = assert(tab.items[id])
    check(id > 0 and not seen[id] and item.baseName == "Wooden Club" and item.rarity == "NORMAL"
      and item.itemLevel == 1 and #item.explicitModLines == 0 and #item.implicitModLines == 0
      and tab:IsItemValidForSlot(item,slot), "ITEM_IDENTITY")
    seen[id] = true
  end
  check(#tab.itemOrderList == 3 and env.player.itemList["Weapon 1"] == tab.items[n.loadedSlots[slots[set]]]
    and not env.player.itemList["Weapon 2"], "EFFECTIVE_ITEM")
  local stats = {}
  for _, key in ipairs({"Armour","Evasion","Life","TotalDPS"}) do
    local v = out[key]
    check(type(v) == "number" and v == v and v >= 0 and v < math.huge, "STAT_" .. key)
    stats[key] = string.format("%.17g",v)
  end
  return {set=set,native=n,skillId=effect.id,enemyLevel=env.enemyLevel,
    boss=env.configInput.enemyIsBoss,stats=stats,xmlSha256=require("sha2").sha256(xml)}
end
return M
