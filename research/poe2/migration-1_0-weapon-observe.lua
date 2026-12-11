-- SPDX-License-Identifier: GPL-3.0-only
-- Candidate-only native observer. Caller is the fixed offline research probe.
-- No I/O, engine startup, dispatch or persistent changes in this module.
local M = {}
local profile = "poe2-pob2-0250-tree-10"
local slots = {"Weapon 1", "Weapon 2", "Weapon 1 Swap", "Weapon 2 Swap", "Weapon 1 Set 3", "Weapon 2 Set 3"}
local function check(value, code) assert(value, "POB2_WEAPON_OBSERVE_" .. code) end
local function array() return setmetatable({}, {__jsontype="array"}) end
local function flag(db, name) return not not db:Flag(nil, name) end
function M.capture(b)
  check(APP_NAME == "Path of Building (PoE2)" and launch.versionNumber == "0.25.0"
    and b.spec.treeVersion == "1_0" and b.targetVersion == "0_1" and not launch.promptMsg, "PROFILE")
  local spec, tab = b.spec, b.itemsTab
  local env = assert(b.calcsTab.mainEnv)
  local player = assert(env.player)
  local out = assert(player.output)
  local skill = assert(player.mainSkill)
  local group = assert(b.skillsTab.socketGroupList[b.mainSocketGroup])
  check(env.mode == "MAIN" and env.mainSocketGroup == b.mainSocketGroup and b.calcsTab.mainOutput == out
    and skill.socketGroup == group and not group.source and not group.sourceItem, "CONTEXT")
  local groupSets, conditions = {}, {}
  for set = 1, 3 do
    local value = group["set" .. set]
    check(value == nil or type(value) == "boolean", "SKILL_SET")
    groupSets[set] = value ~= false
    conditions[set] = flag(env.modDB, "Condition:WeaponSet" .. set)
  end
  local loadedSlots, effectiveItems = {}, {}
  for _, name in ipairs(slots) do
    local slot = assert(tab.slots[name])
    local saved = assert(tab.activeItemSet[name])
    check(slot.selItemId == saved.selItemId and type(slot.selItemId) == "number", "SLOT")
    loadedSlots[name] = slot.selItemId
  end
  for i = 1, 2 do
    local item = player.itemList["Weapon " .. i]
    check(not item or type(item.id) == "number", "EFFECTIVE_ITEM")
    effectiveItems[i] = item and item.id or 0
  end
  local weaponNodes, freeAscendancyNodes, ordinaryWeaponNodes = array(), array(), true
  for id, node in pairs(spec.allocNodes) do
    check(spec.nodes[id] == node and node.alloc, "PASSIVE")
    local mode = node.allocMode or 0
    if mode ~= 0 then
      check(mode == 1 or mode == 2 or mode == 3, "MODE")
      if node.ascendancyName or node.isFreeAllocate ~= nil or node.isGrantedPassive
        or node.type == "Keystone" or node.type == "Socket" or node.containJewelSocket then ordinaryWeaponNodes = false end
      weaponNodes[#weaponNodes + 1] = {id, mode}
    end
    if node.ascendancyName and node.isFreeAllocate then freeAscendancyNodes[#freeAscendancyNodes + 1] = id end
  end
  table.sort(weaponNodes, function(a,b) return a[1] < b[1] end)
  table.sort(freeAscendancyNodes)
  local paid, asc, secondary, _, ws1, ws2, ws3 = spec:CountAllocNodes()
  check(secondary == 0, "SECONDARY_ASCENDANCY")
  local manifold = spec.allocNodes[50042]
  check(not manifold or (manifold.dn == "Manifold Master" and manifold.ascendancyName == "Master at Arms"
    and (manifold.allocMode or 0) == 0), "MANIFOLD")
  return {profileId=profile,className=spec.curClassName,activeSpec=b.treeTab.activeSpec,
    itemSet=tab.activeItemSetId,skillSet=b.skillsTab.activeSkillSetId,mainGroup=b.mainSocketGroup,
    selectedSet=tab.activeItemSet.weaponSet,effectiveSet=env.weaponSet,groupSets=groupSets,conditions=conditions,
    skillEnabled=group.enabled == true,skillDisabled=not not skill.disableReason,
    additionalWeaponSet=flag(env.modDB,"AdditionalWeaponSet"),
    ascendancy=spec.curAscendClassId == 0 and "NONE" or assert(spec.curAscendClass.internalId),
    manifoldAllocated=manifold ~= nil,freeAscendancyNodes=freeAscendancyNodes,weaponNodes=weaponNodes,
    ordinaryWeaponNodes=ordinaryWeaponNodes,weaponCounts={ws1,ws2,ws3},paidPassives=paid,paidAscendancy=asc,
    baseWeaponPoints=b.maxWeaponSets,convertedWeaponPoints=out.PassivePointsToWeaponSetPoints or 0,
    loadedSlots=loadedSlots,effectiveItems=effectiveItems}
end

-- First positive native case: operate on a newly generated Duelist only.
-- This preparation deliberately leaves free masteries unallocated. A caller
-- must run it in a disposable process, save/read back XML, and cold replay.
function M.exerciseFixedUnlock(b, refresh)
  check(b.spec.curClassName == "Duelist" and b.spec.curAscendClassId == 0 and b.spec:CountAllocNodes() == 0,
    "FIXTURE_START")
  b.characterLevelAutoMode = false
  b.characterLevel = 60
  refresh()
  local before = M.capture(b)
  check(not before.additionalWeaponSet and before.selectedSet == 1 and before.effectiveSet == 1, "LOCKED")
  local spec = b.spec
  check(spec.curClass.classes[1].internalId == "Duelist1", "ASCENDANCY")
  spec:SelectAscendClass(1)
  check(spec.curAscendClass.startNodeId == 62386, "START_NODE")
  spec.allocMode = 0
  for _, pair in ipairs({{34463,"Passive Points"},{50042,"Manifold Master"}}) do
    local node = assert(spec.nodes[pair[1]])
    check(node.dn == pair[2] and node.ascendancyName == "Master at Arms", "FIXTURE_NODE")
    spec:AllocNode(node)
    check(spec.allocNodes[pair[1]] == node and node.alloc and (node.allocMode or 0) == 0, "ALLOCATE")
  end
  refresh()
  local unlocked = M.capture(b)
  check(unlocked.additionalWeaponSet and unlocked.manifoldAllocated and unlocked.paidAscendancy == 2
    and unlocked.convertedWeaponPoints == 6 and #unlocked.freeAscendancyNodes == 0, "UNLOCK")
  local group = assert(b.skillsTab.socketGroupList[b.mainSocketGroup])
  group.set1, group.set2, group.set3 = false, false, true
  refresh()
  local effective = M.capture(b)
  check(effective.selectedSet == 1 and effective.effectiveSet == 3 and effective.conditions[3], "THIRD_SET")
  return {before=before,unlocked=unlocked,effective=effective}
end
return M
