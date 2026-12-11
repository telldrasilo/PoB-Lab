-- SPDX-License-Identifier: GPL-3.0-only
-- Fixed candidate-only smoke in the existing disposable offline research VM.
-- This does not widen the admitted versions of headless-bootstrap.lua.
local trial = os.getenv("POB2_MIGRATION_TRIAL")
assert((trial == "capture" or trial == "reimport") and not arg[1], "MIGRATION_TRIAL")
local function phase(name)
  io.stderr:write("POB_CI_PHASE ENGINE_PHASE_", name, "\n")
  io.stderr:flush()
end
phase("BOOTSTRAP")
assert(os.getenv("CI") == "true", "EXPECTED_HEADLESS_CI_MODE")
for _, path in ipairs({"first.run", "installed.cfg", "Settings.xml"}) do
  local f = io.open(path, "rb")
  if f then f:close(); error("NON_DISPOSABLE_SOURCE") end
end
io.read = function() error("UNEXPECTED_INTERACTIVE_READ") end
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
assert(APP_NAME == "Path of Building (PoE2)" and launch and launch.devMode
  and not launch.promptMsg and launch.versionNumber == "0.25.0", "MIGRATION_ENGINE")
assert(main and main.userPath == "./" and build and newBuild and loadBuildFromXML,
  "MIGRATION_BOOTSTRAP")
main.disableDevAutoSave = true
assert(latestTreeVersion == "1_0" and liveTargetVersion == "0_1", "MIGRATION_TREE")
local utf = require("lua-utf8")
assert(utf.len("\195\169x") == 2, "MIGRATION_UTF8")
local json, sha256 = require("dkjson"), require("sha2").sha256
local cases = {{"witch", "Witch", 1}, {"duelist", "Duelist", 3}, {"shadow", "Shadow", 4}}
local fields = {"Life", "EnergyShield", "Mana", "Int", "TotalDPS", "AverageDamage", "Speed", "ManaCost"}
local function refresh()
  build.configTab:BuildModList()
  build.modFlag = true
  build.buildFlag = true
  runCallback("OnFrame")
  assert(not launch.promptMsg and main.mode == "BUILD", "MIGRATION_BUILD_READY")
end
local function makeBuild(case)
  newBuild()
  local classId = assert(build.spec.tree.classNameMap[case[2]], "MIGRATION_CLASS")
  assert(classId == case[3], "MIGRATION_CLASS")
  build.spec:SelectClass(classId)
  build.spec:AddUndoState()
  build.spec:SetWindowTitleWithBuildClass()
  build.treeTab.viewer.searchStrCached = ""
  build.characterLevelAutoMode = false
  build.characterLevel = 25
  build.skillsTab:PasteSocketGroup("Spark 1/0  1\n")
  local found
  for i, group in ipairs(build.skillsTab.socketGroupList) do
    for _, gem in ipairs(group.gemList) do
      if gem.gemData and gem.gemData.grantedEffect and gem.gemData.grantedEffect.id == "SparkPlayer" then
        assert(not found, "MIGRATION_SKILL_AMBIGUOUS")
        found = i
      end
    end
  end
  build.mainSocketGroup = assert(found, "MIGRATION_SKILL_MISSING")
  local cfg = build.configTab.input
  cfg.enemyLevel = 25
  cfg.enemyIsBoss = "None"
  cfg.conditionEnemyShocked = false
  refresh()
end
local function measure(case, xml)
  local spec, tab = build.spec, build.itemsTab
  local env = assert(build.calcsTab.mainEnv, "MIGRATION_ENV")
  local player = assert(env.player, "MIGRATION_ENV")
  local out, skill = assert(player.output), assert(player.mainSkill)
  local effect = assert(skill.activeEffect.grantedEffect)
  local group = assert(build.skillsTab.socketGroupList[build.mainSocketGroup])
  local gem = assert(group.gemList[1])
  assert(env.mode == "MAIN" and build.calcsTab.mainOutput == out and not launch.promptMsg,
    "MIGRATION_ENV")
  assert(spec.treeVersion == "1_0" and build.targetVersion == "0_1"
    and spec.curClassName == case[2] and spec.curClass.integerId == case[3]
    and spec.curAscendClassId == 0 and build.characterLevel == 25 and not build.characterLevelAutoMode,
    "MIGRATION_IDENTITY")
  local paid, asc, secondary, sockets, ws1, ws2, ws3 = spec:CountAllocNodes()
  assert(paid == 0 and asc == 0 and secondary == 0 and sockets == 0
    and ws1 == 0 and ws2 == 0 and ws3 == 0, "MIGRATION_PASSIVES")
  assert(tab.activeItemSet.weaponSet == 1 and env.weaponSet == 1
    and not env.modDB:Flag(nil, "AdditionalWeaponSet"), "MIGRATION_WEAPON_SET")
  assert(effect.id == "SparkPlayer" and gem.gemData and gem.gemData.grantedEffect.id == effect.id
    and gem.level == 1 and gem.quality == 0 and gem.enabled and group.enabled,
    "MIGRATION_SKILL")
  local requirement = assert(effect.levels[1]).levelRequirement
  assert(requirement <= build.characterLevel
    and calcLib.getGemStatRequirement(requirement, gem.gemData.reqInt, false) <= out.Int,
    "MIGRATION_GEM_REQUIREMENTS")
  assert(env.enemyLevel == 25 and env.configInput.enemyIsBoss == "None"
    and not env.enemyDB:Flag(nil, "Condition:Shocked"), "MIGRATION_SCENARIO")
  local stats = {}
  for _, key in ipairs(fields) do
    local value = out[key]
    assert(type(value) == "number" and value == value and value >= 0 and value < math.huge,
      "MIGRATION_STAT_" .. key)
    stats[key] = value
  end
  assert(stats.Life > 0 and stats.Mana > 0 and stats.TotalDPS > 0
    and stats.AverageDamage > 0 and stats.Speed > 0, "MIGRATION_POSITIVE")
  -- Preserve the complete native double, not dkjson/tostring rounding.
  for _, key in ipairs(fields) do stats[key] = string.format("%.17g", stats[key]) end
  return {case=case[1], version=launch.versionNumber, tree=spec.treeVersion,
    target=build.targetVersion, className=spec.curClassName, classId=spec.curClass.integerId,
    level=build.characterLevel, mainGroup=build.mainSocketGroup,
    itemSet=tab.activeItemSetId, skillSet=build.skillsTab.activeSkillSetId,
    selectedSet=tab.activeItemSet.weaponSet, effectiveSet=env.weaponSet,
    thirdSetUnlocked=false, skillId=effect.id, enemyLevel=env.enemyLevel, boss=env.configInput.enemyIsBoss,
    xmlSha256=sha256(xml), stats=stats}
end
local function readXml(name)
  local f = assert(io.open(name, "rb"))
  local bytes = assert(f:read(1024 * 1024 + 1)); assert(f:close())
  assert(#bytes > 0 and #bytes <= 1024 * 1024, "MIGRATION_XML_LIMIT")
  return bytes
end
phase("IMPORT")
for _, case in ipairs(cases) do
  local name = "migration-" .. case[1] .. ".xml"
  local xml
  if trial == "capture" then
    makeBuild(case)
    xml = assert(build:SaveDB("migration-" .. case[1]))
    assert(#xml > 0 and #xml <= 1024 * 1024, "MIGRATION_XML_LIMIT")
    local existing = io.open(name, "rb")
    if existing then existing:close(); error("MIGRATION_OUTPUT_EXISTS") end
    local f = assert(io.open(name, "wb")); assert(f:write(xml)); assert(f:close())
  else
    xml = readXml(name)
    loadBuildFromXML(xml, "migration-" .. case[1])
  end
  local row = measure(case, xml)
  io.write("POB2_MIGRATION_1_0_CASE_V1\t", assert(json.encode(row)), "\n")
end
-- M2 fixed equipment/ordinary mode-3 fixture, separate from M1 cases.
local fixture = dofile(assert(arg[0]:match("^(.*[/\\])")) .. "migration-1_0-weapon-fixture.lua")
if trial == "capture" then
  makeBuild(cases[2])
  fixture.prepare(build, refresh)
end
for set = 1, 3 do
  local name = "migration-weapon-" .. set .. ".xml"
  local xml
  if trial == "capture" then
    fixture.select(build, set, refresh)
    xml = assert(build:SaveDB("migration-weapon-" .. set))
    assert(#xml > 0 and #xml <= 1024 * 1024, "MIGRATION_XML_LIMIT")
    local existing = io.open(name, "rb")
    if existing then existing:close(); error("MIGRATION_OUTPUT_EXISTS") end
    local f = assert(io.open(name, "wb")); assert(f:write(xml)); assert(f:close())
  else
    xml = readXml(name)
    loadBuildFromXML(xml, "migration-weapon-" .. set)
  end
  io.write("POB2_MIGRATION_1_0_WEAPON_V1\t", assert(json.encode(fixture.record(build, set, xml))), "\n")
end
phase("EVIDENCE")
