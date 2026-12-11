-- SPDX-License-Identifier: GPL-3.0-only
-- Internal ordinary-gem qualification worker. Only invoked inside a pre-staged
-- disposable v0.25.0 engine. No filenames, native commands or XML on errors.
local function insist(ok, reason)
  if not ok then error("MIGRATION_" .. reason, 0) end
  return ok
end

local function only(parent, name)
  local match
  for _, child in ipairs(parent) do
    if type(child) == "table" and child.elem == name then
      insist(not match, "MULTIPLE_" .. name:upper())
      match = child
    end
  end
  return insist(match, "MISSING_" .. name:upper())
end

local function parse(xml)
  local nodes = common.xml.ParseXML(xml)
  insist(nodes and #nodes == 1 and nodes[1].elem == "PathOfBuilding2", "XML")
  return nodes[1]
end

local cache = { PlayerStat = true, MinionStat = true, FullDPSSkill = true, Buffs = true }
local function structuralXml(root)
  -- These four Build children are cached numerical/display outputs of Save,
  -- and can change when a gem level changes. Retain every input section.
  local descriptor = only(root, "Build")
  for i = #descriptor, 1, -1 do
    if type(descriptor[i]) == "table" and cache[descriptor[i].elem] then
      table.remove(descriptor, i)
    end
  end
  return insist(common.xml.ComposeXML(root), "XML")
end

local function findAction(root, skillId)
  local descriptor = only(root, "Build").attrib
  local spec = only(only(root, "Tree"), "Spec")
  local itemSet = only(only(root, "Items"), "ItemSet")
  local skillSet = only(only(root, "Skills"), "SkillSet")
  only(only(root, "Config"), "ConfigSet")
  local selectedSet = tonumber(itemSet.attrib.weaponSet)
  insist(spec.attrib.treeVersion == "1_0" and descriptor.targetVersion == "0_1"
    and descriptor.characterLevelAutoMode == "false", "PROFILE")
  insist(selectedSet == 1 or selectedSet == 2, "THIRD_SET_UNSUPPORTED")
  for _, section in ipairs(spec) do
    insist(type(section) ~= "table" or section.elem ~= "WeaponSet3", "THIRD_SET_UNSUPPORTED")
  end
  for _, slot in ipairs(itemSet) do
    if type(slot) == "table" and slot.elem == "Slot" and
        (slot.attrib.name == "Weapon 1 Set 3" or slot.attrib.name == "Weapon 2 Set 3") then
      insist(slot.attrib.itemId == "0", "THIRD_SET_UNSUPPORTED")
    end
  end
  local index, selected = 0, nil
  for _, group in ipairs(skillSet) do
    if type(group) == "table" and group.elem == "Skill" then
      insist(not group.attrib.removed, "REMOVED_GROUP_UNSUPPORTED")
      index = index + 1
      if index == tonumber(descriptor.mainSocketGroup) then selected = group end
    end
  end
  insist(selected and selected.attrib.enabled == "true" and selected.attrib["set" .. selectedSet] == "true"
    and not selected.attrib.source, "SELECTED_GROUP")
  local target
  for _, node in ipairs(selected) do
    if type(node) == "table" and node.elem == "Gem" and node.attrib.skillId == skillId then
      insist(not target and node.attrib.enabled == "true" and node.attrib.gemId and node.attrib.variantId
        and node.attrib.corrupted ~= "true" and (tonumber(node.attrib.corruptLevel) or 0) == 0, "GEM_IDENTITY")
      target = node
    end
  end
  return insist(target, "GEM_IDENTITY"), selectedSet
end

local fields = {
  "Life","Mana","Spirit","EnergyShield","LifeUnreserved","ManaUnreserved","SpiritUnreserved",
  "EnergyShieldUnreserved","TotalDPS","AverageDamage","Speed","ManaCost","LifeCost","ESCost",
  "LifeRegen","ManaRegen","EnergyShieldRegen","TotalEHP","PhysicalMaximumHitTaken",
  "FireMaximumHitTaken","ColdMaximumHitTaken","LightningMaximumHitTaken","ChaosMaximumHitTaken",
  "FireResist","ColdResist","LightningResist","ChaosResist",
  "LifeLeechRate","ManaLeechRate","EnergyShieldLeechRate","SkillTriggerRate","TriggerRateCap",
}
local function observe(request, json, sha)
  local xml, id = request.xml, request.skillId
  insist(type(xml) == "string" and #xml <= 768 * 1024 and type(id) == "string"
    and #id <= 96 and id:match("^[A-Za-z][A-Za-z0-9_]*$"), "ARGUMENT")
  local root = parse(xml)
  local target, selectedSet = findAction(root, id)
  local sourceLevel = tonumber(target.attrib.level)
  insist(sourceLevel and sourceLevel >= 1 and sourceLevel <= 20, "GEM_LEVEL")
  local edited = request.level ~= nil
  if edited then
    local level = request.level
    insist(type(level) == "number" and level == math.floor(level) and level >= 1
      and level <= 20 and level ~= sourceLevel, "GEM_LEVEL")
    target.attrib.level = tostring(level)
    xml = insist(common.xml.ComposeXML(root), "XML")
  end
  loadBuildFromXML(xml, "PoB Lab 1.0 gem comparison")
  insist(not launch.promptMsg and main.mode == "BUILD" and not build.dbFileName, "IMPORT")
  local saved = insist(build:SaveDB("PoB Lab 1.0 gem comparison"), "SAVE")
  insist(structuralXml(parse(saved)) == structuralXml(root), "LOSSY_IMPORT")
  local native = build.calcsTab.mainEnv
  local out, active = native.player.output, native.player.mainSkill
  local gem = active and active.activeEffect.srcInstance
  local data = build.data.gemsByGameId[target.attrib.gemId]
  local exact = data and data[target.attrib.variantId]
  local group = build.skillsTab.socketGroupList[build.mainSocketGroup]
  local present = false
  for _, instance in ipairs(group and group.gemList or {}) do
    if instance == gem then present = true end
  end
  insist(present and exact and gem.gemData == exact and not exact.grantedEffect.support and
    exact.grantedEffectId == id and gem.enabled and gem.level == tonumber(target.attrib.level)
    and active.activeEffect.grantedEffect.id == id and not active.disableReason and
    not active.activeEffect.statSet.skillFlags.disable, "GEM_READBACK")
  insist(native.mode == "MAIN" and out == build.calcsTab.mainOutput and native.weaponSet == selectedSet
    and build.itemsTab.activeItemSet.weaponSet == selectedSet, "WEAPON_READBACK")
  local req = insist(exact.grantedEffect.levels[gem.level], "GEM_LEVEL").levelRequirement
  insist(type(req) == "number" and req <= build.characterLevel, "GEM_REQUIREMENTS")
  for _, attr in ipairs({"Str", "Dex", "Int"}) do
    local need = calcLib.getGemStatRequirement(req, exact["req" .. attr], false)
    insist(type(need) == "number" and type(out[attr]) == "number" and out[attr] >= need, "GEM_REQUIREMENTS")
  end
  local measured = {}
  for _, key in ipairs(fields) do
    local n = out[key]
    if type(n) == "number" and n == n and math.abs(n) < math.huge then
      measured[key] = string.format("%.17g", n)
    else
      measured[key] = json.null
    end
  end
  -- Compare the complete input across all phases, ignoring exactly the edited
  -- gem level. This includes equipment, supports, inactive slot content,
  -- passive allocations, input flags, and all scenario selections.
  target.attrib.level = "0"
  local structure = sha(structuralXml(root))
  return { version = launch.versionNumber, tree = build.spec.treeVersion, target = build.targetVersion,
    sourceSha256 = sha(request.xml), structure = structure, skillId = id, gemLevel = gem.level,
    className = build.spec.curClassName, characterLevel = build.characterLevel,
    selectedSet = selectedSet, effectiveSet = native.weaponSet,
    spec = build.treeTab.activeSpec, itemSet = build.itemsTab.activeItemSetId,
    skillSet = build.skillsTab.activeSkillSetId, configSet = build.configTab.activeConfigSetId,
    mainGroup = build.mainSocketGroup, enemyLevel = native.enemyLevel, skillPart = active.skillPart or json.null,
    boss = native.configInput.enemyIsBoss or json.null, stats = measured, xml = edited and saved or nil }
end

local scriptDir = assert(arg[0]:match("^(.*[/\\])"))
assert(loadfile(scriptDir .. "headless-bootstrap.lua"))("0.25.0")
assert(latestTreeVersion == "1_0" and liveTargetVersion == "0_1", "MIGRATION_ENGINE")
local json, sha = require("dkjson"), require("sha2").sha256
local bytes = assert(io.stdin:read(2 * 1024 * 1024 + 1))
assert(#bytes <= 2 * 1024 * 1024)
local request, pos, err = json.decode(bytes)
assert(not err and pos == #bytes + 1 and type(request) == "table")
local ok, record = pcall(observe, request, json, sha)
local envelope
if ok then envelope = {status = "OK", record = record}
else envelope = {status = "REJECTED", reason = type(record) == "string"
  and record:match("^(MIGRATION_[A-Z_]+)$") or "MIGRATION_ENGINE"} end
local encoded = assert(json.encode(envelope))
assert(#encoded < 1024 * 1024 - 128)
io.write("\nPOB2_MIGRATION_GEM_TRIAL_V1\t", encoded, "\n")
