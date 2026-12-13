-- SPDX-License-Identifier: GPL-3.0-only
-- R2 research operations on a disposable, already loaded PoE2 build.
-- No external tool registration, filesystem access, or engine/pin changes.
local M = {}
local function integer(n, lo, hi)
  return type(n) == "number" and n == math.floor(n) and n >= lo and n <= hi
end
local function ready(b)
  assert(b and b.targetVersion and b.calcsTab and b.calcsTab.mainOutput and not launch.promptMsg,
    "R2_BUILD_NOT_READY")
end
local function recalculate(b)
  b.modFlag = true
  b.buildFlag = true
  runCallback("OnFrame")
  ready(b)
end
function M.setCharacterLevel(b, level)
  ready(b)
  assert(integer(level, 1, 100), "R2_INVALID_LEVEL")
  -- Match the pinned UI level callback (Build.lua); never let auto level
  -- override the explicit experiment.
  b.characterLevel = level
  b.characterLevelAutoMode = false
  b.controls.characterLevel:SetText(level)
  b.controls.levelScalingButton.label = "Manual"
  b.configTab:BuildModList()
  recalculate(b)
  assert(b.characterLevel == level and not b.characterLevelAutoMode, "R2_LEVEL_READBACK")
end
function M.getGem(b, groupIndex, gemIndex, expectedName)
  ready(b)
  assert(integer(groupIndex, 1, 32) and integer(gemIndex, 1, 12), "R2_INVALID_GEM_INDEX")
  local group = assert(b.skillsTab.socketGroupList[groupIndex], "R2_INVALID_GEM_INDEX")
  local gem = assert(group.gemList[gemIndex], "R2_INVALID_GEM_INDEX")
  local data = assert(gem.gemData, "R2_UNSUPPORTED_GEM")
  local effect = assert(data.grantedEffect, "R2_UNSUPPORTED_GEM")
  assert(type(expectedName) == "string" and data.name == expectedName, "R2_GEM_IDENTITY")
  assert(group.enabled and gem.enabled and not gem.fromItem and not gem.fromTree
    and not effect.fromItem and not effect.fromTree and not effect.support,
    "R2_UNSUPPORTED_GEM")
  return group, gem, data, effect
end
function M.setGemLevel(b, groupIndex, gemIndex, expectedName, level)
  local group, gem, data, effect = M.getGem(b, groupIndex, gemIndex, expectedName)
  assert(integer(level, 1, 20) and integer(data.naturalMaxLevel, 1, 40)
    and level <= data.naturalMaxLevel and effect.levels[level], "R2_INVALID_GEM_LEVEL")
  -- Use the actual PoB2 requirement formula; unavailable evidence refuses the change.
  local reqLevel = effect.levels[level].levelRequirement
  local output = b.calcsTab.mainOutput
  assert(type(reqLevel) == "number" and reqLevel <= b.characterLevel, "R2_GEM_REQUIREMENT")
  for _, stat in ipairs({"Str", "Dex", "Int"}) do
    local multiplier = data["req" .. stat]
    assert(type(multiplier) == "number" and type(output[stat]) == "number",
      "R2_GEM_REQUIREMENT_UNKNOWN")
    assert(calcLib.getGemStatRequirement(reqLevel, multiplier, false) <= output[stat],
      "R2_GEM_REQUIREMENT")
  end
  local gemId = gem.gemId
  gem.level = level
  b.skillsTab:ProcessSocketGroup(group)
  recalculate(b)
  local _, observed = M.getGem(b, groupIndex, gemIndex, expectedName)
  assert(observed.gemId == gemId and observed.level == level, "R2_GEM_READBACK")
end
-- Narrow synthetic equipment experiment: empty amulet slot, ordinary base,
-- no replacement, sockets, weapon-set effects or external input.
function M.equipFixtureAmulet(b, slotName, baseName)
  ready(b)
  assert(slotName == "Amulet", "R2_ITEM_SLOT")
  local fixtures = {
    ["Bloodstone Amulet"] = {18, "+30 to maximum Life"},
    ["Solar Amulet"] = {30, "+10 to Spirit"},
  }
  local fixture = assert(fixtures[baseName], "R2_ITEM_FIXTURE")
  local tab = b.itemsTab
  local slot = assert(tab.slots[slotName], "R2_ITEM_SLOT")
  assert(slot.selItemId == 0 and tab.activeItemSet[slotName].selItemId == 0, "R2_ITEM_SLOT_OCCUPIED")
  -- Use the native BuildRaw representation, with an explicit implicit count.
  local item = new("Item", "Rarity: NORMAL\n" .. baseName ..
    "\nLevelReq: " .. fixture[1] .. "\nImplicits: 1\n" .. fixture[2] .. "\n")
  assert(item.base and item.baseName == baseName and item:GetPrimarySlot() == slotName
    and item.type == "Amulet" and tab:IsItemValidForSlot(item, slotName), "R2_ITEM_IDENTITY")
  local req = item.requirements
  assert(req and type(req.level) == "number" and req.level >= fixture[1]
    and type(item.base.req.level) == "number", "R2_ITEM_REQUIREMENT_UNKNOWN")
  assert(math.max(req.level, item.base.req.level) <= b.characterLevel, "R2_ITEM_REQUIREMENT")
  for _, stat in ipairs({"Str", "Dex", "Int"}) do
    local n = req[stat:lower() .. "Mod"]
    assert(type(n) == "number" and type(b.calcsTab.mainOutput[stat]) == "number", "R2_ITEM_REQUIREMENT_UNKNOWN")
    assert(n <= b.calcsTab.mainOutput[stat], "R2_ITEM_REQUIREMENT")
  end
  -- Verify the actual parsed modifier before mutating inventory.
  local stat = baseName == "Bloodstone Amulet" and "Life" or "Spirit"
  local value = baseName == "Bloodstone Amulet" and 30 or 10
  assert(#item.implicitModLines == 1 and not item.implicitModLines[1].extra
    and #item.explicitModLines == 0 and type(item.modList) == "table",
    "INVALID_STATS: R2_ITEM_MOD_PARSE")
  -- Pinned Item:BuildModListForSlotNum returns { unpack(modList) }, not
  -- a ModStore instance. Rebuild a native queryable list without mutating item.
  local parsedMods = new("ModList")
  parsedMods:AddList(item.modList)
  assert(parsedMods:Sum("BASE", nil, stat) == value, "INVALID_STATS: R2_ITEM_MOD_PARSE")
  tab:AddItem(item, true)
  tab:EquipItemInSet(item, tab.activeItemSetId)
  recalculate(b)
  assert(slot.selItemId == item.id and tab.activeItemSet[slotName].selItemId == item.id
    and tab.items[item.id] == item, "R2_ITEM_READBACK")
  return item.id
end
-- Ordinary global passives only. No attribute choice, ascendancy, free
-- allocations, jewels, alternate starts, weapon-set paths or compound paths.
-- Only the two reviewed class-resolved Witch start passives are permitted
-- when their exact native variants are observed; this is not generic switching.
local witchStartVariants = {[4739] = 17306, [18845] = 27384}
local function reviewedWitchStart(spec, node)
  local variantId = node and witchStartVariants[node.id]
  if not variantId or (spec.treeVersion ~= "0_5" and not (spec.treeVersion == "1_0" and node.id == 4739))
    or spec.curClassName ~= "Witch" or spec.curClass.startNodeId ~= 54447
    or not node.isSwitchable or node.dn ~= "Spell and Minion Damage" then return false end
  local base = spec.tree.nodes[node.id]
  local variant = base and base.options and base.options.Witch
  return variant and variant.id == variantId and spec.switchableNodes[variantId] == node
    and type(node.sd) == "table" and #node.sd == 2
    and node.sd[1] == "10% increased Spell Damage"
    and node.sd[2] == "Minions deal 10% increased Damage"
    and node.modKey == variant.modKey
end
local function ordinary(spec, node)
  return node and spec.tree.nodes[node.id] and node.type == "Normal"
    and not node.ascendancyName and not node.isAttribute
    and (not node.isSwitchable or reviewedWitchStart(spec, node))
    and not node.isMultipleChoice and not node.isMultipleChoiceOption
    and not node.containJewelSocket and not node.isJewelSocket and not node.expansionJewel
    and not node.unlockConstraint and not node.isGrantedPassive and node.isFreeAllocate == nil
    and not node.conqueredBy and not node.unknown and not node.extra
    and type(node.intuitiveLeapLikesAffecting) == "table" and #node.intuitiveLeapLikesAffecting == 0
end
local function passiveState(b, permitWeaponSets)
  ready(b)
  local spec = b.spec
  assert(spec.allocMode == 0 and not b.characterLevelAutoMode
    and integer(b.characterLevel, 1, 100), "BUILD_NOT_READY: R2_PASSIVE_CONTEXT")
  local used, asc, secondary, sockets, ws1, ws2 = spec:CountAllocNodes()
  assert(asc == 0 and secondary == 0 and sockets == 0
    and (permitWeaponSets or (ws1 == 0 and ws2 == 0))
    and used <= b.characterLevel - 1 and next(spec.hashOverrides) == nil,
    "BUILD_NOT_READY: R2_PASSIVE_CONTEXT")
  if permitWeaponSets then
    -- Fixed late-campaign synthetic context only. No inferred quest completion
    -- from a low character level, no extra point conversions or special nodes.
    assert(b.characterLevel == 100 and integer(b.maxWeaponSets, 1, 100)
      and b.calcsTab.mainOutput.ExtraPoints == 0
      and b.calcsTab.mainOutput.PassivePointsToWeaponSetPoints == 0
      and ws1 <= b.maxWeaponSets and ws2 <= b.maxWeaponSets,
      "BUILD_NOT_READY: R2_PASSIVE_CONTEXT")
  end
  -- TreeTab:SetActiveSpec stores zero for empty jewel slots (and may leave
  -- these entries after switching/reloading). An empty slot is not a jewel.
  for _, itemId in pairs(spec.jewels) do
    assert(itemId == 0, "BUILD_NOT_READY: R2_PASSIVE_CONTEXT")
  end
  local state = {}
  for id, node in pairs(spec.allocNodes) do
    local mode = node.allocMode or 0
    assert(node.id == id and node.alloc and integer(mode, 0, permitWeaponSets and 2 or 0)
      and ((node.type == "ClassStart" and mode == 0)
        or (ordinary(spec, node) and (mode == 0 or reviewedWitchStart(spec, node)))),
      "BUILD_NOT_READY: R2_PASSIVE_CONTEXT")
    state[id] = mode
  end
  return spec, state, used, ws1, ws2
end
local function verifyPassiveState(b, expected, count, permitWeaponSets)
  local _, actual, used, ws1, ws2 = passiveState(b, permitWeaponSets)
  local n1, n2 = 0, 0
  for _, mode in pairs(expected) do
    if mode == 1 then n1 = n1 + 1 elseif mode == 2 then n2 = n2 + 1 end
  end
  assert(used == count and ws1 == n1 and ws2 == n2, "SMOKE_REPEAT_MISMATCH: R2_PASSIVE_READBACK")
  for id, mode in pairs(expected) do assert(actual[id] == mode, "SMOKE_REPEAT_MISMATCH: R2_PASSIVE_READBACK") end
  for id, mode in pairs(actual) do assert(expected[id] == mode, "SMOKE_REPEAT_MISMATCH: R2_PASSIVE_READBACK") end
end
local function singlePath(spec, node)
  if not ordinary(spec, node) or node.alloc or not node.path then return false end
  local path = spec:GetEffectiveAllocationPath(node)
  if not path or #path ~= 1 or path[1] ~= node then return false end
  local root = node.pathRoot
  if not root or not root.alloc or spec.allocNodes[root.id] ~= root
    or (root.allocMode or 0) ~= 0 then return false end
  for _, neighbor in ipairs(node.linked) do
    if neighbor == root then return true end
  end
  return false
end
function M.allocateSinglePassive(b, nodeId)
  local spec, expected, used = passiveState(b)
  assert(integer(nodeId, 1, 65535) and spec.nodes[nodeId], "INVALID_SYNTHETIC_XML: R2_PASSIVE_ID")
  local node = spec.nodes[nodeId]
  assert(not node.alloc and singlePath(spec, node), "BUILD_NOT_READY: R2_PASSIVE_PATH")
  -- Deliberately conservative: only level-earned points, no quest credits.
  assert(used < b.characterLevel - 1, "BUILD_NOT_READY: R2_PASSIVE_BUDGET")
  spec:AllocNode(node)
  spec:AddUndoState()
  recalculate(b)
  expected[nodeId] = 0
  verifyPassiveState(b, expected, used + 1)
end
function M.refundSinglePassive(b, nodeId)
  local spec, expected, used = passiveState(b)
  assert(integer(nodeId, 1, 65535) and spec.nodes[nodeId], "INVALID_SYNTHETIC_XML: R2_PASSIVE_ID")
  local node = spec.nodes[nodeId]
  assert(ordinary(spec, node) and node.alloc and expected[nodeId] == 0
    and #node.depends == 1 and node.depends[1] == node, "BUILD_NOT_READY: R2_PASSIVE_DEPENDENTS")
  spec:DeallocNode(node)
  spec:AddUndoState()
  recalculate(b)
  expected[nodeId] = nil
  verifyPassiveState(b, expected, used - 1)
end
-- Choose a deterministic real connected normal passive with a reviewed
-- unconditional damage/cast-speed contribution useful to the Spark fixture.
-- Never select a node by trying mutations and observing a favorable result.
function M.findSparkPassive(b)
  local spec = passiveState(b)
  local candidate
  for id, node in pairs(spec.nodes) do
    if integer(id, 1, 65535) and singlePath(spec, node) and node.sd then
      local line = node.sd[1]
      if reviewedWitchStart(spec, node) or (#node.sd == 1 and (line:match("^%d+%% increased Spell Damage$") or line:match("^%d+%% increased Lightning Damage$")
        or line:match("^%d+%% increased Elemental Damage$") or line:match("^%d+%% increased Cast Speed$")
        or line:match("^%d+%% increased Damage$") or line:match("^%d+%% increased Projectile Damage$"))) then
        if not candidate or id < candidate then candidate = id end
      end
    end
  end
  return assert(candidate, "BUILD_NOT_READY: R2_PASSIVE_FIXTURE_UNAVAILABLE")
end
function M.singleAllocatedPassive(b)
  local spec, state, used = passiveState(b)
  assert(used == 1, "SMOKE_REPEAT_MISMATCH: R2_PASSIVE_READBACK")
  local id
  for allocated in pairs(state) do
    if spec.nodes[allocated].type ~= "ClassStart" then
      assert(not id, "SMOKE_REPEAT_MISMATCH: R2_PASSIVE_READBACK")
      id = allocated
    end
  end
  return assert(id, "SMOKE_REPEAT_MISMATCH: R2_PASSIVE_READBACK")
end
-- Read actual resource fields. Do not silently substitute zero for missing
-- observations, nor treat the capped display reservation as total demand.
function M.observeSpirit(b)
  ready(b)
  local actor = b.calcsTab.mainEnv.player
  local out = actor.output
  local total, reserved, free = out.Spirit, out.SpiritReserved, out.SpiritUnreserved
  local flat, percent = actor.reserved_SpiritBase, actor.reserved_SpiritPercent
  for _, v in ipairs({total, reserved, free, flat, percent}) do
    assert(type(v) == "number" and v == v and math.abs(v) < math.huge,
      "INVALID_STATS: R2_SPIRIT_UNKNOWN")
  end
  assert(type(total) == "number" and type(reserved) == "number" and type(free) == "number"
    and type(flat) == "number" and type(percent) == "number"
    and total >= 0 and flat >= 0 and percent >= 0, "INVALID_STATS: R2_SPIRIT_UNKNOWN")
  local demand = flat + math.ceil(total * percent / 100)
  assert(reserved == math.min(total, demand) and free == total - demand,
    "INVALID_STATS: R2_SPIRIT_RESERVATION_MISMATCH")
  return {total=total, reserved=reserved, free=free, demand=demand,
    deficit=math.max(0, -free)}
end
-- Narrow synthetic weapon swap only with an unbound main skill. No implicit
-- selection of another skill, item set, or weapon-specific passive allocation.
function M.setFixtureWeaponSet(b, set, permitWeaponPassives)
  ready(b)
  assert(set == 1 or set == 2, "BUILD_NOT_READY: R2_WEAPON_SET")
  local tab = b.itemsTab
  local group = b.skillsTab.socketGroupList[b.mainSocketGroup]
  local _, _, _, _, ws1, ws2 = b.spec:CountAllocNodes()
  assert(group and group.enabled and not group.slot
    and (permitWeaponPassives == true or (ws1 == 0 and ws2 == 0)),
    "BUILD_NOT_READY: R2_WEAPON_CONTEXT")
  local expected, count
  if permitWeaponPassives == true then
    local _, state, used = passiveState(b, true)
    expected, count = state, used
  end
  local mainGroup, itemSet = b.mainSocketGroup, tab.activeItemSetId
  tab.activeItemSet.useSecondWeaponSet = set == 2
  tab:AddUndoState()
  recalculate(b)
  local db = b.calcsTab.mainEnv.modDB
  assert(tab.activeItemSetId == itemSet and b.mainSocketGroup == mainGroup
    and tab.activeItemSet.useSecondWeaponSet == (set == 2)
    and db:Flag(nil, "Condition:WeaponSet" .. set)
    and not db:Flag(nil, "Condition:WeaponSet" .. (3-set)),
    "SMOKE_REPEAT_MISMATCH: R2_WEAPON_READBACK")
  if expected then verifyPassiveState(b, expected, count, true) end
end
-- Real base Spirit comes from the sceptre's item property, not an invented
-- global modifier. The specific level6 base and granted skill are fixed.
function M.equipFixtureSpiritSceptre(b)
  ready(b)
  local tab = b.itemsTab
  local set = tab.activeItemSet
  assert(not set.useSecondWeaponSet and b.characterLevel >= 6,
    "BUILD_NOT_READY: R2_WEAPON_CONTEXT")
  for _, slotName in ipairs({"Weapon 1","Weapon 2","Weapon 1 Swap","Weapon 2 Swap"}) do
    assert(tab.slots[slotName].selItemId == 0 and set[slotName].selItemId == 0,
      "BUILD_NOT_READY: R2_WEAPON_CONTEXT")
  end
  local item = new("Item", "Rarity: NORMAL\nStoic Sceptre\nSpirit: 100\nLevelReq: 6\nImplicits: 1\nGrants Skill: Level 1 Discipline\n")
  assert(item.baseName == "Stoic Sceptre" and item.base and item.base.type == "Sceptre"
    and item.base.spirit == 100 and item.spiritValue == 100
    and item.base.req.level == 6 and item.base.req.int == 12
    and item:GetPrimarySlot() == "Weapon 1" and tab:IsItemValidForSlot(item, "Weapon 1")
    and #item.grantedSkills == 1 and item.grantedSkills[1].level == 1,
    "BUILD_NOT_READY: R2_WEAPON_FIXTURE")
  local req = item.requirements
  assert(type(req.level) == "number" and req.level >= item.base.req.level
    and req.level <= b.characterLevel, "BUILD_NOT_READY: R2_WEAPON_REQUIREMENT")
  for _, stat in ipairs({"Str", "Dex", "Int"}) do
    local n = req[stat:lower() .. "Mod"]
    assert(type(n) == "number" and type(b.calcsTab.mainOutput[stat]) == "number"
      and n <= b.calcsTab.mainOutput[stat], "BUILD_NOT_READY: R2_WEAPON_REQUIREMENT")
  end
  tab:AddItem(item, true)
  tab:EquipItemInSet(item, tab.activeItemSetId)
  recalculate(b)
  assert(tab.slots["Weapon 1"].selItemId == item.id and set["Weapon 1"].selItemId == item.id
    and tab.items[item.id] == item and b.calcsTab.mainEnv.player.itemList["Weapon 1"] == item,
    "SMOKE_REPEAT_MISMATCH: R2_WEAPON_READBACK")
  return item.id
end
-- Deliberately narrow set-specific fixture: only the reviewed two
-- Witch passives, directly adjacent to a global allocated root.
-- Never allow a path promotion or a cross-set dependency.
function M.allocateFixtureWeaponPassive(b, nodeId, mode)
  local spec, expected, used, ws1, ws2 = passiveState(b, true)
  assert(mode == 1 or mode == 2, "BUILD_NOT_READY: R2_PASSIVE_MODE")
  local node = spec.nodes[nodeId]
  assert(reviewedWitchStart(spec, node) and singlePath(spec, node),
    "BUILD_NOT_READY: R2_PASSIVE_PATH")
  local count = mode == 1 and ws1 or ws2
  assert(used < b.characterLevel - 1 and count < b.maxWeaponSets,
    "BUILD_NOT_READY: R2_PASSIVE_BUDGET")
  spec.allocMode = mode
  -- Same actual engine path, checked again under the target mode.
  local path = spec:GetEffectiveAllocationPath(node)
  if not path or #path ~= 1 or path[1] ~= node or (node.pathRoot.allocMode or 0) ~= 0 then
    spec.allocMode = 0
    error("BUILD_NOT_READY: R2_PASSIVE_PATH")
  end
  spec:AllocNode(node)
  spec.allocMode = 0
  spec:AddUndoState()
  recalculate(b)
  expected[nodeId] = mode
  verifyPassiveState(b, expected, used + 1, true)
end
function M.refundFixtureWeaponPassive(b, nodeId, mode)
  local spec, expected, used = passiveState(b, true)
  local node = spec.nodes[nodeId]
  assert((mode == 1 or mode == 2) and reviewedWitchStart(spec, node)
    and node.alloc and expected[nodeId] == mode and #node.depends == 1
    and node.depends[1] == node, "BUILD_NOT_READY: R2_PASSIVE_DEPENDENTS")
  spec:DeallocNode(node)
  spec:AddUndoState()
  recalculate(b)
  expected[nodeId] = nil
  verifyPassiveState(b, expected, used - 1, true)
end
function M.verifyFixtureWeaponPassive(b, mode)
  local spec, state, used, ws1, ws2 = passiveState(b, true)
  assert(used == 2 and state[4739] == 0 and state[18845] == mode
    and ws1 == (mode == 1 and 1 or 0) and ws2 == (mode == 2 and 1 or 0),
    "SMOKE_REPEAT_MISMATCH: R2_PASSIVE_READBACK")
end

-- Two fixed real weapon bases, equal explicit quality. Only the isolated
-- Warrior fixture, with empty offhands and no alternate item sets.
local maceFixtures = {
  ["Felled Greatclub"]={min=13,max=18,rate=1.1,qualityMin=16,qualityMax=22,str=0,implicit=""},
  ["Oak Greathammer"]={min=16,max=30,rate=1,qualityMin=19,qualityMax=36,str=11,
    implicit="Causes 30% increased Stun Buildup"},
}
local function verifyFixtureMace(b, item, name)
  local fixture = assert(maceFixtures[name], "BUILD_NOT_READY: R2_MACE_FIXTURE")
  local base = item and item.base
  local w = item and item.weaponData and item.weaponData[1]
  assert(base and base.type == "Two Hand Mace" and base.tags.twohand and item.baseName == name
    and item.rarity == "NORMAL" and item.quality == 20 and item:GetPrimarySlot() == "Weapon 1"
    and base.weapon.PhysicalMin == fixture.min and base.weapon.PhysicalMax == fixture.max
    and base.weapon.AttackRateBase == fixture.rate and (base.req.str or 0) == fixture.str
    and w and w.type == "Two Hand Mace" and w.PhysicalMin == fixture.qualityMin
    and w.PhysicalMax == fixture.qualityMax and w.AttackRate == fixture.rate
    and #item.explicitModLines == 0 and #item.implicitModLines == (fixture.implicit == "" and 0 or 1),
    "INVALID_STATS: R2_MACE_IDENTITY")
  local req = item.requirements
  assert(req and type(req.level) == "number" and req.level <= b.characterLevel
    and (base.req.level or 0) <= b.characterLevel,
    "BUILD_NOT_READY: R2_MACE_REQUIREMENT")
  for _, stat in ipairs({"Str","Dex","Int"}) do
    local n = req[stat:lower() .. "Mod"]
    assert(type(n) == "number" and type(b.calcsTab.mainOutput[stat]) == "number"
      and math.max(n,base.req[stat:lower()] or 0) <= b.calcsTab.mainOutput[stat],
      "BUILD_NOT_READY: R2_MACE_REQUIREMENT")
  end
  return w
end
function M.selectFixtureMace(b, name, expectedCurrentId)
  ready(b)
  local fixture = assert(maceFixtures[name], "BUILD_NOT_READY: R2_MACE_FIXTURE")
  local tab = b.itemsTab
  local set = tab.activeItemSet
  local slot = tab.slots["Weapon 1"]
  assert(b.spec.curClassName == "Warrior" and b.characterLevel == 20
    and not b.characterLevelAutoMode and b.spec:CountAllocNodes() == 0
    and #tab.itemSetOrderList == 1 and not set.useSecondWeaponSet
    and slot.selItemId == set["Weapon 1"].selItemId
    and slot.selItemId == expectedCurrentId, "BUILD_NOT_READY: R2_MACE_CONTEXT")
  for _, slotName in ipairs({"Weapon 2","Weapon 1 Swap","Weapon 2 Swap"}) do
    assert(tab.slots[slotName].selItemId == 0 and set[slotName].selItemId == 0,
      "BUILD_NOT_READY: R2_MACE_CONTEXT")
  end
  local seen, selected = {}, nil
  for id, item in pairs(tab.items) do
    assert(item.id == id and maceFixtures[item.baseName] and not seen[item.baseName],
      "BUILD_NOT_READY: R2_MACE_CONTEXT")
    seen[item.baseName] = true
    verifyFixtureMace(b,item,item.baseName)
    if item.baseName == name then selected = item end
  end
  assert(expectedCurrentId == 0 or (tab.items[expectedCurrentId] and tab.items[expectedCurrentId] ~= selected),
    "BUILD_NOT_READY: R2_MACE_CONTEXT")
  if not selected then
    local implicit = fixture.implicit == "" and "Implicits: 0\n" or "Implicits: 1\n" .. fixture.implicit .. "\n"
    selected = new("Item","Rarity: NORMAL\n" .. name .. "\nQuality: 20\nLevelReq: 1\n" .. implicit)
    verifyFixtureMace(b,selected,name)
    assert(tab:IsItemValidForSlot(selected,"Weapon 1"), "BUILD_NOT_READY: R2_MACE_SLOT")
    tab:AddItem(selected,true)
  end
  assert(tab:IsItemValidForSlot(selected,"Weapon 1"), "BUILD_NOT_READY: R2_MACE_SLOT")
  tab:EquipItemInSet(selected,tab.activeItemSetId)
  recalculate(b)
  local player = b.calcsTab.mainEnv.player
  local w = verifyFixtureMace(b,selected,name)
  assert(slot.selItemId == selected.id and set["Weapon 1"].selItemId == selected.id
    and tab.items[selected.id] == selected and player.itemList["Weapon 1"] == selected
    and not player.itemList["Weapon 2"] and player.weaponData1 == w,
    "SMOKE_REPEAT_MISMATCH: R2_MACE_READBACK")
  for _, slotName in ipairs({"Weapon 2","Weapon 1 Swap","Weapon 2 Swap"}) do
    assert(tab.slots[slotName].selItemId == 0 and set[slotName].selItemId == 0,
      "SMOKE_REPEAT_MISMATCH: R2_MACE_READBACK")
  end
  return selected.id
end
return M
