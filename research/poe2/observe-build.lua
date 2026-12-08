-- SPDX-License-Identifier: GPL-3.0-only
-- Read-only projection of actual pinned PoB2 MAIN output; not a public tool.
-- No approximate combat math, fallback values, arbitrary keys or file access.
local M = {}
local fields = {
  "Life","LifeUnreserved","Mana","ManaUnreserved","EnergyShield",
  "Spirit","SpiritReserved","SpiritUnreserved",
  "Str","Dex","Int","Armour","Evasion","EvadeChance","BlockChance","SpellBlockChance",
  "FireResist","ColdResist","LightningResist","ChaosResist",
  "PhysicalMaximumHitTaken","FireMaximumHitTaken","ColdMaximumHitTaken",
  "LightningMaximumHitTaken","ChaosMaximumHitTaken","TotalEHP",
  "NetLifeRegen","NetManaRegen","NetEnergyShieldRegen",
  "TotalDPS","AverageDamage","Speed","HitChance","ManaCost","ManaPerSecondCost",
  "LifeCost","LifePerSecondCost","ESCost","ESPerSecondCost","CurrentShock",
}
local function finite(v)
  return type(v) == "number" and v == v and math.abs(v) < math.huge
end
local function numeric(v)
  if v == nil then return {status="MISSING"} end
  if type(v) ~= "number" then return {status="INVALID_TYPE"} end
  if not finite(v) then return {status="NONFINITE"} end
  return {status="OBSERVED",value=v}
end
local function optionalFlag(v)
  if v == nil then return {status="MISSING"} end
  if type(v) ~= "boolean" then return {status="INVALID_TYPE"} end
  return {status="OBSERVED",value=v}
end
local function text(v)
  if v == nil then return {status="MISSING"} end
  if type(v) ~= "string" or #v == 0 or #v > 120 or v:find("[%c|]") or v:sub(1,1) == "!" then
    return {status="INVALID_TYPE"}
  end
  return {status="OBSERVED",value=v}
end
-- Resolve the native class-local ascendancy identity, not a saved display
-- label or the globally indexed numeric fallback used by the loader.
-- Initial inspection profile excludes secondary, free/granted and multiple
-- choice ascendancy allocations. Native counts must agree with the nodes.
local function primaryAscendancy(spec)
  assert(spec.curSecondaryAscendClassId==nil or spec.curSecondaryAscendClassId==0,
    "R2_UNEXPECTED_FIXTURE")
  local id=spec.curAscendClassId
  assert(type(id)=="number" and id>=0 and id==math.floor(id),"R2_UNEXPECTED_FIXTURE")
  local class=assert(spec.tree.classes[spec.curClassId],"R2_UNEXPECTED_FIXTURE")
  assert(class==spec.curClass,"R2_UNEXPECTED_FIXTURE")
  local selected=assert(class.classes[id],"R2_UNEXPECTED_FIXTURE")
  assert(selected==spec.curAscendClass,"R2_UNEXPECTED_FIXTURE")
  local internal="NONE"
  if id~=0 then
    internal=selected.internalId
    assert(type(internal)=="string" and #internal<=80 and internal~="NONE"
      and internal:match("^[A-Za-z][A-Za-z0-9_]*$"),"R2_UNEXPECTED_FIXTURE")
    local mapped=assert(spec.tree.internalAscendNameMap[internal],"R2_UNEXPECTED_FIXTURE")
    assert(mapped.classId==spec.curClassId and mapped.ascendClassId==id
      and mapped.ascendClass==selected and type(selected.startNodeId)=="number",
      "R2_UNEXPECTED_FIXTURE")
    local start=assert(spec.allocNodes[selected.startNodeId],"R2_UNEXPECTED_FIXTURE")
    assert(start.type=="AscendClassStart" and start.alloc and (start.allocMode or 0)==0,
      "R2_UNEXPECTED_FIXTURE")
  end
  local paid=0
  for nodeId,node in pairs(spec.allocNodes) do
    if node.type=="AscendClassStart" then
      assert(id~=0 and nodeId==selected.startNodeId,"R2_UNEXPECTED_FIXTURE")
    elseif node.ascendancyName then
      assert(id~=0 and node.ascendancyName==selected.id and (node.allocMode or 0)==0
        and not node.isMultipleChoice and not node.isMultipleChoiceOption
        and node.isFreeAllocate==nil and not node.isGrantedPassive
        and (node.type=="Normal" or node.type=="Notable" or node.type=="Keystone"),
        "R2_UNEXPECTED_FIXTURE")
      paid=paid+1
    end
  end
  local _,asc,secondary=spec:CountAllocNodes()
  assert(asc==paid and secondary==0,"R2_UNEXPECTED_FIXTURE")
  return internal
end
local contextFields = {"version","targetVersion","tree","class","primaryAscendancy","level","autoLevel","activeSpec",
  "itemSet","configSet","weaponSet","mainGroup","skill","skillPart","enemyLevel",
  "boss","effective","buffs","combat","configuredShock","configuredShockEffect",
  "effectiveShock","enemyFireResist","enemyColdResist","enemyLightningResist","enemyChaosResist"}
function M.capture(b)
  local env = assert(b and b.calcsTab and b.calcsTab.mainEnv, "BUILD_NOT_READY: OBSERVATION")
  local out = assert(env.player and env.player.output, "BUILD_NOT_READY: OBSERVATION")
  assert(b.calcsTab.mainOutput == out and env.mode == "MAIN"
    and not launch.promptMsg and b.targetVersion, "BUILD_NOT_READY: OBSERVATION")
  local skill = assert(env.player.mainSkill, "BUILD_NOT_READY: OBSERVATION")
  local cfg = assert(env.configInput, "BUILD_NOT_READY: OBSERVATION")
  local enemyDB = assert(env.enemyDB, "BUILD_NOT_READY: OBSERVATION")
  local enemy = assert(env.enemy and env.enemy.output, "BUILD_NOT_READY: OBSERVATION")
  local boss = cfg.enemyIsBoss
  local context = {
    version=text(launch.versionNumber),targetVersion=text(b.targetVersion),tree=text(b.spec.treeVersion),class=text(b.spec.curClassName),
    primaryAscendancy=text(primaryAscendancy(b.spec)),
    level=numeric(b.characterLevel),autoLevel=optionalFlag(b.characterLevelAutoMode),
    activeSpec=numeric(b.treeTab.activeSpec),itemSet=numeric(b.itemsTab.activeItemSetId),
    configSet=numeric(b.configTab.activeConfigSetId),
    weaponSet=numeric(b.itemsTab.activeItemSet.useSecondWeaponSet and 2 or 1),
    mainGroup=numeric(b.mainSocketGroup),skill=text(skill.activeEffect.grantedEffect.name),
    skillPart=numeric(skill.skillPart),enemyLevel=numeric(env.enemyLevel),
    boss=(boss == nil or boss == "None" or boss == "Boss" or boss == "Pinnacle" or boss == "Uber")
      and text(boss) or {status="INVALID_TYPE"},
    effective=optionalFlag(env.mode_effective),buffs=optionalFlag(env.mode_buffs),
    combat=optionalFlag(env.mode_combat),
    configuredShock=optionalFlag(cfg.conditionEnemyShocked),
    configuredShockEffect=numeric(cfg.conditionShockEffect),
    effectiveShock=optionalFlag(not not enemyDB:Flag(nil, "Condition:Shocked")),
    enemyFireResist=numeric(enemy.FireResist),enemyColdResist=numeric(enemy.ColdResist),
    enemyLightningResist=numeric(enemy.LightningResist),enemyChaosResist=numeric(enemy.ChaosResist),
  }
  local stats = {}
  for _, name in ipairs(fields) do stats[name] = numeric(out[name]) end
  return {game="poe2",context=context,stats=stats}
end
-- Deterministic comparison of this bounded projection only, NOT a complete
-- configuration fingerprint or proof of arbitrary scenario equivalence.
local function append(parts, group, names)
  for _, name in ipairs(names) do
    local field = assert(group[name], "INVALID_STATS: OBSERVATION_FIELD")
    local v = field.value
    if field.status == "OBSERVED" then
      if type(v) == "number" then v = string.format("%.17g", v)
      elseif type(v) == "boolean" then v = tostring(v) end
      assert(type(v) == "string", "INVALID_STATS: OBSERVATION_VALUE")
      parts[#parts+1] = name .. "=" .. v
    else
      assert(v == nil and (field.status == "MISSING" or field.status == "NONFINITE"
        or field.status == "INVALID_TYPE"), "INVALID_STATS: OBSERVATION_VALUE")
      parts[#parts+1] = name .. "=!" .. field.status
    end
  end
end
function M.contextKey(snapshot)
  local parts = {"poe2"}
  append(parts, snapshot.context, contextFields)
  return table.concat(parts, "|")
end
function M.key(snapshot)
  local parts = {M.contextKey(snapshot)}
  append(parts, snapshot.stats, fields)
  return table.concat(parts, "|")
end
-- Fixed negative projection checks in the real Lua runtime.
function M.checkNumericProjection()
  for _, n in ipairs({0,-60,65,1.25}) do
    local result = numeric(n)
    assert(result.status == "OBSERVED" and result.value == n, "INVALID_STATS: OBSERVATION_NUMERIC")
  end
  for _, pair in ipairs({{false,"INVALID_TYPE"},{"0","INVALID_TYPE"},
    {math.huge,"NONFINITE"},{-math.huge,"NONFINITE"},{0/0,"NONFINITE"}}) do
    local result = numeric(pair[1])
    assert(result.status == pair[2] and result.value == nil, "INVALID_STATS: OBSERVATION_NUMERIC")
  end
  local absent = numeric(nil)
  assert(absent.status == "MISSING" and absent.value == nil, "INVALID_STATS: OBSERVATION_NUMERIC")
end
return M
