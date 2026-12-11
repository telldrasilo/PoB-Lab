-- Fixed public resource-pool readback. No input writes or export.
assert(loadfile('/project/research/poe2/headless-bootstrap.lua'))('0.24.0')
local json = require('dkjson')
local f = assert(io.open('/input/input.xml', 'rb'))
local xml = assert(f:read('*a')); f:close()
assert(#xml > 0 and #xml < 5 * 1024 * 1024)
loadBuildFromXML(xml, 'public-resource-pools-probe')
assert(not launch.promptMsg and main.mode == 'BUILD', 'IMPORT_FAILED')
local env = assert(build.calcsTab.mainEnv)
local skill = assert(env.player.mainSkill)
assert(env.mode == 'MAIN' and skill.activeEffect.grantedEffect.id == 'CometPlayer')
local nodes, values, nonfinite = {}, {}, {}
for id, node in pairs(build.spec.allocNodes) do
  nodes[#nodes + 1] = {id=id, name=node.name, allocMode=node.allocMode,
    isGrantedPassive=not not node.isGrantedPassive, isFreeAllocate=not not node.isFreeAllocate}
end
table.sort(nodes, function(a,b) return a.id < b.id end)
for key, value in pairs(build.calcsTab.mainOutput) do
  if type(value) == 'number' then
    if value == value and value ~= math.huge and value ~= -math.huge then values[key] = value
    else nonfinite[key] = tostring(value) end
  elseif type(value) == 'boolean' or type(value) == 'string' then values[key] = value end
end
local gems = {}
for _, gem in ipairs(build.skillsTab.socketGroupList[build.mainSocketGroup].gemList) do
  gems[#gems + 1] = {nameSpec=gem.nameSpec, skillId=gem.skillId,
    level=gem.level, quality=gem.quality, enabled=gem.enabled}
end
local result = {
  engineVersion=launch.versionNumber, targetVersion=build.targetVersion,
  level=build.characterLevel, mainSocketGroup=build.mainSocketGroup,
  skillName=skill.activeEffect.grantedEffect.name,
  context={mode=env.mode, weaponSet=env.weaponSet,
    eldritchBatteryAllocated=not not env.allocNodes[57513], selectedGroupGems=gems},
  nodes=nodes, values=values, nonfinite=nonfinite,
}
io.write('ENCYCLOPEDIA_RESOURCE_POOLS_V1\t', assert(json.encode(result)), '\n')
