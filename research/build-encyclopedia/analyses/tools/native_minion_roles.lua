-- Fixed public-data Kelari probe. The caller supplies the temporary XML.
-- No exports, input writes, network access, or simulation of living minions.
assert(loadfile('/project/research/poe2/headless-bootstrap.lua'))('0.24.0')
local json = require('dkjson')
local f = assert(io.open('/input/input.xml', 'rb'))
local xml = assert(f:read('*a')); f:close()
assert(#xml > 0 and #xml < 5 * 1024 * 1024)
loadBuildFromXML(xml, 'public-encyclopedia-minion-roles')
assert(not launch.promptMsg and main.mode == 'BUILD', 'IMPORT_FAILED')

local function scalars(output)
  local values, nonfinite = {}, {}
  for k, v in pairs(output or {}) do
    if type(v) == 'number' then
      if v == v and v ~= math.huge and v ~= -math.huge then values[k] = v
      else nonfinite[k] = tostring(v) end
    elseif type(v) == 'boolean' or type(v) == 'string' then values[k] = v end
  end
  return values, nonfinite
end

local env = assert(build.calcsTab.mainEnv)
local calcs = assert(build.calcsTab.calcs)
assert(type(calcs.getActiveSkillCount) == 'function', 'MISSING_NATIVE_SKILL_COUNT_API')
local summon = assert(env.player.mainSkill)
local minion = assert(env.minion, 'NO_SELECTED_MINION')
assert(minion == summon.minion, 'MINION_DOES_NOT_BELONG_TO_SELECTED_SKILL')
local minionSkill = assert(minion.mainSkill)
local statSet = assert(minionSkill.activeEffect.statSet)
assert(build.mainSocketGroup == 1, 'WRONG_SOCKET_GROUP')
assert(summon.activeEffect.grantedEffect.id == 'SummonSandDjinnPlayer', 'WRONG_SUMMON_SKILL')
assert(minion.type == 'SandDjinn', 'WRONG_MINION')
assert(minionSkill.activeEffect.grantedEffect.id == 'KnifeThrowSandDjinn', 'WRONG_MINION_SKILL')
assert(statSet.index == 1, 'WRONG_MINION_STAT_SET')

local values, nonfinite = scalars(env.player.output)
local minionValues, minionNonfinite = scalars(minion.output)
local nodes = {}
for id, node in pairs(build.spec.allocNodes) do
  nodes[#nodes + 1] = {id=id, name=node.name, allocMode=node.allocMode}
end
table.sort(nodes, function(a, b) return a.id < b.id end)

local diagnostics, persistentTypes, persistentSeen = {}, {}, {}
for i, skill in ipairs(env.player.activeSkillList) do
  local effect = skill.activeEffect.grantedEffect
  local count, enabled = calcs.getActiveSkillCount(skill)
  local isPersistentMinion = not not (skill.skillTypes[SkillType.Minion] and skill.skillTypes[SkillType.Persistent])
  if isPersistentMinion and not persistentSeen[effect.id] then
    persistentTypes[#persistentTypes + 1] = effect.id
    persistentSeen[effect.id] = true
  end
  local limitName = skill.minion and skill.minion.minionData.limit
  local data = skill.skillData
  diagnostics[#diagnostics + 1] = {
    index=i, skillId=effect.id, skillName=effect.name,
    minionId=skill.minion and skill.minion.type,
    configuredCount=count, countEnabled=enabled,
    persistentMinion=isPersistentMinion,
    multipleReservation=not not skill.skillTypes[SkillType.MultipleReservation],
    invulnerableMinionType=not not skill.skillTypes[SkillType.MinionsAreUndamagable],
    minionLimitName=limitName,
    minionLimitValue=limitName and env.player.output[limitName],
    spiritBaseFlat=data.spiritReservationFlat or skill.activeEffect.grantedEffectLevel.spiritReservationFlat or 0,
    spiritReservedBase=data.SpiritReservedBase or 0,
    spiritReservedPercent=data.SpiritReservedPercent or 0,
    reservationMultiplier=skill.skillModList:More(skill.skillCfg, 'ReservationMultiplier'),
  }
end
table.sort(persistentTypes)

local selectedGems = {}
for _, gem in ipairs(build.skillsTab.socketGroupList[1].gemList) do
  selectedGems[#selectedGems + 1] = {
    nameSpec=gem.nameSpec, skillId=gem.skillId, level=gem.level,
    quality=gem.quality, enabled=gem.enabled, count=gem.count,
  }
end

local result = {
  engineVersion=launch.versionNumber, targetVersion=build.targetVersion,
  level=build.characterLevel, mainSocketGroup=build.mainSocketGroup,
  skillName=summon.activeEffect.grantedEffect.name,
  nodes=nodes, values=values, nonfinite=nonfinite,
  minion={
    id=minion.type, name=minion.minionData.name,
    skillId=minionSkill.activeEffect.grantedEffect.id,
    skillName=minionSkill.activeEffect.grantedEffect.name,
    statSet=statSet.index, values=minionValues, nonfinite=minionNonfinite,
    gigantic=minion.modDB:Flag(nil, 'Gigantic'),
  },
  context={
    sourceSkillId=summon.activeEffect.grantedEffect.id,
    sourceSkillLevel=summon.activeEffect.level,
    selectedGems=selectedGems,
    persistentMinionTypes=env.modDB.multipliers.PersistentMinionTypes,
    persistentTypeIds=persistentTypes,
    countQualification='Configured skill counts and model limits, not the observed living army or uptime.',
  },
  skillDiagnostics=diagnostics,
}
io.write('ENCYCLOPEDIA_MINION_ROLES_V1\t', assert(json.encode(result)), '\n')
