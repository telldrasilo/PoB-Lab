-- Read-only probe for fixed resource and threat research experiments.
assert(loadfile('/project/research/poe2/headless-bootstrap.lua'))('0.24.0')
local json = require('dkjson')
local f = assert(io.open('/input/input.xml', 'rb'))
local xml = assert(f:read('*a')); f:close()
assert(#xml > 0 and #xml < 5 * 1024 * 1024)
loadBuildFromXML(xml, 'public-progression-probe')
assert(not launch.promptMsg and main.mode == 'BUILD', 'IMPORT_FAILED')
local env = assert(build.calcsTab.mainEnv)
local skill = assert(env.player.mainSkill)
local cfg = assert(skill.skillCfg)
assert(env.mode == 'MAIN')
local effect = skill.activeEffect.grantedEffect
assert(effect.id == 'ShieldWallPlayer' or effect.id == 'OilBarragePlayer' or effect.id == 'LeapSlamPlayer' or effect.id == 'WyvernRendPlayer' or effect.id == 'LightningWarpPlayer')

local function clean(value, seen, depth)
  local kind = type(value)
  if kind == 'nil' then return json.null end
  if kind == 'number' then
    if value == value and value ~= math.huge and value ~= -math.huge then return value end
    return {omittedType='nonfinite', value=tostring(value)}
  end
  if kind == 'boolean' or kind == 'string' then return value end
  if kind == 'cdata' then return tonumber(value) or {omittedType='cdata'} end
  if kind ~= 'table' then return {omittedType=kind} end
  seen, depth = seen or {}, depth or 0
  if seen[value] or depth >= 10 then return {omittedType='recursive-or-deep-table'} end
  seen[value] = true
  local result = {}
  for key, v in pairs(value) do result[key] = clean(v, seen, depth + 1) end
  seen[value] = nil
  return result
end
local function stableKey(value)
  if type(value) ~= 'table' then return type(value)..':'..tostring(value) end
  local keys, parts = {}, {}
  for key in pairs(value) do keys[#keys + 1] = key end
  table.sort(keys, function(a,b) return tostring(a) < tostring(b) end)
  for _, key in ipairs(keys) do parts[#parts + 1] = stableKey(key)..'='..stableKey(value[key]) end
  return '{'..table.concat(parts, ';')..'}'
end
local function sortRows(rows)
  table.sort(rows, function(a,b) return stableKey(a) < stableKey(b) end)
  return rows
end
local function modData(mod)
  local tags = {}
  for i, tag in ipairs(mod) do tags[i] = clean(tag) end
  return {name=mod.name, type=mod.type, value=clean(mod.value), source=mod.source,
    flags=clean(mod.flags), keywordFlags=clean(mod.keywordFlags), tags=tags}
end
local function ids(list)
  local out = {}
  for id in pairs(list or {}) do out[#out + 1] = id end
  table.sort(out)
  return out
end
local targetSources = {
  ['Tree:9988']=true, ['Tree:60913']=true, ['Tree:61039']=true, ['Tree:57959']=true,
  ['Tree:9997']=true, ['Tree:38601']=true, ['Tree:6935']=true, ['Tree:59720']=true,
  ['Tree:51749']=true, ['Tree:39083']=true, ['Tree:46060']=true,
  ['Skill:SupportAtaluiBloodlettingPlayer']=true, ['Skill:SupportLifeLeechPlayerThree']=true,
  ['Skill:SupportZerphisLegacyPlayer']=true, ['Skill:SupportImmolatePlayer']=true,
  ['Skill:SupportMinionPactPlayer']=true, ['Custom:Cold resistance stress']=true, ['Config']=true,
  ['Skill:SupportBrutalityPlayerThree']=true, ['Skill:SupportPoisonPlayerThree']=true,
  ['Skill:SupportBleedPlayerThree']=true, ['Skill:SupportArmourBreakPlayerThree']=true,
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
local function scalarOutputs(input)
  local values, nonfinite = {}, {}
  for key, value in pairs(input or {}) do
    if type(value) == 'number' then
      if value == value and value ~= math.huge and value ~= -math.huge then values[key] = value
      else nonfinite[key] = tostring(value) end
    elseif type(value) == 'boolean' or type(value) == 'string' then values[key] = value end
  end
  return values, nonfinite
end
local values, nonfinite = scalarOutputs(build.calcsTab.mainOutput)
local handOutputs = {}
for _, hand in ipairs({'MainHand','OffHand'}) do
  if build.calcsTab.mainOutput[hand] then
    local handValues, handNonfinite = scalarOutputs(build.calcsTab.mainOutput[hand])
    handOutputs[hand] = {values=handValues, nonfinite=handNonfinite}
  end
end
local requestedFields = {'Life','Mana','SpiritUnreserved','Armour','Evasion','CombinedDPS',
  'FireResistTotal','ColdResistTotal','LightningResistTotal','FireMaximumHitTaken',
  'ColdMaximumHitTaken','LightningMaximumHitTaken','LifeCost','ManaCost',
  'LifePerSecondCost','ManaPerSecondCost','LifeLeechRate','LifeLeechDuration','ManaOnHitRate',
  'WolfLimit','TotalCompanionLife','GloryCost','AverageHit','AverageDamage','CombinedAvg'}
local missing = {}
for _, key in ipairs(requestedFields) do
  if values[key] == nil and nonfinite[key] == nil then missing[#missing + 1] = key end
end
local nodes = {}
for id, node in pairs(build.spec.allocNodes) do
  nodes[#nodes + 1] = {id=id, name=node.name, allocMode=node.allocMode,
    isGrantedPassive=not not node.isGrantedPassive, isFreeAllocate=not not node.isFreeAllocate}
end
table.sort(nodes, function(a,b) return a.id < b.id end)
local applied, gems, items, groups = {}, {}, {}, {}
for _, e in ipairs(skill.effectList or {}) do
  applied[#applied + 1] = {id=e.grantedEffect.id, name=e.grantedEffect.name,
    level=e.level, quality=e.quality, support=not not e.grantedEffect.support}
end
for _, gem in ipairs(build.skillsTab.socketGroupList[build.mainSocketGroup].gemList) do
  gems[#gems + 1] = {skillId=gem.skillId, nameSpec=gem.nameSpec, enabled=gem.enabled,
    level=gem.level, quality=gem.quality, corruptLevel=gem.corruptLevel or 0, corrupted=not not gem.corrupted}
end
for index, group in ipairs(build.skillsTab.socketGroupList) do
  local contents = {}
  for _, gem in ipairs(group.gemList or {}) do
    contents[#contents + 1] = {skillId=gem.skillId, level=gem.level, quality=gem.quality, enabled=gem.enabled}
  end
  groups[#groups + 1] = {index=index, source=group.source, slot=group.slot,
    enabled=group.enabled, set1=group.set1, set2=group.set2, gems=contents}
end
for _, slot in ipairs({'Weapon 1','Weapon 2','Body Armour','Amulet','Ring 2'}) do
  local item = env.player.itemList[slot]
  if item then
    items[#items + 1] = {slot=slot, id=item.id, name=item.name, title=item.title,
      baseName=item.baseName, rarity=item.rarity, modSource=item.modSource,
      armourData=clean(item.armourData), requirements=clean(item.requirements)}
  end
end
local relatedIds = {
  AncestralCryPlayer=true, AncestralCryShockwavePlayer=true, AncestralCryProjectilePlayer=true,
  TriggeredBrambleslamPlayer=true, WolfPackPlayer=true,
}
local related = {}
for _, other in ipairs(env.player.activeSkillList or {}) do
  local otherEffect = other.activeEffect.grantedEffect
  if relatedIds[otherEffect.id] then
    local supportList, typeList = {}, {}
    for _, appliedEffect in ipairs(other.effectList or {}) do
      supportList[#supportList + 1] = {id=appliedEffect.grantedEffect.id, name=appliedEffect.grantedEffect.name,
        level=appliedEffect.level, quality=appliedEffect.quality, support=not not appliedEffect.grantedEffect.support}
    end
    for _, name in ipairs({'Attack','Spell','Slam','Warcry','Triggered','InbuiltTrigger','Minion','Persistent'}) do
      if SkillType[name] then typeList[name] = not not other.skillTypes[SkillType[name]] end
    end
    local minionValues, minionNonfinite = scalarOutputs(other.minion and other.minion.output)
    related[#related + 1] = {skillId=otherEffect.id, statSet=other.activeEffect.statSet.index,
      skillFlags=clean(other.activeEffect.statSet.skillFlags), skillTypes=typeList,
      cannotIgnite=not not other.skillModList:Flag(other.skillCfg,'CannotIgnite'),
      appliedEffects=supportList, targetSourceMods=sourceMods(other.skillModList),
      minionLimitName=other.minion and other.minion.minionData and other.minion.minionData.limit or nil,
      minionScalarOutputs=other.minion and {values=minionValues, nonfinite=minionNonfinite} or nil}
  end
end
sortRows(related)
local flags, types = {}, {}
for _, flag in ipairs({'DealNoChaos','CannotPoison','CannotBleed','DealNoFire','DealNoCold','DealNoLightning','CannotIgnite','Condition:Leeching'}) do
  flags[flag] = not not skill.skillModList:Flag(cfg, flag)
end
for _, name in ipairs({'Attack','Melee','Triggered','InbuiltTrigger'}) do
  types[name] = not not skill.skillTypes[SkillType[name]]
end
local function evaluatedSource(modType, name, source)
  -- ModList cfg.source matches a source category, not a complete source ID.
  -- Tabulate applies flags and conditions first; filter the returned full ID.
  local result = modType == 'MORE' and 1 or 0
  for _, row in ipairs(skill.skillModList:Tabulate(modType,cfg,name)) do
    if row.mod.source == source then
      if modType == 'MORE' then result = result * (1 + row.value / 100)
      else result = result + row.value end
    end
  end
  return result
end
local result = {
  schemaVersion=1, engineVersion=launch.versionNumber, targetVersion=build.targetVersion,
  level=build.characterLevel, mainSocketGroup=build.mainSocketGroup,
  skillId=effect.id, skillName=effect.name, nodes=nodes, values=values,
  nonfinite=nonfinite, missingRequestedFields=missing, handOutputs=handOutputs,
  context={mode=env.mode, weaponSet=env.weaponSet,
    itemSetId=build.itemsTab.activeItemSetId, skillSetId=build.skillsTab.activeSkillSetId,
    statSet=skill.activeEffect.statSet.index, effectiveGemLevel=skill.activeEffect.level, skillPart=skill.skillPart,
    skillPartName=skill.skillPartName, disableReason=skill.disableReason,
    skillFlags=clean(skill.activeEffect.statSet.skillFlags), selectedGroupGems=gems,
    configInput=clean(build.configTab.input), configPlaceholder=clean(env.configPlaceholder),
    customModifierBlocks=clean(build.configTab.configSets[build.configTab.activeConfigSetId].customModsList),
    calculationAllocatedNodeIds=ids(env.allocNodes),
    grantedPassiveNodeIds=ids(env.grantedPassives)},
  effectiveItems=items, appliedEffects=applied, skillFlags=flags, skillTypes=types, socketGroups=groups,
  relatedActiveSkills=related, companionLifeList=clean(env.player.companionLifeList),
  selectedSkillTargetSourceMods=sourceMods(skill.skillModList),
  playerTargetSourceMods=sourceMods(env.player.modDB),
  diagnostics={manaToLifeBaseSum=skill.skillModList:Sum('BASE',cfg,'HybridManaAndLifeCost_Life'),
    physicalGainFromAtalui=evaluatedSource('BASE','DamageGainAsPhysical','Skill:SupportAtaluiBloodlettingPlayer'),
    minionPactDamageMore=evaluatedSource('MORE','Damage','Skill:SupportMinionPactPlayer'),
    voraciousSpeedInc=evaluatedSource('INC','Speed','Tree:46060'),
    minionPresenceBase=env.player.modDB:Sum('BASE',nil,'Multiplier:MinionPresenceCount'),
    minionPresenceOverride=clean(env.player.modDB:Override(nil,'Multiplier:MinionPresenceCount')),
    minionPresenceCount=env.player.modDB:GetMultiplier('MinionPresenceCount',cfg),
    selectedMinionPresenceCount=skill.skillModList:GetMultiplier('MinionPresenceCount',cfg),
    leeching=not not env.player.modDB:GetCondition('Leeching',cfg),
    selectedLeeching=not not skill.skillModList:GetCondition('Leeching',cfg),
    allocatedConnectedNotables=env.player.modDB:Sum('BASE',nil,'Multiplier:AllocatedConnectedNotable'),
    windDancerStacks=env.player.modDB:Sum('BASE',nil,'Multiplier:WindDancerStacks'),
    supportColours={red=env.modDB.multipliers.RedSupportGems,
      green=env.modDB.multipliers.GreenSupportGems, blue=env.modDB.multipliers.BlueSupportGems},
    majorityRedSupports=not not env.modDB.conditions.MajorityRedSocketedSupports,
    igniteImmune=not not env.player.modDB:Flag(nil,'IgniteImmune')},
}
io.write('ENCYCLOPEDIA_CYCLE_V1\t', assert(json.encode(result)), '\n')
