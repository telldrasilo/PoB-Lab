-- SPDX-License-Identifier: GPL-3.0-only
-- Fixed P0 research transaction in the existing disposable R1 executor.
-- No public dispatch, caller paths, published artifacts or persistent state.
local M = {}
local profilePins = {
  ["0.25.0"] = "76a451c47424c483ed5efb1e90d8ce1db524119a",
  ["0.23.1"] = "7d6f530cbdab20389ff8bc6ba97a37ac27f74e41",
  ["0.24.0"] = "473b801a0c64ab8d735f92077334e49134c4c8c5",
}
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
  local recipe = assert(jewellery[key], "BUILD_LAB_ITEM_UNKNOWN")
  local slot, baseName, implicit = unpack(recipe)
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
  if launch.versionNumber == "0.24.0" or launch.versionNumber == "0.25.0" then mods = mods:ModList() end
  local parsed = item.modList or (item.slotModList and item.slotModList[tab.slots[slot].slotNum])
  mods:AddList(assert(parsed, "BUILD_LAB_ITEM_SLOT_MODS"))
  assert(mods:Sum("BASE", nil, "Int") == (key == "lapis-int" and 39 or 24), "BUILD_LAB_ITEM_MOD")
end

local function equip(key)
  local recipe = assert(jewellery[key], "BUILD_LAB_ITEM_UNKNOWN")
  local slot, baseName, implicit = unpack(recipe)
  local tab = build.itemsTab
  assert(tab.slots[slot].selItemId == 0, "BUILD_LAB_SLOT_OCCUPIED")
  local raw = "Rarity: MAGIC\n" .. baseName .. " of the Philosopher\n"
    .. "Item Level: 44\nImplicits: 1\n" .. implicit .. "\n" .. suffix .. "\n"
  local item
  if launch.versionNumber == "0.24.0" or launch.versionNumber == "0.25.0" then
    item = new("Item"):Item(raw)
  else
    item = new("Item", raw)
  end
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
  local _, _, _, _, ws1, ws2, ws3 = build.spec:CountAllocNodes()
  assert(ws1 == 0 and ws2 == 0 and (ws3 == nil and not build.itemsTab.activeItemSet.useSecondWeaponSet or ws3 == 0 and build.itemsTab.activeItemSet.weaponSet == 1),
    "BUILD_LAB_WEAPON_SET")
end

local scenarios = {
  {"pack", "None", false},
  {"coldBoss", "Boss", false},
  {"preparedBoss", "Boss", true},
}

local function scenarioInputs(plan, boss, group, shocked, infused)
  build.mainSocketGroup = group
  local input = build.configTab.input
  input.enemyLevel = plan.level
  input.enemyIsBoss = boss
  input.conditionEnemyShocked = shocked
  input.conditionShockEffect = shocked and 30 or nil
  input.arcLightningInfused = infused
  refresh()
end

local function observe(plan, candidate, observation, operations)
  local result, keys = {}, {}
  for i, scenario in ipairs(scenarios) do
    local id, boss, shocked = unpack(scenario)
    local group = assert(candidate.scenarioGroups[id])
    local infused = id == "preparedBoss" and candidate.id == "orb-infusion"
    scenarioInputs(plan, boss, group, shocked, infused)
    local o = observation.capture(build)
    local c = o.context
    assert(c.skill.value == candidate.groups[group].name and c.effective.value == true
      and c.enemyLevel.value == plan.level and c.boss.value == boss
      and c.configuredShock.value == shocked and c.effectiveShock.value == shocked,
      "BUILD_LAB_SCENARIO_READBACK")
    local env = build.calcsTab.mainEnv
    assert(not shocked or (c.configuredShockEffect.value == 30 and o.stats.CurrentShock.value == 30),
      "BUILD_LAB_SHOCK_READBACK")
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
  scenarioInputs(plan, "Boss", 1, false, false)
end

local function campaignConfig(plan, verify)
  local input = build.configTab.input
  assert(plan.campaign.questRewards == false and plan.campaign.resistancePenalty == -30,
    "BUILD_LAB_CAMPAIGN_PROFILE")
  local function setting(key, expected)
    if verify then
      assert(input[key] == expected, "BUILD_LAB_CAMPAIGN_READBACK")
    else
      input[key] = expected
    end
  end
  setting("resistancePenalty", plan.campaign.resistancePenalty)
  for _, quest in ipairs(data.questRewards) do
    if quest.useConfig ~= false then
      local key = "quest" .. quest.Description .. quest.Area .. quest.Info
      if quest.Stat then setting(key, false)
      elseif quest.Options then setting(key, "None") end
    end
  end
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
  campaignConfig(plan, false)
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
  campaignConfig(plan, true)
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
  local control
  if candidate.groups[2] then
    scenarioInputs(plan, "Boss", 2, false, false)
    control = observation.capture(build)
    assert(control.context.skill.value == candidate.groups[2].name
      and control.context.effectiveShock.value == false
      and (control.stats.ManaCost.value or 0) > 0, "BUILD_LAB_CONTROL_CONTEXT")
    if candidate.id == "conduit-payoff" then
      assert(control.stats.AverageDamage.value * 1.3 < measurements[3].stats.AverageDamage.value,
        "BUILD_LAB_CONDUIT_PAYOFF")
    end
    keys[#keys + 1] = observation.key(control)
  end
  cold(plan)
  return {
    id = candidate.id, measurements = measurements, control = control,
    exact = {observation.key(observation.capture(build)),
      structure.encode(structure.capture(build)),
      structure.encode(structure.nativeIdentity(build)), unpack(keys)},
  }
end

local function context(scriptDir, input)
  local json = require("dkjson")
  local operations = dofile(scriptDir .. "r2-operations.lua")
  local observation = dofile(scriptDir .. "observe-build.lua")
  local structure = dofile(scriptDir .. "observe-structure.lua")
  local plan, _, err = json.decode(input)
  local pin = profilePins[launch.versionNumber]
  assert(not err and pin and plan.profile.engineSha == pin and plan.profile.engineVersion == launch.versionNumber
    and plan.briefId == "witch-campaign-boss-shock" and #plan.candidates == 3,
    "BUILD_LAB_PROFILE")
  newBuild()
  local inventory = dofile(scriptDir .. "build-lab-inventory.lua")(build)
  for family, count in pairs(inventory) do
    assert(plan.inventory[family] == count, "BUILD_LAB_INVENTORY_DRIFT_" .. family)
  end
  return json, plan, operations, observation, structure
end

function M.inspectCandidate(scriptDir, input, index, bytes)
  local _, plan, operations, observation, structure = context(scriptDir, input)
  local candidate = assert(plan.candidates[index], "BUILD_LAB_CANDIDATE_INDEX")
  loadBuildFromXML(bytes, "build-lab-independent")
  return readback(plan, candidate, observation, structure, operations)
end

function M.run(scriptDir, trial, read, write, indices)
  local json, plan, operations, observation, structure = context(scriptDir, read("build-lab-plan.json"))
  local results = {}
  if trial == "1" then
    build.spec:SelectClass(assert(build.spec.tree.classNameMap[plan.className], "BUILD_LAB_CLASS"))
    operations.setCharacterLevel(build, plan.level)
    assert(build.spec:CountAllocNodes() == 0 and #build.itemsTab.itemOrderList == 0
      and #build.skillsTab.socketGroupList == 0, "BUILD_LAB_NOT_NEUTRAL")
    local neutral = assert(build:SaveDB("build-lab-neutral"))
    indices = indices or {1, 2, 3}
    for _, i in ipairs(indices) do
      local candidate = assert(plan.candidates[i], "BUILD_LAB_CANDIDATE_INDEX")
      buildCandidate(plan, candidate, neutral, operations)
      results[#results + 1] = readback(plan, candidate, observation, structure, operations)
      write("build-lab-" .. i .. ".xml", assert(build:SaveDB("build-lab-" .. candidate.id)))
    end
    -- A late missing/malformed skill must not yield an accepted transaction
    -- or change the neutral snapshot used by the next request.
    if #indices == #plan.candidates then
      local bad = copyTable(plan.candidates[3], true)
      bad.groups[2].name = "Unknown Spell"
      local accepted = pcall(function()
        buildCandidate(plan, bad, neutral, operations)
        readback(plan, bad, observation, structure, operations)
      end)
      assert(not accepted, "BUILD_LAB_ACCEPTED_INVALID_GEM")
    end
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
