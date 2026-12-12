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
-- Native AllocNode enforces a single option, but ImportFromNodeList can
-- bypass that rule. Verify the exact choice graph and its selected option.
local choiceProfiles = {
  Mercenary3 = {
    name="Gemling Legionnaire", start=55536, parent=60287, parentName="Implanted Gems",
    options={[32952]="Bolstering Implants",[37397]="Neurological Implants",[63259]="Motoric Implants"},
    selected=63259, stat="+2 to Level of all Skills with a Dexterity requirement",
  },
  Ranger1 = {
    name="Deadeye", start=46990, parent=42416, parentName="Projectile Proximity Specialisation",
    options={[41875]="Point Blank",[59542]="Far Shot"},
    selected=41875, stat="Projectiles deal 20% more Hit damage to targets in the first 3.5 metres of their movement, scaling down with distance travelled to reach 0% after 7 metres",
  },
}
local function verifyAscendancyChoice(spec, profile, selected)
  local err="R2_ASCENDANCY_CHOICE"
  assert(spec.treeVersion=="0_5" and selected.id==profile.name and selected.startNodeId==profile.start,err)
  local function checked(id,name,kind,choice,option,allocated)
    local node=assert(spec.nodes[id],err)
    local base=assert(spec.tree.nodes[id],err)
    assert(getmetatable(node)==base and node.id==id and node.dn==name
      and base.dn==name and node.type==kind and base.type==kind
      and node.ascendancyName==selected.id and base.ascendancyName==selected.id
      and (not not node.isMultipleChoice)==choice and (not not base.isMultipleChoice)==choice
      and (not not node.isMultipleChoiceOption)==option and (not not base.isMultipleChoiceOption)==option
      and node.isFreeAllocate==nil and not node.isGrantedPassive,err)
    if allocated then
      assert(spec.allocNodes[id]==node and node.alloc and (node.allocMode or 0)==0,err)
    else
      assert(spec.allocNodes[id]==nil and not node.alloc,err)
    end
    return node
  end
  local parent=checked(profile.parent,profile.parentName,"Notable",true,false,true)
  local seen={}
  for _,node in ipairs(parent.linked) do
    if node.isMultipleChoiceOption then
      assert(profile.options[node.id] and node==spec.nodes[node.id] and not seen[node.id],err)
      seen[node.id]=true
    end
  end
  for id,name in pairs(profile.options) do
    local chosen=id==profile.selected
    local option=checked(id,name,"Normal",false,true,chosen)
    assert(seen[id] and #option.linked==1 and option.linked[1]==parent,err)
    if chosen then
      assert(type(option.sd)=="table" and #option.sd==1 and option.sd[1]==profile.stat,err)
    end
  end
end
-- Secondary/free/granted allocations and all other choice profiles remain
-- excluded. Native counts must agree with the paid nodes, not the options.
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
  local paid,hasChoice=0,false
  local choice=choiceProfiles[internal]
  for nodeId,node in pairs(spec.allocNodes) do
    if node.type=="AscendClassStart" then
      assert(id~=0 and nodeId==selected.startNodeId,"R2_UNEXPECTED_FIXTURE")
    elseif node.ascendancyName then
      assert(id~=0 and node.ascendancyName==selected.id and (node.allocMode or 0)==0
        and node.isFreeAllocate==nil and not node.isGrantedPassive
        and (node.type=="Normal" or node.type=="Notable" or node.type=="Keystone"),
        "R2_UNEXPECTED_FIXTURE")
      if node.isMultipleChoice or node.isMultipleChoiceOption then
        assert(choice and ((nodeId==choice.parent and node.isMultipleChoice and not node.isMultipleChoiceOption)
          or (nodeId==choice.selected and node.isMultipleChoiceOption and not node.isMultipleChoice)),
          "R2_ASCENDANCY_CHOICE")
        hasChoice=true
      end
      -- PassiveSpec:CountAllocNodes counts the paid parent, not the option.
      if not node.isMultipleChoiceOption then paid=paid+1 end
    end
  end
  if hasChoice then verifyAscendancyChoice(spec,choice,selected) end
  local _,asc,secondary=spec:CountAllocNodes()
  assert(asc==paid and secondary==0,"R2_ASCENDANCY_COUNT")
  return internal
end
-- Model-level tests for this exact predicate, not native engine evidence.
-- The original saves supply the independent native tests.
function M.checkAscendancyChoiceProjection()
  local function fixture(internal)
    internal=internal or "Mercenary3"
    local profile=choiceProfiles[internal]
    local selected={internalId=internal,id=profile.name,startNodeId=profile.start}
    local class={classes={[3]=selected}}
    local spec={treeVersion="0_5",curClassId=9,curClass=class,curAscendClassId=3,curAscendClass=selected,
      tree={classes={[9]=class},internalAscendNameMap={[internal]={classId=9,ascendClassId=3,ascendClass=selected}},nodes={}},
      nodes={},allocNodes={}}
    local function add(id,name,kind,choice,option,alloc,sd)
      local base={id=id,dn=name,type=kind,ascendancyName=selected.id,isMultipleChoice=choice,
        isMultipleChoiceOption=option,sd=sd}
      base.__index=base
      local node=setmetatable({alloc=alloc,allocMode=0,linked={}},base)
      spec.tree.nodes[id]=base
      spec.nodes[id]=node
      if alloc then spec.allocNodes[id]=node end
      return node
    end
    add(profile.start,profile.name,"AscendClassStart",false,false,true)
    local parent=add(profile.parent,profile.parentName,"Notable",true,false,true)
    for id,name in pairs(profile.options) do
      local node=add(id,name,"Normal",false,true,id==profile.selected,{profile.stat})
      node.linked={parent}
      parent.linked[#parent.linked+1]=node
    end
    spec.paid=1
    function spec:CountAllocNodes() return 0,self.paid,0 end
    return spec
  end
  assert(primaryAscendancy(fixture())=="Mercenary3")
  assert(primaryAscendancy(fixture("Ranger1"))=="Ranger1")
  local function reject(edit,internal)
    local spec=fixture(internal)
    edit(spec)
    local ok=pcall(primaryAscendancy,spec)
    assert(not ok,"R2_ASCENDANCY_CHOICE")
  end
  reject(function(s) s.allocNodes[60287]=nil; s.nodes[60287].alloc=false end)
  reject(function(s) s.allocNodes[63259]=nil; s.nodes[63259].alloc=false end)
  reject(function(s) s.allocNodes[32952]=s.nodes[32952]; s.nodes[32952].alloc=true end)
  reject(function(s) s.allocNodes[63259]=nil; s.nodes[63259].alloc=false
    s.allocNodes[37397]=s.nodes[37397]; s.nodes[37397].alloc=true end)
  reject(function(s) s.nodes[63259].linked={} end)
  reject(function(s) s.nodes[63259].sd={"+3 to Level of all Skills with a Dexterity requirement"} end)
  reject(function(s) s.nodes[63259].ascendancyName="Other" end)
  reject(function(s) s.nodes[63259].allocMode=2 end)
  reject(function(s) s.nodes[63259].isGrantedPassive=true end)
  reject(function(s) s.nodes[60287].isFreeAllocate=true end)
  reject(function(s) s.treeVersion="0_4" end)
  reject(function(s) s.paid=2 end)
  reject(function(s) s.allocNodes[59542]=s.nodes[59542]; s.nodes[59542].alloc=true end,"Ranger1")
  reject(function(s) s.nodes[41875].sd={"Different distance modifier"} end,"Ranger1")
  reject(function(s) s.nodes[59542].linked={} end,"Ranger1")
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
