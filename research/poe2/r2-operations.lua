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
return M
