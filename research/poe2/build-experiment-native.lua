-- SPDX-License-Identifier: GPL-3.0-only
-- Internal pinned PoB2 experiment. The worker admits the bounded plan and
-- runs this module in a disposable engine. XML is kept in memory.
local M = {}
local modern = launch.versionNumber == "0.25.0"
local tree = modern and "1_0" or "0_5"
local json = require("dkjson")
local sha256 = require("sha2").sha256
local null = json.null
local function array() return setmetatable({}, { __jsontype = "array" }) end
local function object() return setmetatable({}, { __jsontype = "object" }) end
local function check(ok, reason)
  assert(ok, "EXPERIMENT_" .. reason)
  return ok
end
local function integer(n, minimum, maximum)
  return type(n) == "number" and n >= minimum and n <= maximum and n == math.floor(n)
end
local function finite(n)
  return type(n) == "number" and n == n and math.abs(n) < math.huge
end
local function label(value)
  if type(value) == "string" and #value > 0 and #value <= 100 and not value:find("%c") then
    return value
  end
end
local function children(node, name)
  local result = {}
  for _, child in ipairs(node) do
    if type(child) == "table" and child.elem == name then result[#result + 1] = child end
  end
  return result
end
local function unique(node, name, optional)
  local found = children(node, name)
  check(#found == 1 or optional and #found == 0, "XML_CONTEXT")
  return found[1]
end
local function attributes(node) return check(node and type(node.attrib) == "table" and node.attrib, "XML_CONTEXT") end
local function singleton(root, section, child, active)
  local tab = unique(root, section)
  if modern then
    local id = tonumber(attributes(tab)[active])
    local found
    for i, v in ipairs(children(tab, child)) do
      if (child == "Spec" and i or tonumber(attributes(v).id)) == id then
        check(not found, "XML_CONTEXT")
        found = v
      end
    end
    return check(found, "XML_CONTEXT"), id, tab
  end
  local set = unique(tab, child)
  local id = tonumber(attributes(set).id or (child == "Spec" and "1"))
  check(integer(id, 1, 64) and tonumber(attributes(tab)[active] or "1") == id, "XML_CONTEXT")
  return set, id, tab
end
local function parse(text)
  check(type(text) == "string" and #text > 0 and #text <= 1024 * 1024, "XML_INVALID")
  local document = common.xml.ParseXML(text)
  check(document and #document == 1 and type(document[1]) == "table"
    and document[1].elem == "PathOfBuilding2", "XML_INVALID")
  return document[1]
end
local function compose(root)
  local xml = check(common.xml.ComposeXML(root), "XML_INVALID")
  -- Keep all sections from the source, including legacy/granted group
  -- declarations. Guard the normalization of representation explicitly.
  check(common.xml.ComposeXML(parse(xml)) == xml, "XML_ROUNDTRIP")
  return xml
end
local function declarations(xml)
  local root = parse(xml)
  local skillSet, skillId, skills = singleton(root, "Skills", "SkillSet", "activeSkillSet")
  local itemSet, itemId, items = singleton(root, "Items", "ItemSet", "activeItemSet")
  local configSet, configId = singleton(root, "Config", "ConfigSet", "activeConfigSet")
  local spec, specId = singleton(root, "Tree", "Spec", "activeSpec")
  local groups = children(skillSet, "Skill")
  check((modern and attributes(items).weaponSet == attributes(itemSet).weaponSet or not modern and attributes(items).weaponSet == nil and attributes(itemSet).weaponSet == nil)
    and #children(spec, "WeaponSet3") == 0 and #children(skills, "Skill") == 0, "XML_WEAPON_FORMAT")
  for _, group in ipairs(groups) do
    local a = attributes(group)
    check((modern or a.set3 == nil) and a.active == nil and not (a.slot or ""):match("^Weapon [12] Set 3$"),
      "XML_WEAPON_FORMAT")
  end
  for _, section in ipairs({items, itemSet}) do
    for _, value in ipairs(children(section, "Slot")) do
      check(modern and attributes(value).itemId == "0" or not (attributes(value).name or ""):match("^Weapon [12] Set 3$"), "XML_WEAPON_FORMAT")
    end
  end
  check(#groups >= 1 and #groups <= 128 and attributes(spec).treeVersion == tree, "XML_CONTEXT")
  local buildSection = unique(root, "Build")
  check(attributes(buildSection).mainSkillIndex == nil
    and attributes(buildSection).characterLevelAutoMode == "false"
    and attributes(buildSection).targetVersion == "0_1", "XML_CONTEXT")
  return {root = root, build = buildSection, calcs = unique(root, "Calcs", modern), spec = spec,
    groups = groups, itemSet = itemSet, items = items, config = configSet,
    skillId = skillId, itemId = itemId, configId = configId, specId = specId}
end
local function rowByAttribute(parent, name, attribute, value)
  local found
  for _, row in ipairs(children(parent, name)) do
    if attributes(row)[attribute] == value then
      check(not found, "XML_AMBIGUOUS")
      found = row
    end
  end
  return found
end
local function input(parent, key, kind, value)
  local node = rowByAttribute(parent, "Input", "name", key)
  if not node then
    node = { elem = "Input" }
    parent[#parent + 1] = node
  end
  node.attrib = { name = key, [kind] = tostring(value) }
end
local function rawGem(group, id)
  return check(rowByAttribute(group, "Gem", "skillId", id), "GEM_IDENTITY")
end
local function sourceEffect(row, b)
  local a = attributes(row)
  local effect = check(b.data.skills[a.skillId], "GEM_IDENTITY")
  if a.gemId then
    local choices = b.data.gemsByGameId[a.gemId]
    check(choices and a.variantId and choices[a.variantId]
      and choices[a.variantId].grantedEffectId == a.skillId, "GEM_IDENTITY")
  end
  return effect
end
local function selectAction(d, action)
  local group = check(d.groups[action.sourceGroup], "SKILL_IDENTITY")
  local gem = rawGem(group, action.skillId)
  check(attributes(gem).enabled ~= "false" and attributes(group).enabled ~= "false", "SKILL_IDENTITY")
  attributes(d.build).mainSocketGroup = tostring(action.sourceGroup)
  -- MAIN and the desktop Calcs tab have independent selections on 1.0.
  if not modern then input(d.calcs, "skill_number", "number", action.sourceGroup) end
  for _, section in ipairs({d.itemSet, d.items}) do
    if modern then attributes(section).weaponSet = tostring(action.weaponSet)
    else attributes(section).useSecondWeaponSet = tostring(action.weaponSet == 2) end
  end
  if action.skillPart then
    attributes(group).skillPart = nil
    attributes(gem).skillPart = tostring(action.skillPart)
    attributes(gem).skillPartCalcs = tostring(action.skillPart)
  end
  if action.statSet then
    for _, name in ipairs({"StatSetIndex", "StatSetCalcsIndex"}) do
      local row = rowByAttribute(gem, name, "grantedEffect", action.skillId)
      if not row then
        row = { elem = name, attrib = { grantedEffect = action.skillId } }
        gem[#gem + 1] = row
      end
      attributes(row).index = tostring(action.statSet)
    end
  end
  return group
end
local function loadNative(xml)
  -- The native wrapper only clears this cache on newBuild; subsequent
  -- imports must not inherit output cached by a preceding scenario.
  if GlobalCache and GlobalCache.cachedData then wipeGlobalCache() end
  loadBuildFromXML(xml, "Build Lab experiment")
  local b = build
  check(not launch.promptMsg and main.mode == "BUILD" and b and not b.dbFileName
    and b.calcsTab.mainEnv and b.calcsTab.mainEnv.mode == "MAIN", "NATIVE_IMPORT")
  return b
end
local function sameGem(gem, raw)
  local a = attributes(raw)
  return gem.skillId == a.skillId and gem.level == tonumber(a.level)
    and (gem.quality or 0) == (tonumber(a.quality) or 0)
    and (gem.corruptLevel or 0) == (tonumber(a.corruptLevel) or 0)
    and not not gem.corrupted == (a.corrupted == "true")
    and gem.enabled == (a.enabled ~= "false")
end
local function bindGroup(b, raw)
  local expected = children(raw, "Gem")
  local a = attributes(raw)
  check(#expected >= 1 and #expected <= 32, "SKILL_IDENTITY")
  local found
  for index, group in ipairs(b.skillsTab.socketGroupList) do
    if #group.gemList == #expected and group.source == a.source
      and group.slot == a.slot and group.enabled == (a.enabled ~= "false")
      and (a.set1 == nil or group.set1 == (a.set1 == "true"))
      and (not modern or a.set3 == nil or group.set3 == (a.set3 == "true"))
      and (a.set2 == nil or group.set2 == (a.set2 == "true")) then
      local equal = true
      for i, gem in ipairs(group.gemList) do
        if not sameGem(gem, expected[i]) then equal = false; break end
      end
      if equal then
        check(not found, "SKILL_AMBIGUOUS")
        found = index
      end
    end
  end
  return check(found, "SKILL_IDENTITY")
end
local function nodeIds(text)
  local result = {}
  text = text or ""
  check(text == "" or text:match("^%d[%d,]*%d$") or text:match("^%d$"), "TREE_DECLARATIONS")
  check(not text:find(",,", 1, true), "TREE_DECLARATIONS")
  for word in text:gmatch("%d+") do
    local id = tonumber(word)
    check(integer(id, 1, 65535) and not result[id], "TREE_DECLARATIONS")
    result[id] = true
  end
  return result
end
local function declaredModes(spec)
  local ids = nodeIds(attributes(spec).nodes)
  for id in pairs(ids) do ids[id] = 0 end
  for mode = 1, 2 do
    local set = unique(spec, "WeaponSet" .. mode, true)
    if set then
      for id in pairs(nodeIds(attributes(set).nodes)) do
        check(ids[id] == 0, "TREE_DECLARATIONS")
        ids[id] = mode
      end
    end
  end
  return ids
end
local function matchModes(spec, expected)
  for id, mode in pairs(expected) do
    local node = spec.allocNodes[id]
    check(node and node.alloc and (node.allocMode or 0) == mode, "TREE_READBACK")
  end
  for id in pairs(spec.allocNodes) do check(expected[id] ~= nil, "TREE_READBACK") end
end
local function measureCounts(spec) return { spec:CountAllocNodes() } end
local function validateBudget(before, after)
  check(#before == (modern and 7 or 6) and #after == #before, "TREE_BUDGET")
  -- These edits exchange or refund one allocated point. An inherited
  -- over-budget snapshot remains inspectable without adding to its budget.
  for n = 1, #before do
    check(integer(after[n], 0, 4096) and after[n] <= before[n], "TREE_BUDGET")
  end
end
local function passive(d, b, op)
  local spec = b.spec
  local expected = declaredModes(d.spec)
  matchModes(spec, expected)
  local previous = measureCounts(spec)
  local node = spec.allocNodes[op.nodeId]
  local replacement = op.type == "replaceAscendancy" and spec.nodes[op.replacementId]
  check(node and expected[node.id] == 0 and not node.isClassStart and not node.isAscendancyStart
    and not node.isMultipleChoice and not node.isMultipleChoiceOption
    and not node.isAttribute and not node.isGrantedPassive and node.isFreeAllocate == nil
    and not node.conqueredBy and not node.containJewelSocket
    and node.type ~= "Socket" and node.type ~= "Mastery" and not spec.hashOverrides[node.id]
    and not spec.jewels[node.id] and node.depends and #node.depends == 1 and node.depends[1] == node,
    "PASSIVE_NOT_TERMINAL")
  if op.type == "replaceAscendancy" then
    check(replacement and node.ascendancyName and replacement.ascendancyName == node.ascendancyName
      and not replacement.alloc and not replacement.isAscendancyStart and not replacement.isMultipleChoice
      and not replacement.isMultipleChoiceOption and not replacement.isAttribute
      and not replacement.isGrantedPassive and replacement.isFreeAllocate == nil
      and not replacement.conqueredBy and not replacement.containJewelSocket
      and replacement.type ~= "Socket" and replacement.type ~= "Mastery", "ASCENDANCY_REPLACEMENT")
  else
    check(not node.ascendancyName, "PASSIVE_NOT_TERMINAL")
  end
  spec:DeallocNode(node)
  expected[node.id] = nil
  matchModes(spec, expected)
  if replacement then
    local path = replacement.path and spec:GetEffectiveAllocationPath(replacement)
    check(path and #path == 1 and path[1] == replacement, "ASCENDANCY_PATH")
    spec:AllocNode(replacement)
    expected[replacement.id] = 0
    matchModes(spec, expected)
  end
  validateBudget(previous, measureCounts(spec))
  local ids = {}
  for id in pairs(expected) do ids[#ids + 1] = id end
  table.sort(ids)
  attributes(d.spec).nodes = table.concat(ids, ",")
  -- Native Load uses the explicit node list. Keep its legacy URL coherent.
  local url = unique(d.spec, "URL", true)
  if url then url[1] = spec:EncodeURL("https://www.pathofexile.com/passive-skill-tree/") end
end
local elements = { cold = "Cold", fire = "Fire", lightning = "Lightning", chaos = "Chaos" }
local function itemResistance(d, b, op)
  local element = check(elements[op.element], "ITEM_RESISTANCE")
  local declaration = check(rowByAttribute(d.itemSet, "Slot", "name", op.slot), "ITEM_SLOT")
  local id = tonumber(attributes(declaration).itemId)
  local row = id and rowByAttribute(d.items, "Item", "id", tostring(id))
  local item = row and b.itemsTab.items[id]
  check(item and b.calcsTab.mainEnv.player.itemList[op.slot] == item and item.rarity == "RARE"
    and not item.variantList and not item.corrupted and not item.doubleCorrupted and not item.mutated
    and type(row[1]) == "string", "ITEM_CONTEXT")
  for index = 2, #row do check(type(row[index]) == "table", "ITEM_CONTEXT") end
  for _, set in ipairs(children(d.items, "ItemSet")) do
    for _, slot in ipairs(children(set, "Slot")) do
      check(slot == declaration or tonumber(attributes(slot).itemId) ~= id, "ITEM_SHARED")
    end
  end
  local previous = string.format("%+d%% to %s Resistance", op.from, element)
  local replacement = string.format("%+d%% to %s Resistance", op.to, element)
  local match
  for _, line in ipairs(item.explicitModLines) do
    if line.line == previous then
      local mod = line.modList[1]
      check(not match and not line.crafted and not line.custom and not line.fractured and not line.mutated
        and not line.desecrated and #line.modList == 1 and mod.name == element .. "Resist"
        and mod.type == "BASE" and mod.value == op.from and #mod == 0, "ITEM_RESISTANCE")
      match = true
    end
  end
  check(match, "ITEM_RESISTANCE")
  local pattern = previous:gsub("(%W)", "%%%1")
  local text, count = ("\n" .. row[1] .. "\n"):gsub("(\n[ \t]*)" .. pattern .. "([ \t\r]*\n)", function(left, right)
    return left .. replacement .. right
  end)
  check(count == 1, "ITEM_RESISTANCE")
  row[1] = text:sub(2, -2)
  return {id = id, slot = op.slot, element = element, value = op.to, text = replacement}
end
local function mutate(d, b, operations)
  local gemGroups, items = {}, {}
  for _, op in ipairs(operations) do
    if op.type == "toggleSupport" or op.type == "setGemLevel" then
      local group = check(d.groups[op.group], "GEM_IDENTITY")
      local gem = rawGem(group, op.skillId)
      local effect = sourceEffect(gem, b)
      check(not attributes(group).source, "GEM_GRANTED")
      if op.type == "toggleSupport" then
        if modern then check((attributes(gem).enabled ~= "false") ~= op.enabled, "SUPPORT_NO_CHANGE") end
        check(effect.support, "GEM_NOT_SUPPORT")
        attributes(gem).enabled = tostring(op.enabled)
      else
        check(not effect.support and attributes(gem).gemId
          and effect.levels and effect.levels[op.level], "GEM_LEVEL")
        if modern then
          local data = attributes(gem).gemId and b.data.gemsByGameId[attributes(gem).gemId][attributes(gem).variantId]
          check(data and op.level ~= tonumber(attributes(gem).level) and op.level >= data.Tier
            and effect.levels[op.level].levelRequirement <= b.characterLevel, "GEM_REQUIREMENTS")
        end
        attributes(gem).level = tostring(op.level)
      end
      gemGroups[op.group] = group
    elseif op.type == "removePassive" or op.type == "replaceAscendancy" then
      passive(d, b, op)
    elseif op.type == "setItemResistance" then
      items[#items + 1] = itemResistance(d, b, op)
    else
      check(false, "OPERATION")
    end
  end
  return gemGroups, items
end
local diagnostic = "PoB Lab synthetic resistance"
local function applyScenario(d, scenario)
  local config = d.config
  if scenario.leeching ~= nil then input(config, "conditionLeeching", "boolean", scenario.leeching) end
  if scenario.minionsInPresence ~= nil then
    input(config, "multiplierMinionsInPresence", "number", scenario.minionsInPresence)
  end
  if scenario.enemyPenetration then
    local typeName = check(elements[scenario.enemyPenetration.element], "SCENARIO")
    check(typeName ~= "Chaos", "SCENARIO_UNSUPPORTED_PENETRATION")
    input(config, "enemy" .. typeName .. "Pen", "number", scenario.enemyPenetration.value)
  end
  local penalties, lines = {}, {}
  for _, kind in ipairs({"resistancePenalty", "maximumResistancePenalty"}) do
    local axis = scenario[kind]
    if axis and axis.value ~= 0 then
      local typeName = check(elements[axis.element], "SCENARIO")
      local maximum = kind == "maximumResistancePenalty"
      local name = typeName .. (maximum and "ResistMax" or "Resist")
      penalties[name] = -axis.value
      lines[#lines + 1] = string.format("-%d%% to %s%s Resistance",
        axis.value, maximum and "maximum " or "", typeName)
    end
  end
  if scenario.resistancePenalty or scenario.maximumResistancePenalty then
    check(not rowByAttribute(config, "CustomModifierBlock", "title", diagnostic), "SCENARIO_COLLISION")
  end
  if #lines > 0 then
    local legacy = rowByAttribute(config, "Input", "name", "customMods")
    check(not legacy or not (attributes(legacy).string or ""):find("%S"), "SCENARIO_COLLISION")
    config[#config + 1] = {elem = "CustomModifierBlock",
      attrib = {title = diagnostic, enabled = "true"}, table.concat(lines, "\n")}
  end
  return penalties
end
local function verifyScenario(b, scenario, penalties)
  local env = b.calcsTab.mainEnv
  local native = b.configTab.input
  check(scenario.leeching == nil or native.conditionLeeching == scenario.leeching, "SCENARIO_READBACK")
  check(scenario.minionsInPresence == nil
    or native.multiplierMinionsInPresence == scenario.minionsInPresence, "SCENARIO_READBACK")
  if scenario.enemyPenetration then
    local typeName = elements[scenario.enemyPenetration.element]
    local expected = scenario.enemyPenetration.value
    check(native["enemy" .. typeName .. "Pen"] == expected
      and b.calcsTab.mainOutput[typeName .. "EnemyPen"] == expected, "SCENARIO_READBACK")
  end
  local actual = object()
  for name, mods in pairs(env.player.modDB.mods) do
    for _, mod in ipairs(mods) do
      if mod.source == "Custom:" .. diagnostic then
        check(not actual[name] and mod.type == "BASE" and finite(mod.value), "SCENARIO_READBACK")
        actual[name] = mod.value
      end
    end
  end
  for name, value in pairs(penalties) do check(actual[name] == value, "SCENARIO_READBACK") end
  return actual
end
local metricFields = {
  "AverageHit", "AverageDamage", "CombinedAvg", "CombinedDPS", "TotalDPS", "Speed", "HitChance",
  "Cooldown", "StoredUses", "PhysicalDamage", "LightningDamage", "ColdDamage", "FireDamage", "ChaosDamage",
  "Life", "Mana", "EnergyShield", "Spirit", "LifeUnreserved", "ManaUnreserved",
  "EnergyShieldUnreserved", "SpiritUnreserved", "LifeReserved", "ManaReserved", "EnergyShieldReserved",
  "SpiritReserved", "LifeCost", "ManaCost", "ESCost", "EnergyShieldCost", "SpiritCost",
  "LifePerSecondCost", "ManaPerSecondCost",
  "ESPerSecondCost", "LifeRegen", "ManaRegen", "EnergyShieldRegen", "LifeRegenRecovery", "ManaRegenRecovery",
  "EnergyShieldRegenRecovery", "NetLifeRegen", "NetManaRegen",
  "NetEnergyShieldRegen", "LifeLeech", "LifeLeechRate", "LifeLeechDuration", "LifeLeechInstances",
  "LifeLeechPerHit", "ManaLeech", "ManaLeechRate", "ManaLeechDuration",
  "EnergyShieldLeechRate", "EnergyShieldLeechDuration", "LifeOnHitRate", "ManaOnHitRate",
  "LifeOnKill", "ManaOnKill", "LifeRecoveryRateMod", "ManaRecoveryRateMod", "EnergyShieldRecoveryRateMod",
  "Armour", "Evasion", "EvadeChance", "BlockChance", "SpellBlockChance", "TotalEHP", "PhysicalDamageReduction",
  "PhysicalMaximumHitTaken", "FireMaximumHitTaken", "ColdMaximumHitTaken",
  "LightningMaximumHitTaken", "ChaosMaximumHitTaken", "WolfLimit", "TotalCompanionLife", "GloryCost",
  "ReqStr", "ReqDex", "ReqInt", "ReqLevel", "Str", "Dex", "Int", "MinionLife",
}
for _, element in ipairs({"Fire", "Cold", "Lightning", "Chaos"}) do
  for _, suffix in ipairs({"Resist", "ResistTotal", "ResistMax", "ResistOverCap", "EnemyPen"}) do
    metricFields[#metricFields + 1] = element .. suffix
  end
end
if modern then
  for _, key in ipairs({"TotalDot","TotalDotInstance","ChaosDot","Duration","TriggerRateCap","SkillTriggerRate"}) do
    metricFields[#metricFields + 1] = key
  end
end
local function metrics(output)
  local result, nonfinite = object(), array()
  for _, key in ipairs(metricFields) do
    local value = output[modern and key:match("LeechRate$") and key .. "Total" or key]
    if finite(value) then result[key] = value
    elseif value ~= nil then nonfinite[#nonfinite + 1] = key end
  end
  return result, nonfinite
end
local function supports(skill)
  local applied = array()
  for _, effect in ipairs(skill.effectList) do
    if effect.grantedEffect.support then
      local id = check(label(effect.grantedEffect.id), "SUPPORT_IDENTITY")
      applied[#applied + 1] = {id = id, level = effect.level, quality = effect.quality}
    end
  end
  table.sort(applied, function(a, c) return a.id < c.id end)
  return applied
end
local function contribution(skill, modType, name, source)
  local observed
  for _, row in ipairs(skill.skillModList:Tabulate(modType, skill.skillCfg, name)) do
    if row.mod.source == source and finite(row.value) then
      if modType == "MORE" then observed = (observed or 1) * (1 + row.value / 100)
      else observed = (observed or 0) + row.value end
    end
  end
  return observed
end
local function gemRows(group, skill)
  local result = array()
  local applied = {}
  for _, effect in ipairs(skill.effectList) do
    if effect.srcInstance then applied[effect.srcInstance] = true end
  end
  for _, g in ipairs(group.gemList) do
    local state
    local support = g.gemData and g.gemData.grantedEffect or g.grantedEffect
    if not support then state = "UNRESOLVED"
    elseif support.support then
      local effect = g.displayEffect or g
      if applied[g] then state = "APPLIED"
      elseif not g.enabled then state = "DISABLED"
      elseif effect.superseded then state = "SUPERSEDED"
      elseif effect.isSupporting and next(effect.isSupporting) then state = "OTHER_EFFECT"
      else state = "NOT_APPLIED" end
    end
    result[#result + 1] = {id = label(g.skillId), level = g.level, quality = g.quality,
      corruptLevel = g.corruptLevel or 0, corrupted = not not g.corrupted, enabled = g.enabled,
      requiredLevel = g.reqLevel, supportStatus = state}
  end
  return result
end
local costKeys = {"LifeCost", "ManaCost", "ESCost", "SpiritCost",
  "LifePerSecondCost", "ManaPerSecondCost", "ESPerSecondCost", "GloryCost"}
local function relatedSkills(env, b)
  local related = array()
  for _, skill in ipairs(env.player.activeSkillList) do
    local effect = skill.activeEffect
    local id = label(effect.grantedEffect.id)
    if id then
      local minion = skill.minion
      local output = minion and minion.output
      local limit = minion and minion.minionData and label(minion.minionData.limit)
      local group = skill.socketGroup
      local collection = {id = id, statSet = effect.statSet.index, effectiveLevel = effect.level,
        group = group and isValueInArray(b.skillsTab.socketGroupList, group) or nil,
        disabled = not not effect.statSet.skillFlags.disable, supports = supports(skill), costStatus = "MISSING"}
      -- Calcs.buildOutput already calculates these cached MAIN outputs for
      -- supported actions. Do not claim that the active weapon context was
      -- used for an action actually calculated on the other weapon set.
      local entry = GlobalCache.cachedData.MAIN[cacheSkillUUID(skill, env)]
      local perSkill = entry and entry.Env
      local calculated = perSkill and perSkill.player.mainSkill
      if calculated and calculated.activeEffect.grantedEffect.id == id
        and calculated.activeEffect.statSet.index == effect.statSet.index
        and calculated.socketGroup == group and calculated.skillPart == skill.skillPart then
        local costs = object()
        for _, key in ipairs(costKeys) do
          local value = perSkill.player.output[key]
          if finite(value) then costs[key] = value end
        end
        if next(costs) then
          collection.costStatus, collection.costs = "OBSERVED", costs
          collection.costWeaponSet = perSkill.weaponSet
        end
      end
      if output then
        collection.minion = {life = finite(output.Life) and output.Life or nil, limit = limit}
      end
      related[#related + 1] = collection
      check(#related <= 128, "OUTPUT_BOUND")
    end
  end
  return related
end
local function saved(tab, name)
  local node = { elem = name }
  tab:Save(node)
  return check(common.xml.ComposeXML(node), "NATIVE_READBACK")
end
local function configDigest(tab)
  local names, keys = {}, {}
  for key in pairs(tab.input) do keys[#keys + 1] = key end
  table.sort(keys)
  for _, key in ipairs(keys) do
    local value = tab.input[key]
    check(type(value) == "boolean" or type(value) == "string" or finite(value), "CONFIG_READBACK")
    names[#names + 1] = {key, value}
  end
  return sha256(assert(json.encode(names)) .. saved(tab, "Config"))
end
local function modifierRanges(item)
  local ranges = array()
  for _, field in ipairs({"buffModLines", "enchantModLines", "runeModLines", "implicitModLines", "explicitModLines"}) do
    local mods = item[field]
    check(type(mods) == "table" and #mods <= 256, "ITEM_READBACK")
    for index, mod in ipairs(mods) do
      if mod.range ~= nil then
        check(finite(mod.range), "ITEM_READBACK")
        ranges[#ranges + 1] = {field, index, mod.range}
      end
    end
  end
  return ranges
end
local function nativeFidelity(b, nodes, config)
  local names, inventory, slots, runes = {}, array(), array(), array()
  local itemTab = b.itemsTab
  for id in pairs(itemTab.items) do names[#names + 1] = id end
  table.sort(names)
  local total = 0
  for _, id in ipairs(names) do
    local item = itemTab.items[id]
    local bytes = item:BuildRaw()
    check(type(bytes) == "string" and #bytes <= 128 * 1024, "OUTPUT_BOUND")
    total = total + #bytes
    check(total <= 1024 * 1024, "OUTPUT_BOUND")
    inventory[#inventory + 1] = {id, sha256(bytes), item.variant or null, item.variantAlt or null,
      item.variantAlt2 or null, item.variantAlt3 or null, item.variantAlt4 or null, item.variantAlt5 or null,
      modifierRanges(item)}
  end
  names = {}
  for name in pairs(itemTab.slots) do names[#names + 1] = name end
  table.sort(names)
  local activeSet = itemTab.activeItemSet
  for _, name in ipairs(names) do
    local slot = itemTab.slots[name]
    local declared = activeSet[name]
    check(type(name) == "string" and #name <= 128 and #slots < 4096, "ITEM_READBACK")
    slots[#slots + 1] = {name, slot.selItemId or null, not not slot.active,
      declared and declared.selItemId or null, declared and not not declared.active or false}
  end
  for _, name in ipairs(itemTab.runeSlotOrder) do
    local value = activeSet[name] and activeSet[name].runeName
    check(type(name) == "string" and #name <= 128 and #runes < 4096
      and (value == nil or type(value) == "string" and #value <= 256), "ITEM_READBACK")
    runes[#runes + 1] = {name, value or null}
  end
  local private = assert(json.encode({nodes, inventory, slots, runes, config}))
  return sha256(private .. saved(b.spec, "Spec") .. saved(b.skillsTab, "Skills"))
end
local function verifyItem(b, expected)
  local item = b.calcsTab.mainEnv.player.itemList[expected.slot]
  check(item and item.id == expected.id, "ITEM_READBACK")
  local found
  for _, line in ipairs(item.explicitModLines) do
    if line.line == expected.text then
      local mod = line.modList[1]
      check(not found and #line.modList == 1 and mod.name == expected.element .. "Resist"
        and mod.type == "BASE" and mod.value == expected.value and #mod == 0, "ITEM_READBACK")
      for _, row in ipairs(b.calcsTab.mainEnv.player.modDB.mods[mod.name] or {}) do
        if row.source == mod.source and row.type == "BASE" and row.value == expected.value then
          check(not found, "ITEM_READBACK")
          found = true
        end
      end
    end
  end
  check(found, "ITEM_READBACK")
end
local publicSlots = {
  ["Weapon 1"] = true, ["Weapon 2"] = true, ["Weapon 1 Swap"] = true, ["Weapon 2 Swap"] = true,
  ["Helmet"] = true, ["Body Armour"] = true, ["Gloves"] = true, ["Boots"] = true,
  ["Amulet"] = true, ["Ring 1"] = true, ["Ring 2"] = true, ["Ring 3"] = true, ["Belt"] = true,
}
local function groupSource(group)
  local source = group.source
  if not source then return "GEM" end
  if source == "Default Attack" then return "DEFAULT_ATTACK" end
  if source:match("^Item:") then return "ITEM" end
  if source:match("^Tree:") then return "TREE" end
  return "GRANTED_OTHER"
end
local bossProfiles = {None=true, Boss=true, Pinnacle=true, Uber=true}
local function defendContext(env)
  local result = object()
  for k, element in pairs(elements) do
    local value = env.enemy.output[element .. "Resist"]
    if finite(value) then result[k] = value end
  end
  return result
end
local function observe(b, d, action, selected, scenario, penalties)
  local spec = b.spec
  check(b.itemsTab.activeItemSetId == d.itemId and b.skillsTab.activeSkillSetId == d.skillId
    and b.configTab.activeConfigSetId == d.configId and b.treeTab.activeSpec == d.specId
    and spec.treeVersion == tree, "NATIVE_CONTEXT")
  local selectedIndex = bindGroup(b, selected)
  local env, output = b.calcsTab.mainEnv, b.calcsTab.mainOutput
  local skill = check(env.player.mainSkill, "SKILL_READBACK")
  local e = skill.activeEffect
  check(b.mainSocketGroup == selectedIndex and e.grantedEffect.id == action.skillId
    and env.weaponSet == action.weaponSet
    and (modern and b.itemsTab.activeItemSet.weaponSet == action.weaponSet or
      not modern and not not b.itemsTab.activeItemSet.useSecondWeaponSet == (action.weaponSet == 2)) and not skill.disableReason
    and not e.statSet.skillFlags.disable
    and (not action.statSet or action.statSet == e.statSet.index)
    and (not action.skillPart or action.skillPart == skill.skillPart), "SKILL_READBACK")
  local modes, nodes = declaredModes(d.spec), array()
  matchModes(spec, modes)
  local ids = {}
  for id in pairs(modes) do ids[#ids + 1] = id end
  table.sort(ids)
  for _, id in ipairs(ids) do nodes[#nodes + 1] = {id = id, mode = modes[id]} end
  local actualPenalties = verifyScenario(b, scenario, penalties)
  local selectedGroup = b.skillsTab.socketGroupList[selectedIndex]
  local selectedGems = gemRows(selectedGroup, skill)
  local supportList = supports(skill)
  for _, support in ipairs(supportList) do
    local source = "Skill:" .. support.id
    support.physicalGainAs = contribution(skill, "BASE", "DamageGainAsPhysical", source)
    support.damageMoreFactor = contribution(skill, "MORE", "Damage", source)
  end
  local config = configDigest(b.configTab)
  local metricsMap, nonfinite = metrics(output)
  local minionSkillId
  if modern and action.skillId == "RaiseZombiePlayer" then
    minionSkillId, metricsMap.MinionLife, metricsMap.MinionTotalDPS = b.labZombieReadback(skill, env)
  end
  local pen = object()
  for key, value in pairs(elements) do pen[key] = b.configTab.input["enemy" .. value .. "Pen"] end
  local levelRequirement
  for _, requirement in ipairs(env.requirementsTable or {}) do
    local level
    if requirement.source == "Gem" and requirement.sourceGem then level = requirement.sourceGem.reqLevel
    elseif requirement.source == "Item" and requirement.sourceItem and requirement.sourceItem.requirements then
      level = requirement.sourceItem.requirements.level
    end
    if finite(level) then levelRequirement = math.max(levelRequirement or 0, level) end
  end
  local leeching = env.player.modDB:GetCondition("Leeching", skill.skillCfg)
  local deficits = object()
  for _, field in ipairs({"Str", "Dex", "Int"}) do
    local available, required = output[field], output["Req" .. field]
    if finite(available) and finite(required) and required > available then
      deficits[field] = required - available
    end
  end
  if finite(levelRequirement) and levelRequirement > b.characterLevel then
    deficits.Level = levelRequirement - b.characterLevel
  end
  local counts = measureCounts(spec)
  if modern then check(#counts == 7 and counts[7] == 0, "TREE_BUDGET") end
  local passiveLimit = 99 + b.maxWeaponSets + (output.ExtraPoints or 0)
  local weaponLimit = b.maxWeaponSets + (output.PassivePointsToWeaponSetPoints or 0)
  return {
    identity = {game = "poe2", level = b.characterLevel, className = spec.curClassName,
      targetVersion = b.targetVersion, autoLevel = b.characterLevelAutoMode, activeSpec = d.specId,
      treeVersion = spec.treeVersion},
    selection = {sourceGroup = action.sourceGroup, nativeGroup = selectedIndex, skillId = e.grantedEffect.id,
      weaponSet = env.weaponSet, skillPart = skill.skillPart, skillPartName = label(skill.skillPartName),
      statSet = e.statSet.index, effectiveLevel = e.level, gems = selectedGems,
      groupCount = #b.skillsTab.socketGroupList, rawGroupCount = #d.groups,
      source = groupSource(selectedGroup), slot = publicSlots[selectedGroup.slot] and selectedGroup.slot or nil,
      set1 = selectedGroup.set1, set2 = selectedGroup.set2},
    context = {minionSkillId = minionSkillId, bleedingRefresh = b.labRefreshNotModelled and "NOT_MODELLED" or nil, skillSet = d.skillId, itemSet = d.itemId, configSet = d.configId,
      leeching = b.configTab.input.conditionLeeching, minionsInPresence = b.configTab.input.multiplierMinionsInPresence,
      computedLeeching = not not leeching, enemyPenetration = pen, resistanceModifiers = actualPenalties,
      boss = bossProfiles[b.configTab.input.enemyIsBoss] and b.configTab.input.enemyIsBoss or nil, enemyLevel = env.enemyLevel,
      enemyResistance = defendContext(env), effective = env.mode_effective, buffs = env.mode_buffs,
      combat = env.mode_combat,
      presenceCount = env.player.modDB:GetMultiplier("MinionPresenceCount", skill.skillCfg),
      configDigest = config},
    metrics = metricsMap, nonfinite = nonfinite,
    requirements = {level = b.characterLevel, requiredLevel = levelRequirement,
      dex = output.Dex, str = output.Str, int = output.Int,
      requiredDex = output.ReqDex, requiredStr = output.ReqStr, requiredInt = output.ReqInt,
      deficits = deficits},
    passives = {nodes = nodes, counts = counts, budget = {passiveLimit = passiveLimit, weaponLimit = weaponLimit,
      withinNativeLimits = counts[2] <= 8 and counts[3] <= 8 and counts[5] <= weaponLimit and counts[6] <= weaponLimit
        and counts[1] - math.min(counts[5], counts[6]) <= passiveLimit}}, supports = supportList,
    related = relatedSkills(env, b), fidelity = nativeFidelity(b, nodes, config),
  }
end
function M.run(scriptDir, request, validate)
  local function checked(xml)
    local b = loadNative(xml)
    if modern then b.labRefreshNotModelled = validate(xml, b) end
    return b
  end
  local result = { scenarios = array() }
  if request.phase == "verify" then
    -- Reimport the exact emitted artifact. Re-applying the selection or
    -- condition here could repair an incorrect artifact before observation.
    check(#request.scenarios == 1 and next(request.scenarios[1]) == nil
      and #request.operations == 0 and request.exportScenario == nil, "VERIFY_PLAN")
    local d = declarations(request.xml)
    local selected = check(d.groups[request.action.sourceGroup], "SKILL_IDENTITY")
    local b = checked(request.xml)
    sourceEffect(rawGem(selected, request.action.skillId), b)
    result.scenarios[1] = observe(b, d, request.action, selected, {}, {})
    return result
  end
  check(request.phase == "capture", "WIRE_PHASE")
  for index, scenario in ipairs(request.scenarios) do
    local d = declarations(request.xml)
    local selected = selectAction(d, request.action)
    local gems, items = {}, {}
    if #request.operations > 0 then
      local original = loadNative(compose(d.root))
      sourceEffect(rawGem(selected, request.action.skillId), original)
      gems, items = mutate(d, original, request.operations)
    end
    local penalties = applyScenario(d, scenario)
    local xml = compose(d.root)
    local b = checked(xml)
    sourceEffect(rawGem(selected, request.action.skillId), b)
    for _, group in pairs(gems) do bindGroup(b, group) end
    for _, item in ipairs(items) do verifyItem(b, item) end
    if modern then
      for _, op in ipairs(request.operations) do
        if op.type == "toggleSupport" then
          local group = b.skillsTab.socketGroupList[bindGroup(b, d.groups[op.group])]
          local applied = false
          for _, effect in ipairs(b.calcsTab.mainEnv.player.mainSkill.effectList) do
            for _, g in ipairs(group.gemList) do
              if g.skillId == op.skillId and effect.srcInstance == g and not effect.superseded and effect.isSupporting
                and effect.isSupporting[b.calcsTab.mainEnv.player.mainSkill.activeEffect.srcInstance] then applied = true end
            end
          end
          check(applied == op.enabled and (not op.enabled or not (b.calcsTab.mainEnv.itemWarnings or {}).socketLimitWarning), "SUPPORT_READBACK")
        end
      end
    end
    result.scenarios[index] = observe(b, d, request.action, selected, scenario, penalties)
    if request.exportScenario == index then result.xml = xml end
  end
  return result
end
return M
