-- SPDX-License-Identifier: GPL-3.0-only
-- Fixed P0 research transaction in the existing disposable R1 executor.
-- No public dispatch, caller paths, published artifacts or persistent state.
local M = {}
local jewellery = {
  ["lapis-int"] = {"Amulet", "Lapis Amulet", "+15 to Intelligence"},
  ["sapphire-int"] = {"Ring 1", "Sapphire Ring", "+20% to Cold Resistance"},
  ["topaz-int"] = {"Ring 2", "Topaz Ring", "+20% to Lightning Resistance"},
}
local suffix = "+24 to Intelligence"

local function refresh()
  build.configTab:BuildModList()
  build.modFlag = true
  build.buildFlag = true
  runCallback("OnFrame")
  assert(not launch.promptMsg and build.calcsTab.mainOutput, "BUILD_LAB_NOT_READY")
end

local function verifyItem(key)
  local slot, baseName, implicit = unpack(assert(jewellery[key], "BUILD_LAB_ITEM_UNKNOWN"))
  local tab = build.itemsTab
  local id = tab.slots[slot].selItemId
  local item = assert(tab.items[id], "BUILD_LAB_ITEM_OFF")
  assert(tab.activeItemSet[slot].selItemId == id and item.baseName == baseName
    and item.rarity == "MAGIC" and item.itemLevel == 44
    and #item.implicitModLines == 1 and item.implicitModLines[1].line == implicit
    and #item.explicitModLines == 1 and item.explicitModLines[1].line == suffix
    and tab:IsItemValidForSlot(item, slot)
    and build.calcsTab.mainEnv.player.itemList[slot] == item,
    "BUILD_LAB_ITEM_READBACK")
  local req, out = item.requirements, build.calcsTab.mainOutput
  assert(math.max(req.level, item.base.req.level or 0) <= build.characterLevel
    and req.strMod <= out.Str and req.dexMod <= out.Dex and req.intMod <= out.Int,
    "BUILD_LAB_ITEM_REQUIREMENTS")
  local mods = new("ModList")
  mods:AddList(item.modList)
  assert(mods:Sum("BASE", nil, "Int") == (key == "lapis-int" and 39 or 24), "BUILD_LAB_ITEM_MOD")
end

local function equip(key)
  local slot, baseName, implicit = unpack(assert(jewellery[key], "BUILD_LAB_ITEM_UNKNOWN"))
  local tab = build.itemsTab
  assert(tab.slots[slot].selItemId == 0, "BUILD_LAB_SLOT_OCCUPIED")
  local item = new("Item", "Rarity: MAGIC\n" .. baseName .. " of the Philosopher\n"
    .. "Item Level: 44\nImplicits: 1\n" .. implicit .. "\n" .. suffix .. "\n")
  assert(item.baseName == baseName and tab:IsItemValidForSlot(item, slot), "BUILD_LAB_ITEM_UNSUPPORTED")
  tab:AddItem(item, true)
  tab.slots[slot]:SetSelItemId(item.id)
  tab:PopulateSlots()
end

local function verifyGems(groups, operations)
  local tab = build.skillsTab
  assert(#tab.socketGroupList == #groups, "BUILD_LAB_GROUP_COUNT")
  local out = build.calcsTab.mainOutput
  local supportInt = 0
  for index, recipe in ipairs(groups) do
    local group, gem, data, effect = operations.getGem(build, index, 1, recipe.name)
    assert(effect.id == recipe.id and gem.level == recipe.level and gem.quality == 0
      and data.Tier <= gem.level and #group.gemList == 1 + #recipe.supports
      and #recipe.supports <= 2 and group.slot == nil,
      "BUILD_LAB_GEM_READBACK")
    local requiredLevel = assert(effect.levels[gem.level]).levelRequirement
    assert(requiredLevel <= build.characterLevel, "BUILD_LAB_GEM_REQUIREMENTS")
    for _, stat in ipairs({"Str", "Dex", "Int"}) do
      assert(calcLib.getGemStatRequirement(requiredLevel, data["req" .. stat], false) <= out[stat],
        "BUILD_LAB_GEM_REQUIREMENTS")
    end
    for supportIndex, support in ipairs(recipe.supports) do
      local actual = group.gemList[1 + supportIndex]
      local effect = assert(actual.gemData and actual.gemData.grantedEffect, "BUILD_LAB_SUPPORT")
      assert(effect.support and effect.id == support.id and actual.enabled
        and actual.level == 1 and actual.quality == 0 and support.id == "SupportRapidCastingPlayer",
        "BUILD_LAB_SUPPORT")
      -- This named support is an Int support. The campaign plan uses one.
      supportInt = supportInt + 5
    end
  end
  assert(supportInt <= out.Int, "BUILD_LAB_SUPPORT_REQUIREMENTS")
  local _, _, _, _, ws1, ws2 = build.spec:CountAllocNodes()
  assert(ws1 == 0 and ws2 == 0 and not build.itemsTab.activeItemSet.useSecondWeaponSet,
    "BUILD_LAB_WEAPON_SET")
end

local scenarios = {
  {"pack", "None", false},
  {"coldBoss", "Boss", false},
  {"preparedBoss", "Boss", true},
}

local function observe(plan, candidate, observation, operations)
  local result, keys = {}, {}
  for i, scenario in ipairs(scenarios) do
    local id, boss, shocked = unpack(scenario)
    local group = assert(candidate.scenarioGroups[id])
    build.mainSocketGroup = group
    local input = build.configTab.input
    input.enemyLevel = plan.level
    input.enemyIsBoss = boss
    input.conditionEnemyShocked = shocked
    input.conditionShockEffect = shocked and 20 or nil
    local infused = id == "preparedBoss" and candidate.id == "orb-infusion"
    input.arcLightningInfused = infused
    refresh()
    local o = observation.capture(build)
    local c = o.context
    assert(c.skill.value == candidate.groups[group].name and c.effective.value == true
      and c.enemyLevel.value == plan.level and c.boss.value == boss
      and c.configuredShock.value == shocked and c.effectiveShock.value == shocked,
      "BUILD_LAB_SCENARIO_READBACK")
    local env = build.calcsTab.mainEnv
    assert(not shocked or o.stats.CurrentShock.value == 20, "BUILD_LAB_SHOCK_READBACK")
    assert((not not env.modDB:Flag(nil, "Condition:ArcLightningInfused")) == infused,
      "BUILD_LAB_INFUSION_READBACK")
    assert((o.stats.AverageDamage.value or 0) > 0 and (o.stats.Life.value or 0) > 0
      and type(o.stats.ManaCost.value) == "number"
      and o.stats.ManaCost.value <= o.stats.ManaUnreserved.value,
      "BUILD_LAB_OBSERVATION")
    local spirit = operations.observeSpirit(build)
    assert(spirit.demand == 0 and spirit.deficit == 0 and spirit.free >= 0, "BUILD_LAB_SPIRIT")
    o.lightningInfused = infused
    result[i], keys[i] = o, observation.key(o) .. "|infused=" .. tostring(infused)
  end
  if candidate.id ~= "conduit-payoff" then
    assert(result[3].stats.AverageDamage.value > result[2].stats.AverageDamage.value,
      "BUILD_LAB_CONDITIONAL_SHOCK")
  end
  return result, keys
end

local function cold(plan)
  build.mainSocketGroup = 1
  local input = build.configTab.input
  input.enemyLevel = plan.level
  input.enemyIsBoss = "Boss"
  input.conditionEnemyShocked = false
  input.conditionShockEffect = nil
  input.arcLightningInfused = false
  refresh()
end

local function buildCandidate(plan, candidate, neutral, operations)
  assert(#candidate.missing == 0, "BUILD_LAB_MISSING_COMPONENT")
  loadBuildFromXML(neutral, "build-lab-neutral")
  for _, key in ipairs(plan.equipment) do equip(key) end
  for _, recipe in ipairs(candidate.groups) do
    local lines = {recipe.name .. " " .. recipe.level .. "/0  1"}
    for _, support in ipairs(recipe.supports) do lines[#lines+1] = support.name .. " 1/0  1" end
    build.skillsTab:PasteSocketGroup(table.concat(lines, "\n") .. "\n")
  end
  cold(plan)
  operations.allocateSinglePassive(build, 4739)
end

local function readback(plan, candidate, observation, structure, operations)
  assert(build.spec.curClassName == plan.className and build.characterLevel == plan.level
    and not build.characterLevelAutoMode and build.spec.treeVersion == plan.profile.treeVersion
    and build.targetVersion == plan.profile.targetVersion and #build.treeTab.specList == 1
    and operations.singleAllocatedPassive(build) == 4739,
    "BUILD_LAB_CLASS_TREE")
  assert(#build.itemsTab.itemOrderList == #plan.equipment, "BUILD_LAB_INVENTORY")
  for _, key in ipairs(plan.equipment) do verifyItem(key) end
  verifyGems(candidate.groups, operations)
  local initial = observation.capture(build).context
  assert(initial.mainGroup.value == 1 and initial.skill.value == "Arc"
    and initial.boss.value == "Boss" and initial.enemyLevel.value == plan.level
    and not initial.effectiveShock.value and not build.configTab.input.arcLightningInfused,
    "BUILD_LAB_SAVED_SCENARIO")
  -- A gem present in the socket group can still be inapplicable. Prove that
  -- the attached support changes the Arc cast rate and restores it exactly.
  local support = build.skillsTab.socketGroupList[1].gemList[2]
  local before = build.calcsTab.mainOutput.Speed
  support.enabled = false
  build.skillsTab:ProcessSocketGroup(build.skillsTab.socketGroupList[1])
  refresh()
  local without = build.calcsTab.mainOutput.Speed
  support.enabled = true
  build.skillsTab:ProcessSocketGroup(build.skillsTab.socketGroupList[1])
  refresh()
  assert(type(before) == "number" and type(without) == "number" and before > without
    and build.calcsTab.mainOutput.Speed == before, "BUILD_LAB_SUPPORT_EFFECT")
  local measurements, keys = observe(plan, candidate, observation, operations)
  cold(plan)
  return {
    id = candidate.id, measurements = measurements,
    exact = {observation.key(observation.capture(build)),
      structure.encode(structure.capture(build)),
      structure.encode(structure.nativeIdentity(build)), unpack(keys)},
  }
end

function M.run(scriptDir, trial, read, write)
  local json = require("dkjson")
  local operations = dofile(scriptDir .. "r2-operations.lua")
  local observation = dofile(scriptDir .. "observe-build.lua")
  local structure = dofile(scriptDir .. "observe-structure.lua")
  local input = read("build-lab-plan.json")
  local plan, _, err = json.decode(input)
  assert(not err and plan.profile.engineVersion == launch.versionNumber
    and plan.briefId == "witch-campaign-boss-shock" and #plan.candidates == 3,
    "BUILD_LAB_PROFILE")
  local results = {}
  if trial == "1" then
    newBuild()
    build.spec:SelectClass(assert(build.spec.tree.classNameMap[plan.className], "BUILD_LAB_CLASS"))
    operations.setCharacterLevel(build, plan.level)
    assert(build.spec:CountAllocNodes() == 0 and #build.itemsTab.itemOrderList == 0
      and #build.skillsTab.socketGroupList == 0, "BUILD_LAB_NOT_NEUTRAL")
    local neutral = assert(build:SaveDB("build-lab-neutral"))
    for i, candidate in ipairs(plan.candidates) do
      buildCandidate(plan, candidate, neutral, operations)
      results[i] = readback(plan, candidate, observation, structure, operations)
      write("build-lab-" .. i .. ".xml", assert(build:SaveDB("build-lab-" .. candidate.id)))
    end
    -- A late missing/malformed skill must not yield an accepted transaction
    -- or change the neutral snapshot used by the next request.
    local bad = copyTable(plan.candidates[3], true)
    bad.groups[2].name = "Unknown Spell"
    local accepted = pcall(function()
      buildCandidate(plan, bad, neutral, operations)
      readback(plan, bad, observation, structure, operations)
    end)
    assert(not accepted, "BUILD_LAB_ACCEPTED_INVALID_GEM")
    loadBuildFromXML(neutral, "build-lab-neutral")
    assert(#build.skillsTab.socketGroupList == 0 and #build.itemsTab.itemOrderList == 0
      and build.spec:CountAllocNodes() == 0, "BUILD_LAB_SOURCE_CHANGED")
    write("build-lab-capture.json", json.encode(results))
  else
    local expected = assert(json.decode(read("build-lab-capture.json")))
    assert(#expected == #plan.candidates, "BUILD_LAB_REIMPORT_COUNT")
    for i, candidate in ipairs(plan.candidates) do
      loadBuildFromXML(read("build-lab-" .. i .. ".xml"), "build-lab-independent")
      results[i] = readback(plan, candidate, observation, structure, operations)
      assert(expected[i].id == candidate.id and #expected[i].exact == #results[i].exact,
        "BUILD_LAB_REIMPORT")
      for field, value in ipairs(results[i].exact) do
        assert(expected[i].exact[field] == value, "BUILD_LAB_REIMPORT_MISMATCH_" .. field)
      end
    end
  end
end
return M
