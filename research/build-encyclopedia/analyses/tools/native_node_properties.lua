-- Fixed public-data readback. This probe neither edits the build nor reruns calculations.
assert(loadfile('/project/research/poe2/headless-bootstrap.lua'))('0.24.0')
local json = require('dkjson')
local f = assert(io.open('/input/input.xml', 'rb'))
local xml = assert(f:read('*a')); f:close()
assert(#xml > 0 and #xml < 5 * 1024 * 1024)
loadBuildFromXML(xml, 'public-node-properties-probe')
assert(not launch.promptMsg and main.mode == 'BUILD', 'IMPORT_FAILED')
local env = assert(build.calcsTab.mainEnv)
assert(env.mode == 'MAIN', 'EXPECTED_MAIN_ENV')
local skill = assert(env.player.mainSkill)
local cfg = assert(skill.skillCfg)
local output = assert(build.calcsTab.mainOutput)

-- Only data is serialized: no object identity, functions, metatables or recursive references.
local function clean(value, seen, depth)
  local kind = type(value)
  if kind == 'nil' then return json.null end
  if kind == 'number' then
    if value == value and value ~= math.huge and value ~= -math.huge then return value end
    return { omittedType = 'nonfinite', value = tostring(value) }
  end
  if kind == 'boolean' or kind == 'string' then return value end
  if kind == 'cdata' then return tonumber(value) or { omittedType = 'cdata' } end
  if kind ~= 'table' then return { omittedType = kind } end
  seen, depth = seen or {}, depth or 0
  if seen[value] or depth >= 12 then return { omittedType = 'recursive-or-deep-table' } end
  seen[value] = true
  local result, length, array = {}, #value, true
  for key in pairs(value) do
    if type(key) ~= 'number' or key < 1 or key > length or key % 1 ~= 0 then array = false end
  end
  if array then
    for i = 1, length do result[i] = clean(value[i], seen, depth + 1) end
  else
    for key, item in pairs(value) do result[tostring(key)] = clean(item, seen, depth + 1) end
  end
  seen[value] = nil
  return result
end

local function stableKey(value)
  if type(value) ~= 'table' then return type(value) .. ':' .. tostring(value) end
  local keys, parts = {}, {}
  for key in pairs(value) do keys[#keys + 1] = key end
  table.sort(keys, function(a, b) return tostring(a) < tostring(b) end)
  for _, key in ipairs(keys) do parts[#parts + 1] = stableKey(key) .. '=' .. stableKey(value[key]) end
  return '{' .. table.concat(parts, ';') .. '}'
end

local function sortRows(rows)
  table.sort(rows, function(a, b) return stableKey(a) < stableKey(b) end)
  return rows
end

local function modData(mod)
  local tags = {}
  for i, tag in ipairs(mod) do tags[i] = clean(tag) end
  return {
    name = mod.name, type = mod.type, value = clean(mod.value), source = mod.source,
    flags = clean(mod.flags), keywordFlags = clean(mod.keywordFlags),
    parsedLine = mod.parsedLine, tags = tags, converted = mod.converted,
  }
end

local function modListData(list)
  local result = {}
  for _, mod in ipairs(list or {}) do result[#result + 1] = modData(mod) end
  return sortRows(result)
end

local function nodeIds(list, allocatedOnly)
  local ids, seen = {}, {}
  for key, node in pairs(list or {}) do
    local id = type(node) == 'table' and node.id or type(node) == 'number' and node or tonumber(key)
    if id and not seen[id] and (not allocatedOnly or env.allocNodes[id]) then
      ids[#ids + 1], seen[id] = id, true
    end
  end
  table.sort(ids)
  return ids
end

local wanted = {
  [49984] = true, [52191] = true, [61834] = true, [60764] = true,
  [11184] = true, [26178] = true, [62152] = true,
}
local radiusJewels = {}
for index, rad in ipairs(env.radiusJewelList or {}) do
  if rad.nodeId == 61834 then
    for id in pairs(rad.nodes or {}) do if env.allocNodes[id] then wanted[id] = true end end
  end
  local item = rad.item
  local membership = {}
  for _, id in ipairs({49984, 52191, 61834, 60764}) do membership[tostring(id)] = not not rad.nodes[id] end
  radiusJewels[#radiusJewels + 1] = {
    index = index, socketNodeId = rad.nodeId, itemId = build.spec.jewels[rad.nodeId],
    socketAllocated = not not env.allocNodes[rad.nodeId], type = rad.type,
    itemName = item.name, itemTitle = item.title, itemBaseName = item.baseName,
    itemRaw = item.raw, itemModSource = item.modSource,
    itemRadiusIndex = item.jewelRadiusIndex,
    specRadiusIndex = build.spec:GetJewelRadiusIndex(item),
    functionCount = item.jewelData and #(item.jewelData.funcList or {}) or 0,
    limitDisabled = item.jewelData and not not item.jewelData.limitDisabled or false,
    jewelHash = rad.jewelHash, effectScale = rad.effectScale,
    targetMembership = membership, allocatedCoveredNodes = nodeIds(rad.nodes, true),
  }
end

local nodeProperties = {}
local wantedIds = {}
for id in pairs(wanted) do wantedIds[#wantedIds + 1] = id end
table.sort(wantedIds)
for _, id in ipairs(wantedIds) do
  local node = assert(env.spec.nodes[id], 'MISSING_REQUESTED_NODE_' .. id)
  local evaluated = {}
  for _, mod in ipairs(node.finalModList or {}) do
    local row = modData(mod)
    row.matchesSelectedSkillFlags = AND64(cfg.flags or 0, mod.flags or 0) == (mod.flags or 0)
    row.matchesSelectedSkillKeywords = MatchKeywordFlags(cfg.keywordFlags or 0, mod.keywordFlags or 0)
    local ok, value = pcall(skill.skillModList.EvalMod, skill.skillModList, mod, cfg)
    row.conditionEvaluation = ok and clean(value) or { error = tostring(value) }
    evaluated[#evaluated + 1] = row
  end
  nodeProperties[#nodeProperties + 1] = {
    id = id, name = node.name, type = node.type, allocMode = node.allocMode,
    allocatedInSpec = not not build.spec.allocNodes[id],
    allocatedInCalculation = not not env.allocNodes[id],
    grantedInCalculation = not not env.grantedPassives[id],
    isGrantedPassive = not not node.isGrantedPassive, isFreeAllocate = not not node.isFreeAllocate,
    linkedNodes = nodeIds(node.linked), allocatedLinkedNodes = nodeIds(node.linked, true),
    depends = nodeIds(node.depends), intuitiveLeapLikesAffecting = nodeIds(node.intuitiveLeapLikesAffecting),
    nativeDescriptions = clean(node.sd), rawModList = modListData(node.modList),
    finalModListAvailable = node.finalModList ~= nil, finalModList = modListData(node.finalModList),
    finalModEvaluationForSelectedSkill = sortRows(evaluated),
  }
end

-- Read the real store chain. A source tag identifies a jewel socket, not the affected node.
local targetSources = {
  ['Tree:49984'] = true, ['Tree:52191'] = true, ['Tree:61834'] = true, ['Tree:60764'] = true,
  ['Skill:SupportRageforgedPlayer'] = true, ['Skill:SupportRageforgedPlayerTwo'] = true,
}
local function sourceMods(store)
  local result, seenStores, seenMods = {}, {}, {}
  while store and not seenStores[store] do
    seenStores[store] = true
    local function take(mod)
      if not seenMods[mod] and targetSources[mod.source] then
        seenMods[mod] = true; result[#result + 1] = modData(mod)
      end
    end
    if store.mods then
      for _, bucket in pairs(store.mods) do for _, mod in ipairs(bucket) do take(mod) end end
    else
      for _, mod in ipairs(store) do take(mod) end
    end
    store = store.parent
  end
  return sortRows(result)
end

local appliedEffects, rageforgedDefinitions = {}, {}
for _, effect in ipairs(skill.effectList or {}) do
  local granted = effect.grantedEffect
  appliedEffects[#appliedEffects + 1] = {
    id = granted.id, name = granted.name, support = not not granted.support,
    level = effect.level, quality = effect.quality,
  }
  if granted.id == 'SupportRageforgedPlayer' or granted.id == 'SupportRageforgedPlayerTwo' then
    for setIndex, set in ipairs(granted.statSets or {}) do
      local constants = {}
      for _, stat in ipairs(set.constantStats or {}) do
        local mapping = set.statMap and set.statMap[stat[1]]
        constants[#constants + 1] = {
          stat = stat[1], value = stat[2], mapped = mapping ~= nil,
          mappedMods = modListData(mapping),
        }
      end
      rageforgedDefinitions[#rageforgedDefinitions + 1] = {
        id = granted.id, name = granted.name, statSetIndex = setIndex, constants = constants,
      }
    end
  end
end

local selectedGroup = build.skillsTab.socketGroupList[build.mainSocketGroup]
local groupGems = {}
for _, gem in ipairs(selectedGroup.gemList or {}) do
  groupGems[#groupGems + 1] = {
    nameSpec = gem.nameSpec, skillId = gem.skillId, gemId = gem.gemId,
    level = gem.level, quality = gem.quality, enabled = gem.enabled,
  }
end
local nodes = {}
for id, node in pairs(build.spec.allocNodes) do
  nodes[#nodes + 1] = {
    id = id, name = node.name, allocMode = node.allocMode,
    isGrantedPassive = not not node.isGrantedPassive, isFreeAllocate = not not node.isFreeAllocate,
  }
end
table.sort(nodes, function(a, b) return a.id < b.id end)
local values, nonfinite = {}, {}
for key, value in pairs(output) do
  if type(value) == 'number' then
    if value == value and value ~= math.huge and value ~= -math.huge then values[key] = value
    else nonfinite[key] = tostring(value) end
  elseif type(value) == 'boolean' or type(value) == 'string' then values[key] = value end
end

local result = {
  schemaVersion = 1, engineVersion = launch.versionNumber, targetVersion = build.targetVersion,
  level = build.characterLevel, mainSocketGroup = build.mainSocketGroup,
  skillName = skill.activeEffect.grantedEffect.name,
  beenHitRecently = not not env.player.modDB:Flag(nil, 'Condition:BeenHitRecently'),
  context = {
    mode = env.mode, weaponSet = env.weaponSet, skillPart = skill.skillPart,
    skillPartName = skill.skillPartName, skillFlags = clean(skill.skillFlags),
    disableReason = skill.disableReason, skillCfgFlags = clean(cfg.flags),
    skillCfgKeywordFlags = clean(cfg.keywordFlags), skillConditions = clean(cfg.skillCond),
    selectedGroupGems = groupGems, calculationAllocatedNodeIds = nodeIds(env.allocNodes),
    grantedPassiveNodeIds = nodeIds(env.grantedPassives),
  },
  nodes = nodes, nodeProperties = nodeProperties, radiusJewels = radiusJewels,
  playerStoreTargetSourceMods = sourceMods(env.player.modDB),
  selectedSkillStoreTargetSourceMods = sourceMods(skill.skillModList),
  skillDiagnostics = {
    appliedEffects = appliedEffects, rageforgedDefinitions = rageforgedDefinitions,
    consumesRageSkillType = not not skill.skillTypes[SkillType.ConsumesRage],
    rageCostBase = skill.skillModList:Sum('BASE', cfg, 'RageCostBase'),
    rageCostFlat = skill.skillModList:Sum('BASE', cfg, 'RageCost'),
    rageCostNoMult = skill.skillModList:Sum('BASE', cfg, 'RageCostNoMult'),
  },
  values = values, nonfinite = nonfinite,
  qualifications = {
    rawModList = 'Post-import node.modList before radius additions; not an untouched source-tree definition.',
    finalModList = 'Computed MAIN properties can also exist for unallocated nearby nodes. Only allocatedInCalculation nodes contribute.',
    conditionEvaluation = 'Condition evaluation and flag matching are separate. Neither alone proves contribution to every damage component.',
    source = 'Added radius modifiers use the socket source Tree:61834, not the affected node ID.',
  },
}
io.write('ENCYCLOPEDIA_NODE_PROPERTIES_V1\t', assert(json.encode(result)), '\n')
