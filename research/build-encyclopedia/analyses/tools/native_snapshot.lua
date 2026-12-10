-- One-off public encyclopedia experiment. No export or input writes.
assert(loadfile('/project/research/poe2/headless-bootstrap.lua'))('0.24.0')
local json = require('dkjson')
local f = assert(io.open('/input/input.xml', 'rb'))
local xml = assert(f:read('*a')); f:close()
assert(#xml > 0 and #xml < 5 * 1024 * 1024)
loadBuildFromXML(xml, 'public-encyclopedia-probe')
assert(not launch.promptMsg and main.mode == 'BUILD', 'IMPORT_FAILED')
local o = build.calcsTab.mainOutput
local values, nonfinite, nodes = {}, {}, {}
for k, v in pairs(o) do
  if type(v) == 'number' then
    if v == v and v ~= math.huge and v ~= -math.huge then values[k] = v
    else nonfinite[k] = tostring(v) end
  elseif type(v) == 'boolean' or type(v) == 'string' then values[k] = v end
end
for id, node in pairs(build.spec.allocNodes) do
  nodes[#nodes+1] = {id=id,name=node.name,allocMode=node.allocMode}
end
table.sort(nodes, function(a,b) return a.id < b.id end)
local groups = {}
for i, group in ipairs(build.skillsTab.socketGroupList) do
  local gems = {}
  for j,gem in ipairs(group.gemList) do
    gems[#gems+1] = {nameSpec=gem.nameSpec,level=gem.level,quality=gem.quality,enabled=gem.enabled,
      skillId=gem.skillId,gemId=gem.gemId}
  end
  groups[#groups+1] = {index=i,enabled=group.enabled,slot=group.slot,mainActiveSkill=group.mainActiveSkill,
    gems=gems,source=group.source,useThisSkill=group.useThisSkill}
end
local env = build.calcsTab.mainEnv
local skill = env.player.mainSkill
local result = {engineVersion=launch.versionNumber,targetVersion=build.targetVersion,
  level=build.characterLevel,mainSocketGroup=build.mainSocketGroup,
  skillName=skill.activeEffect.grantedEffect.name,
  beenHitRecently=not not env.player.modDB:Flag(nil,'Condition:BeenHitRecently'),
  nodes=nodes,groups=groups,values=values,nonfinite=nonfinite}
io.write('ENCYCLOPEDIA_NATIVE_V1\t',assert(json.encode(result)), '\n')
