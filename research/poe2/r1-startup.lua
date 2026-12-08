-- SPDX-License-Identifier: GPL-3.0-only
-- R1 probe using owner-approved research pins in disposable offline CI. No owner XML.
-- CWD: disposable official PoB2 src; LUA_INIT: reviewed headless-compat.lua.
-- Fixed diagnostic breadcrumbs only; no raw data is projected by the dispatcher.
-- New assertions can reuse these stable phases without changing the MCP contract.
local function phase(name)
  io.stderr:write("POB_CI_PHASE ENGINE_PHASE_", name, "\n")
  io.stderr:flush()
end
phase("BOOTSTRAP")
assert(not arg[1], "UNEXPECTED_ARGUMENT")
assert(os.getenv("CI") == "true", "EXPECTED_HEADLESS_CI_MODE")
for _, path in ipairs({"first.run", "installed.cfg", "Settings.xml"}) do
  local f = io.open(path, "rb")
  if f then f:close(); error("NON_DISPOSABLE_SOURCE") end
end
-- The stock wrapper otherwise prompts on initialization errors.
io.read = function() error("UNEXPECTED_INTERACTIVE_READ") end
-- Stock wrapper returns "" for path getters, making Main.lua userPath "/".
-- Set relative paths before Launch initializes, without editing upstream.
local originalDofile = dofile
function dofile(path, ...)
  if path == "Launch.lua" then
    GetScriptPath = function() return "." end
    GetUserPath = function() return "." end
    GetRuntimePath = function() return "../runtime" end
    GetWorkDir = function() return "." end
  end
  return originalDofile(path, ...)
end
dofile("HeadlessWrapper.lua")
dofile = originalDofile
assert(APP_NAME == "Path of Building (PoE2)", "WRONG_ENGINE")
assert(launch and launch.devMode and not launch.promptMsg, "STARTUP_FAILED")
assert(launch.versionNumber == "0.23.1", "UNREVIEWED_VERSION")
assert(main and build and newBuild and loadBuildFromXML, "BUILD_API_UNAVAILABLE")
assert(main.userPath == "./", "UNEXPECTED_USER_PATH")
main.disableDevAutoSave = true
local function positive(n)
  return type(n) == "number" and n > 0 and n < math.huge
end
local function measure(expectedSkill)
  assert(not launch.promptMsg and build.targetVersion, "BUILD_NOT_READY")
  local output = assert(build.calcsTab.mainOutput)
  local player = assert(build.calcsTab.mainEnv.player)
  local effect = assert(player.mainSkill.activeEffect.grantedEffect)
  local class = assert(build.spec.curClassName)
  local tree = assert(build.spec.treeVersion)
  assert(effect.name == (expectedSkill or "Chaos Bolt"), "WRONG_SKILL")
  assert(type(class) == "string" and class:match("^[A-Za-z][A-Za-z ]*$"), "INVALID_CLASS")
  assert(type(tree) == "string" and tree:match("^0_[1-5]$"), "UNKNOWN_TREE")
  assert(positive(output.Life) and positive(output.TotalDPS), "INVALID_STATS")
  return table.concat({launch.versionNumber, tree, class, effect.name,
    string.format("%.17g", output.Life), string.format("%.17g", output.TotalDPS)}, "\t")
end
local function emitNativeIdentity(phase)
  assert(main.mode == "BUILD" and build.targetVersion and not launch.promptMsg, "BUILD_NOT_READY")
  io.write("POB2_NATIVE_IDENTITY_", phase, "\tpoe2\t", tostring(build.characterLevel),
    "\t", build.spec.curClassName, "\t", build.targetVersion, "\t",
    tostring(build.characterLevelAutoMode), "\t", tostring(build.treeTab.activeSpec),
    "\t", build.spec.treeVersion, "\n")
end
phase("IMPORT")
local trial = os.getenv("POB2_R1_TRIAL")
assert(trial == "1" or trial == "2", "UNEXPECTED_ARGUMENT")
local transfer = "r1-synthetic.xml"
local imported, coldMutation
if trial == "2" then
  -- This file was written by trial 1 in a different process and source snapshot.
  local f = assert(io.open(transfer, "rb"))
  local prior = assert(f:read(1024 * 1024 + 1))
  assert(f:close())
  assert(#prior > 0 and #prior <= 1024 * 1024, "INVALID_SYNTHETIC_XML")
  loadBuildFromXML(prior, "synthetic-r1-independent")
  imported = measure()
  emitNativeIdentity("R1")
  -- The mutated fixture must load in this fresh engine BEFORE recreating any R2 changes.
  local m = assert(io.open("r2-synthetic.xml", "rb"))
  local mutated = assert(m:read(1024 * 1024 + 1))
  assert(m:close())
  assert(#mutated > 0 and #mutated <= 1024 * 1024, "INVALID_SYNTHETIC_XML")
  loadBuildFromXML(mutated, "synthetic-r2-cold-import")
  local measured = measure("Spark")
  local gem = assert(build.skillsTab.socketGroupList[1].gemList[1], "BUILD_NOT_READY")
  local tab = build.itemsTab
  local id = tab.slots.Amulet.selItemId
  local item = tab.items[id]
  assert(build.characterLevel == 20 and not build.characterLevelAutoMode
    and build.spec.curClassName == "Witch" and gem.level == 2 and gem.nameSpec == "Spark"
    and id == tab.activeItemSet.Amulet.selItemId and item and item.baseName == "Bloodstone Amulet",
    "SMOKE_REPEAT_MISMATCH")
  local paid, asc, secondary, sockets, ws1, ws2 = build.spec:CountAllocNodes()
  assert(paid == 1 and asc == 0 and secondary == 0 and sockets == 0
    and ws1 == 0 and ws2 == 0, "SMOKE_REPEAT_MISMATCH")
  local allocatedId
  for nodeId, node in pairs(build.spec.allocNodes) do
    if node.type ~= "ClassStart" then
      assert(not allocatedId and (node.allocMode or 0) == 0, "SMOKE_REPEAT_MISMATCH")
      allocatedId = nodeId
    end
  end
  assert(allocatedId, "SMOKE_REPEAT_MISMATCH")
  coldMutation = {measured=measured, id=id, passiveId=allocatedId}
  emitNativeIdentity("R2")
end
phase("BASELINE")
newBuild()
build.skillsTab:PasteSocketGroup("Chaos Bolt 1/0  1\n")
build.mainSocketGroup = 1
runCallback("OnFrame")
local baseline = measure()
local xml = assert(build:SaveDB("synthetic-r1"))
assert(#xml <= 5 * 1024 * 1024 and xml:find("<PathOfBuilding2", 1, true), "INVALID_SYNTHETIC_XML")
loadBuildFromXML(xml, "synthetic-r1")
assert(measure() == baseline, "IN_MEMORY_IMPORT_MISMATCH")
if trial == "1" then
  emitNativeIdentity("R1")
  assert(#xml <= 1024 * 1024, "INVALID_SYNTHETIC_XML")
  local f = assert(io.open(transfer, "wb"))
  assert(f:write(xml))
  assert(f:close())
else
  assert(imported == baseline, "INDEPENDENT_SYNTHETIC_IMPORT_MISMATCH")
end

phase("IMPORT")
-- Exercise the actual public build import route, not a parser mock.
-- Explicitly recognize the expected upstream prompt and return to LIST.
local function rejects(input, expected)
  assert(not launch.promptMsg, "BUILD_NOT_READY")
  loadBuildFromXML(input, "synthetic-r1-invalid")
  assert(type(launch.promptMsg) == "string" and launch.promptMsg:find(expected, 1, true),
    "EXPECTED_IMPORT_REJECTION")
  assert(main.mode == "LIST", "REJECTED_IMPORT_LEFT_BUILD_ACTIVE")
  launch:RunPromptFunc("ESCAPE")
  assert(not launch.promptMsg, "REJECTION_RECOVERY_FAILED")
  loadBuildFromXML(xml, "synthetic-r1-recovery")
  assert(measure() == baseline, "REJECTION_RECOVERY_FAILED")
end
rejects("<PathOfBuilding2><Build></PathOfBuilding2>", "trying to close <Build> with 'PathOfBuilding2'")
rejects("<PathOfBuilding><Build/></PathOfBuilding>", "'PathOfBuilding2' root element missing")
phase("GEM")
-- R2 first bounded operations. Keep the R1 baseline and marker unchanged.
local scriptDir = assert(arg[0]:match("^(.*[/\\])"), "R2_SCRIPT_PATH")
local operations = dofile(scriptDir .. "r2-operations.lua")
newBuild()
build.skillsTab:PasteSocketGroup("Spark 1/0  1\n")
build.mainSocketGroup = 1
runCallback("OnFrame")
local sparkBaseline = measure("Spark")
local originalLevel = build.characterLevel
local lifeBefore = build.calcsTab.mainOutput.Life
local function rejected(expected, fn)
  local before = measure("Spark")
  local level = build.characterLevel
  local _, gem = operations.getGem(build, 1, 1, "Spark")
  local gemLevel = gem.level
  local ok, err = pcall(fn)
  assert(not ok and type(err) == "string" and err:find(expected, 1, true), "R2_EXPECTED_REJECTION")
  local _, afterGem = operations.getGem(build, 1, 1, "Spark")
  assert(build.characterLevel == level and afterGem.level == gemLevel and measure("Spark") == before,
    "R2_REJECTED_MUTATION_CHANGED_BUILD")
end
rejected("R2_INVALID_LEVEL", function() operations.setCharacterLevel(build, 101) end)
assert(build.characterLevel == originalLevel and measure("Spark") == sparkBaseline)
operations.setCharacterLevel(build, 20)
assert(build.calcsTab.mainOutput.Life > lifeBefore, "R2_LEVEL_NO_EFFECT")
local dpsBefore = build.calcsTab.mainOutput.TotalDPS
rejected("R2_GEM_IDENTITY", function() operations.setGemLevel(build, 1, 1, "Chaos Bolt", 2) end)
rejected("R2_INVALID_GEM_INDEX", function() operations.setGemLevel(build, 0, 1, "Spark", 2) end)
rejected("R2_INVALID_GEM_LEVEL", function() operations.setGemLevel(build, 1, 1, "Spark", 0) end)
rejected("R2_GEM_REQUIREMENT", function() operations.setGemLevel(build, 1, 1, "Spark", 20) end)
-- The default Ranger has insufficient Int for Spark 2, even at character level 20.
-- Keep this actual negative case, then use a fresh-class fixture with sufficient Int.
assert(build.spec.curClassName == "Ranger" and build.spec:CountAllocNodes() == 0,
  "R2_UNEXPECTED_FIXTURE")
local _, _, sparkData, sparkEffect = operations.getGem(build, 1, 1, "Spark")
local reqInt = calcLib.getGemStatRequirement(sparkEffect.levels[2].levelRequirement, sparkData.reqInt, false)
assert(build.calcsTab.mainOutput.Int < reqInt, "R2_EXPECTED_LOW_INT")
rejected("R2_GEM_REQUIREMENT", function() operations.setGemLevel(build, 1, 1, "Spark", 2) end)
build.spec:SelectClass(assert(build.spec.tree.classNameMap["Witch"], "R2_CLASS_MISSING"))
build.spec:AddUndoState()
build.spec:SetWindowTitleWithBuildClass()
build.treeTab.viewer.searchStrCached = ""
build.buildFlag = true
runCallback("OnFrame")
assert(build.spec.curClassName == "Witch" and build.characterLevel == 20
  and build.calcsTab.mainOutput.Int >= reqInt, "R2_POSITIVE_FIXTURE_REQUIREMENT")
measure("Spark")
dpsBefore = build.calcsTab.mainOutput.TotalDPS
operations.setGemLevel(build, 1, 1, "Spark", 2)
assert(build.calcsTab.mainOutput.TotalDPS > dpsBefore, "R2_GEM_NO_EFFECT")
phase("EQUIPMENT")
local function equippedAmulet()
  local tab = build.itemsTab
  local id = tab.slots.Amulet.selItemId
  assert(id == tab.activeItemSet.Amulet.selItemId, "R2_ITEM_READBACK")
  return id, tab.items[id]
end
local function rejectItem(expected, fn)
  local before = measure("Spark")
  local beforeId = equippedAmulet()
  local count = #build.itemsTab.itemOrderList
  local ok, err = pcall(fn)
  assert(not ok and type(err) == "string" and err:find(expected, 1, true), "R2_EXPECTED_REJECTION")
  assert(equippedAmulet() == beforeId and #build.itemsTab.itemOrderList == count
    and measure("Spark") == before, "R2_REJECTED_MUTATION_CHANGED_BUILD")
end
rejectItem("R2_ITEM_SLOT", function() operations.equipFixtureAmulet(build, "Helmet", "Bloodstone Amulet") end)
rejectItem("R2_ITEM_REQUIREMENT", function() operations.equipFixtureAmulet(build, "Amulet", "Solar Amulet") end)
-- Source-pinned CalcDefence.lua doActorLifeManaSpirit formula. Independently
-- retain pre-equip pool terms; only the BASE term may change.
local function lifeTerms()
  local db = build.calcsTab.mainEnv.modDB
  assert(not db:Flag(nil, "ChaosInoculation") and db:Override(nil, "Life") == nil,
    "INVALID_STATS: R2_ITEM_POOL_CONTEXT")
  return {base=db:Sum("BASE", nil, "Life"), extra=db:Sum("BASE", nil, "ExtraLife"),
    total=db:Sum("BASE", nil, "LifeTotal"), inc=db:Sum("INC", nil, "Life"),
    more=db:More(nil, "Life"), conv=math.min(db:Sum("BASE", nil,
      "LifeConvertToEnergyShield", "LifeConvertToArmour", "LifeConvertToEvasion"), 100)}
end
local function poolLife(t, added)
  return math.max(round(((t.base + added) * (1 - t.conv / 100) + t.extra)
    * (1 + t.inc / 100) * t.more + t.total), 1)
end
local unequippedLife = build.calcsTab.mainOutput.Life
local beforeTerms = lifeTerms()
assert(poolLife(beforeTerms, 0) == unequippedLife, "INVALID_STATS: R2_ITEM_POOL_CONTEXT")
local expectedLife = poolLife(beforeTerms, 30)
assert(expectedLife > unequippedLife, "INVALID_STATS: R2_ITEM_POOL_CONTEXT")
local itemId = operations.equipFixtureAmulet(build, "Amulet", "Bloodstone Amulet")
local equippedId, equipped = equippedAmulet()
assert(equippedId == itemId and equipped.baseName == "Bloodstone Amulet", "R2_ITEM_READBACK")
local afterTerms = lifeTerms()
assert(build.calcsTab.mainEnv.player.itemList.Amulet == equipped, "BUILD_NOT_READY: R2_ITEM_CALC_SLOT")
assert(afterTerms.base == beforeTerms.base + 30, "INVALID_STATS: R2_ITEM_BASE_DELTA")
for _, key in ipairs({"extra", "total", "inc", "more", "conv"}) do
  assert(afterTerms[key] == beforeTerms[key], "INVALID_STATS: R2_ITEM_POOL_CONTEXT")
end
assert(build.calcsTab.mainOutput.Life == expectedLife, "INVALID_STATS: R2_ITEM_LIFE_DELTA")
rejectItem("R2_ITEM_SLOT_OCCUPIED", function() operations.equipFixtureAmulet(build, "Amulet", "Bloodstone Amulet") end)
phase("PASSIVE")
local beforePassive = measure("Spark")
local passiveDpsBefore = build.calcsTab.mainOutput.TotalDPS
local passiveId = operations.findSparkPassive(build)
assert(passiveId == 4739, "BUILD_NOT_READY: R2_PASSIVE_FIXTURE_UNAVAILABLE")
local function rejectPassive(expected, fn)
  local before = measure("Spark")
  local state = {}
  for id, node in pairs(build.spec.allocNodes) do state[id] = node.allocMode or 0 end
  local count = build.spec:CountAllocNodes()
  local ok, err = pcall(fn)
  assert(not ok and type(err) == "string" and err:find(expected, 1, true),
    "R2_EXPECTED_REJECTION")
  assert(build.spec:CountAllocNodes() == count and measure("Spark") == before,
    "R2_REJECTED_MUTATION_CHANGED_BUILD")
  for id, mode in pairs(state) do
    assert(build.spec.allocNodes[id] and (build.spec.allocNodes[id].allocMode or 0) == mode,
      "R2_REJECTED_MUTATION_CHANGED_BUILD")
  end
  for id in pairs(build.spec.allocNodes) do assert(state[id] ~= nil, "R2_REJECTED_MUTATION_CHANGED_BUILD") end
end
rejectPassive("R2_PASSIVE_ID", function() operations.allocateSinglePassive(build, 0) end)
rejectPassive("R2_PASSIVE_DEPENDENTS", function() operations.refundSinglePassive(build, passiveId) end)
local distantId
for id, node in pairs(build.spec.nodes) do
  if type(id) == "number" and id >= 1 and id <= 65535 and node.type == "Normal"
    and not node.alloc and node.path and #node.path > 1 then
    if not distantId or id < distantId then distantId = id end
  end
end
assert(distantId, "BUILD_NOT_READY: R2_PASSIVE_FIXTURE_UNAVAILABLE")
rejectPassive("R2_PASSIVE_PATH", function() operations.allocateSinglePassive(build, distantId) end)
operations.allocateSinglePassive(build, passiveId)
assert(operations.singleAllocatedPassive(build) == passiveId
  and build.calcsTab.mainOutput.TotalDPS > passiveDpsBefore, "INVALID_STATS: R2_PASSIVE_NO_EFFECT")
local allocated = measure("Spark")
rejectPassive("R2_PASSIVE_PATH", function() operations.allocateSinglePassive(build, passiveId) end)
operations.refundSinglePassive(build, passiveId)
assert(build.spec:CountAllocNodes() == 0 and measure("Spark") == beforePassive,
  "SMOKE_REPEAT_MISMATCH: R2_PASSIVE_REFUND_MISMATCH")
operations.allocateSinglePassive(build, passiveId)
assert(operations.singleAllocatedPassive(build) == passiveId and measure("Spark") == allocated,
  "SMOKE_REPEAT_MISMATCH: R2_PASSIVE_REPEAT_MISMATCH")
-- The second reviewed Witch start node is connected only through 4739
-- in this fixture. Refunding 4739 now must refuse, not prune both.
local firstOnlyDps = build.calcsTab.mainOutput.TotalDPS
operations.allocateSinglePassive(build, 18845)
assert(build.spec:CountAllocNodes() == 2 and build.spec.allocNodes[4739]
  and build.spec.allocNodes[18845] and build.calcsTab.mainOutput.TotalDPS > firstOnlyDps,
  "INVALID_STATS: R2_PASSIVE_NO_EFFECT")
rejectPassive("R2_PASSIVE_DEPENDENTS", function() operations.refundSinglePassive(build, 4739) end)
operations.refundSinglePassive(build, 18845)
assert(operations.singleAllocatedPassive(build) == passiveId and measure("Spark") == allocated,
  "SMOKE_REPEAT_MISMATCH: R2_PASSIVE_REFUND_MISMATCH")
phase("REIMPORT")
local changed = measure("Spark")
local changedXml = assert(build:SaveDB("synthetic-r2"))
assert(#changedXml <= 1024 * 1024, "INVALID_SYNTHETIC_XML")
loadBuildFromXML(changedXml, "synthetic-r2-reload")
local _, changedGem = operations.getGem(build, 1, 1, "Spark")
assert(build.characterLevel == 20 and not build.characterLevelAutoMode
  and changedGem.level == 2 and measure("Spark") == changed, "R2_MUTATION_RELOAD_MISMATCH")
local function checkMutation(expected)
  local _, gem = operations.getGem(build, 1, 1, "Spark")
  local id, item = equippedAmulet()
  assert(build.characterLevel == 20 and not build.characterLevelAutoMode
    and gem.level == 2 and id == itemId and item and item.baseName == "Bloodstone Amulet"
    and operations.singleAllocatedPassive(build) == passiveId and measure("Spark") == expected, "R2_MUTATION_RELOAD_MISMATCH")
end
checkMutation(changed)
local mutationTransfer = "r2-synthetic.xml"
if trial == "1" then
  emitNativeIdentity("R2")
  local f = assert(io.open(mutationTransfer, "wb"))
  assert(f:write(changedXml))
  assert(f:close())
else
  assert(coldMutation and coldMutation.measured == changed and coldMutation.id == itemId
    and coldMutation.passiveId == passiveId,
    "SMOKE_REPEAT_MISMATCH")
  -- Retain the previous late independent import as a regression as well.
  local f = assert(io.open(mutationTransfer, "rb"))
  local prior = assert(f:read(1024 * 1024 + 1))
  assert(f:close())
  assert(#prior > 0 and #prior <= 1024 * 1024, "INVALID_SYNTHETIC_XML")
  loadBuildFromXML(prior, "synthetic-r2-independent")
  checkMutation(changed)
end
-- Independent low-level fixture proves point-budget refusal without changing
-- the already verified equipped level20 build or using illegal level2 gems.
phase("PASSIVE")
newBuild()
build.skillsTab:PasteSocketGroup("Spark 1/0  1\n")
build.mainSocketGroup = 1
runCallback("OnFrame")
build.spec:SelectClass(assert(build.spec.tree.classNameMap["Witch"], "R2_CLASS_MISSING"))
build.spec:AddUndoState()
build.spec:SetWindowTitleWithBuildClass()
build.treeTab.viewer.searchStrCached = ""
build.buildFlag = true
runCallback("OnFrame")
operations.setCharacterLevel(build, 2)
assert(build.spec:CountAllocNodes() == 0 and build.characterLevel == 2
  and operations.findSparkPassive(build) == 4739, "BUILD_NOT_READY: R2_PASSIVE_FIXTURE_UNAVAILABLE")
local budgetBaseline = measure("Spark")
operations.allocateSinglePassive(build, 4739)
assert(operations.singleAllocatedPassive(build) == 4739, "SMOKE_REPEAT_MISMATCH: R2_PASSIVE_READBACK")
rejectPassive("R2_PASSIVE_BUDGET", function() operations.allocateSinglePassive(build, 18845) end)
operations.refundSinglePassive(build, 4739)
assert(build.spec:CountAllocNodes() == 0 and measure("Spark") == budgetBaseline,
  "SMOKE_REPEAT_MISMATCH: R2_PASSIVE_REFUND_MISMATCH")
-- Independent Spirit and weapon-set fixture; no alterations to previous
-- accepted level20 mutated XML. Keep the main skill constant across swaps.
phase("EQUIPMENT")
newBuild()
build.skillsTab:PasteSocketGroup("Spark 1/0  1\n")
build.mainSocketGroup = 1
runCallback("OnFrame")
build.spec:SelectClass(assert(build.spec.tree.classNameMap["Witch"], "R2_CLASS_MISSING"))
build.spec:AddUndoState()
build.spec:SetWindowTitleWithBuildClass()
build.treeTab.viewer.searchStrCached = ""
build.buildFlag = true
runCallback("OnFrame")
operations.setCharacterLevel(build, 30)
-- The native new-build config enables all three campaign Spirit rewards by
-- default, even at level 30. Use an explicitly pre-reward synthetic scenario.
-- No custom modifiers and no change to the original engine's defaults.
local config = build.configTab
local input = config.configSets[config.activeConfigSetId].input
local spiritRewards = {
  {"questAct 1FreythornKing In The Mists", 30},
  {"questAct 3Azak BogIgnagduk", 30},
  {"questInterlude 3Kriar VillageLythara", 40},
}
local defaultSpirit = operations.observeSpirit(build)
local beforeRewardBase = build.calcsTab.mainEnv.modDB:Sum("BASE", nil, "Spirit")
assert(defaultSpirit.demand == 0 and beforeRewardBase == 100
  and config.modList:Sum("BASE", {source="Quest"}, "Spirit") == 100,
  "BUILD_NOT_READY: R2_SPIRIT_DEFAULT_REWARDS")
for _, reward in ipairs(spiritRewards) do
  assert(input[reward[1]] == true and config.varControls[reward[1]],
    "BUILD_NOT_READY: R2_SPIRIT_DEFAULT_REWARDS")
end
for _, reward in ipairs(spiritRewards) do
  input[reward[1]] = false
  config.varControls[reward[1]].state = false
  config:AddUndoState()
  config:BuildModList()
  build.buildFlag = true
  runCallback("OnFrame")
  beforeRewardBase = beforeRewardBase - reward[2]
  assert(build.calcsTab.mainEnv.modDB:Sum("BASE", nil, "Spirit") == beforeRewardBase
    and config.modList:Sum("BASE", {source="Quest"}, "Spirit") == beforeRewardBase,
    "R2_ITEM_BASE_DELTA")
end
local emptySpirit = operations.observeSpirit(build)
assert(emptySpirit.demand == 0 and emptySpirit.total < 20
  and beforeRewardBase == 0, "BUILD_NOT_READY: R2_SPIRIT_FIXTURE")
local spiritBaseBefore = build.calcsTab.mainEnv.modDB:Sum("BASE", nil, "Spirit")
local solarId = operations.equipFixtureAmulet(build, "Amulet", "Solar Amulet")
local solar = operations.observeSpirit(build)
assert(build.calcsTab.mainEnv.modDB:Sum("BASE", nil, "Spirit") == spiritBaseBefore + 10,
  "R2_ITEM_BASE_DELTA")
assert(solar.total > emptySpirit.total and solar.demand == 0 and solar.total < 30,
  "R2_ITEM_POOL_CONTEXT")
build.skillsTab:PasteSocketGroup("Arctic Armour 1/0  1\n")
build.mainSocketGroup = 1
runCallback("OnFrame")
local group, _, _, arctic = operations.getGem(build, 2, 1, "Arctic Armour")
assert(arctic.levels[1].spiritReservationFlat == 30 and group.enabled and not group.slot,
  "BUILD_NOT_READY: R2_SPIRIT_SKILL")
local insufficient = operations.observeSpirit(build)
assert(insufficient.total == solar.total, "R2_ITEM_POOL_CONTEXT")
assert(insufficient.demand == 30, "R2_GEM_NO_EFFECT")
assert(insufficient.free < 0 and insufficient.deficit > 0, "INVALID_STATS: R2_SPIRIT_DEFICIT")
local spiritSceptreId = operations.equipFixtureSpiritSceptre(build)
local sufficient = operations.observeSpirit(build)
assert(sufficient.total == insufficient.total + 100 and sufficient.free >= 0
  and sufficient.demand >= 30, "INVALID_STATS: R2_SPIRIT_GAIN")
local function spiritKey(s)
  return table.concat({s.total,s.reserved,s.free,s.demand,s.deficit}, ":")
end
local firstSetStats = measure("Spark")
local firstSetSpirit = spiritKey(sufficient)
local ok, err = pcall(function() operations.setFixtureWeaponSet(build, 3) end)
assert(not ok and type(err) == "string" and err:find("R2_WEAPON_SET",1,true)
  and measure("Spark") == firstSetStats and spiritKey(operations.observeSpirit(build)) == firstSetSpirit
  and not build.itemsTab.activeItemSet.useSecondWeaponSet, "R2_EXPECTED_REJECTION")
operations.setFixtureWeaponSet(build, 2)
local second = operations.observeSpirit(build)
assert(spiritKey(second) == spiritKey(insufficient)
  and not build.calcsTab.mainEnv.player.itemList["Weapon 1"]
  and build.itemsTab.slots["Weapon 1"].selItemId == spiritSceptreId
  and build.itemsTab.slots.Amulet.selItemId == solarId, "SMOKE_REPEAT_MISMATCH: R2_WEAPON_READBACK")
measure("Spark")
local secondSetStats = measure("Spark")
local swapXml = assert(build:SaveDB("synthetic-weapon-set"))
assert(#swapXml > 0 and #swapXml <= 1024 * 1024, "INVALID_SYNTHETIC_XML")
loadBuildFromXML(swapXml, "synthetic-weapon-set-reload")
assert(build.itemsTab.activeItemSet.useSecondWeaponSet and measure("Spark") == secondSetStats
  and spiritKey(operations.observeSpirit(build)) == spiritKey(insufficient)
  and build.itemsTab.slots["Weapon 1"].selItemId == spiritSceptreId
  and build.itemsTab.slots.Amulet.selItemId == solarId,
  "SMOKE_REPEAT_MISMATCH: R2_WEAPON_REIMPORT")
for _, reward in ipairs(spiritRewards) do
  assert(build.configTab.configSets[build.configTab.activeConfigSetId].input[reward[1]] == false,
    "SMOKE_REPEAT_MISMATCH: R2_SPIRIT_REWARD_REIMPORT")
end
operations.setFixtureWeaponSet(build, 1)
assert(measure("Spark") == firstSetStats and spiritKey(operations.observeSpirit(build)) == firstSetSpirit
  and build.calcsTab.mainEnv.player.itemList["Weapon 1"] == build.itemsTab.items[spiritSceptreId],
  "SMOKE_REPEAT_MISMATCH: R2_WEAPON_RESTORE")
-- Independent late-campaign fixture: identical empty weapons in both sets,
-- one global connecting node, one set-exclusive damage node. Explicitly
-- assume quest point entitlement only in this synthetic level100 scenario.
phase("PASSIVE")
newBuild()
build.skillsTab:PasteSocketGroup("Spark 1/0  1\n")
build.mainSocketGroup = 1
runCallback("OnFrame")
build.spec:SelectClass(assert(build.spec.tree.classNameMap["Witch"], "R2_CLASS_MISSING"))
build.spec:AddUndoState()
build.spec:SetWindowTitleWithBuildClass()
build.treeTab.viewer.searchStrCached = ""
build.buildFlag = true
runCallback("OnFrame")
operations.setCharacterLevel(build, 100)
assert(build.maxWeaponSets >= 1 and build.spec:CountAllocNodes() == 0,
  "BUILD_NOT_READY: R2_PASSIVE_CONTEXT")
operations.allocateSinglePassive(build, 4739)
operations.setFixtureWeaponSet(build, 1)
local globalStats = measure("Spark")
local globalDps = build.calcsTab.mainOutput.TotalDPS
operations.setFixtureWeaponSet(build, 2)
assert(measure("Spark") == globalStats, "SMOKE_REPEAT_MISMATCH: R2_WEAPON_READBACK")
operations.setFixtureWeaponSet(build, 1)
rejectPassive("R2_PASSIVE_MODE", function() operations.allocateFixtureWeaponPassive(build, 18845, 0) end)
operations.allocateFixtureWeaponPassive(build, 18845, 1)
operations.verifyFixtureWeaponPassive(build, 1)
local set1Damage = measure("Spark")
assert(build.calcsTab.mainOutput.TotalDPS > globalDps, "INVALID_STATS: R2_PASSIVE_NO_EFFECT")
rejectPassive("R2_PASSIVE_DEPENDENTS", function() operations.refundFixtureWeaponPassive(build, 18845, 2) end)
rejectPassive("R2_PASSIVE_PATH", function() operations.allocateFixtureWeaponPassive(build, 18845, 2) end)
operations.setFixtureWeaponSet(build, 2, true)
assert(measure("Spark") == globalStats, "SMOKE_REPEAT_MISMATCH: R2_WEAPON_READBACK")
operations.verifyFixtureWeaponPassive(build, 1)
operations.setFixtureWeaponSet(build, 1, true)
assert(measure("Spark") == set1Damage, "SMOKE_REPEAT_MISMATCH: R2_WEAPON_RESTORE")
operations.refundFixtureWeaponPassive(build, 18845, 1)
assert(measure("Spark") == globalStats and operations.singleAllocatedPassive(build) == 4739,
  "SMOKE_REPEAT_MISMATCH: R2_PASSIVE_REFUND_MISMATCH")
operations.allocateFixtureWeaponPassive(build, 18845, 2)
operations.verifyFixtureWeaponPassive(build, 2)
assert(measure("Spark") == globalStats, "SMOKE_REPEAT_MISMATCH: R2_WEAPON_READBACK")
operations.setFixtureWeaponSet(build, 2, true)
assert(measure("Spark") == set1Damage, "SMOKE_REPEAT_MISMATCH: R2_WEAPON_READBACK")
-- Native serializer must retain set2-only membership even when set1 has no
-- exclusive nodes. Do not repair an upstream serialization defect by hand.
phase("REIMPORT")
local weaponPassiveXml = assert(build:SaveDB("synthetic-weapon-passive"))
assert(#weaponPassiveXml > 0 and #weaponPassiveXml <= 1024 * 1024, "INVALID_SYNTHETIC_XML")
loadBuildFromXML(weaponPassiveXml, "synthetic-weapon-passive-reload")
operations.verifyFixtureWeaponPassive(build, 2)
assert(build.itemsTab.activeItemSet.useSecondWeaponSet and measure("Spark") == set1Damage,
  "SMOKE_REPEAT_MISMATCH: R2_WEAPON_REIMPORT")
operations.setFixtureWeaponSet(build, 1, true)
assert(measure("Spark") == globalStats, "SMOKE_REPEAT_MISMATCH: R2_WEAPON_READBACK")
operations.refundFixtureWeaponPassive(build, 18845, 2)
assert(measure("Spark") == globalStats and operations.singleAllocatedPassive(build) == 4739,
  "SMOKE_REPEAT_MISMATCH: R2_PASSIVE_REFUND_MISMATCH")
loadBuildFromXML(xml, "synthetic-r1-restored")
assert(measure() == baseline and equippedAmulet() == 0 and build.spec:CountAllocNodes() == 0,
  "R2_BASELINE_RESTORE_FAILED")
-- The legacy receipt still reserves full REIMPORT for mutation/state parity.
-- The exact candidate now additionally requires narrow fresh-process synthetic import.
phase("EVIDENCE")
io.write("POB2_R1_SYNTHETIC\t", baseline, "\n")
