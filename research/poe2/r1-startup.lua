-- SPDX-License-Identifier: GPL-3.0-only
-- DRAFT R1 probe, not an approved runner. Execute only after separate pin
-- approval and reviewed disposable offline VM preparation. No owner XML.
-- CWD: disposable official PoB2 src; LUA_INIT: reviewed headless-compat.lua.
assert(not arg[1], "UNEXPECTED_ARGUMENT")
assert(os.getenv("CI") == "true", "EXPECTED_HEADLESS_CI_MODE")
for _, path in ipairs({"first.run", "installed.cfg", "Settings.xml"}) do
  local f = io.open(path, "rb")
  if f then f:close(); error("NON_DISPOSABLE_SOURCE") end
end
-- The stock wrapper otherwise prompts on initialization errors.
io.read = function() error("UNEXPECTED_INTERACTIVE_READ") end
dofile("HeadlessWrapper.lua")
assert(APP_NAME == "Path of Building (PoE2)", "WRONG_ENGINE")
assert(launch and launch.devMode and not launch.promptMsg, "STARTUP_FAILED")
assert(launch.versionNumber == "0.23.1", "UNREVIEWED_VERSION")
assert(main and build and newBuild and loadBuildFromXML, "BUILD_API_UNAVAILABLE")
main.disableDevAutoSave = true
local function positive(n)
  return type(n) == "number" and n > 0 and n < math.huge
end
local function measure()
  assert(not launch.promptMsg and build.targetVersion, "BUILD_NOT_READY")
  local output = assert(build.calcsTab.mainOutput)
  local player = assert(build.calcsTab.mainEnv.player)
  local effect = assert(player.mainSkill.activeEffect.grantedEffect)
  local class = assert(build.spec.curClassName)
  local tree = assert(build.spec.treeVersion)
  assert(effect.name == "Chaos Bolt", "WRONG_SKILL")
  assert(type(class) == "string" and class:match("^[A-Za-z][A-Za-z ]*$"), "INVALID_CLASS")
  assert(type(tree) == "string" and tree:match("^0_[1-5]$"), "UNKNOWN_TREE")
  assert(positive(output.Life) and positive(output.TotalDPS), "INVALID_STATS")
  return table.concat({launch.versionNumber, tree, class, effect.name,
    string.format("%.17g", output.Life), string.format("%.17g", output.TotalDPS)}, "\t")
end
newBuild()
build.skillsTab:PasteSocketGroup("Chaos Bolt 1/0  1\n")
build.mainSocketGroup = 1
runCallback("OnFrame")
local baseline = measure()
local xml = assert(build:SaveDB("synthetic-r1"))
assert(#xml <= 5 * 1024 * 1024 and xml:find("<PathOfBuilding2", 1, true), "INVALID_SYNTHETIC_XML")
loadBuildFromXML(xml, "synthetic-r1")
assert(measure() == baseline, "IN_MEMORY_IMPORT_MISMATCH")
-- This is not independent REIMPORT. A supervisor must check exit, limits,
-- exact runtime identity, separate-process repeat and source invariance.
io.write("POB2_R1_SYNTHETIC\t", baseline, "\n")
