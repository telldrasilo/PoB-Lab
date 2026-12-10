-- SPDX-License-Identifier: GPL-3.0-only
-- Bounded active-build structure. No raw item mods, titles, notes, labels,
-- account fields, URLs or arbitrary text from XML.
local M = {}
local json = require("dkjson")
local sourceDir=assert(debug.getinfo(1,"S").source:match("^@(.*[/\\])"),"R2_SCRIPT_PATH")
local function varashtaContract(spec)
  return spec.curAscendClass and spec.curAscendClass.internalId=="Sorceress3"
    and spec.jewels[7960]==2 and spec.jewels[21984]==1 and spec.jewels[61419]==3
end
local function finalOracleContract(spec)
  return spec.curAscendClass and spec.curAscendClass.internalId=="Druid1" and spec.jewels[55190]==9
    and spec.jewels[26196]==3 and spec.jewels[21984]==11 and spec.jewels[61834]==4
end
local function finalInfernalistContract(spec)
  return spec.curAscendClass and spec.curAscendClass.internalId=="Witch1" and spec.jewels[32763]==6
    and spec.jewels[61834]==2 and spec.jewels[61419]==5 and spec.jewels[7960]==3 and spec.jewels[21984]==8
end
local null = json.null
local slots = {"Weapon 1","Weapon 2","Weapon 1 Swap","Weapon 2 Swap",
  "Helmet","Body Armour","Gloves","Boots","Amulet","Ring 1","Ring 2","Ring 3","Belt",
  "Charm 1","Charm 2","Charm 3","Flask 1","Flask 2","Arm 1","Arm 2","Leg 1","Leg 2"}
local slotSet = {}
for _, s in ipairs(slots) do slotSet[s]=true end
local function integer(n,lo,hi)
  return type(n)=="number" and n==math.floor(n) and n>=lo and n<=hi
end
local function id(n)
  assert(integer(n,1,2147483647),"INVALID_STATS: STRUCTURE_ID")
  return n
end
local function number(n)
  return type(n)=="number" and n==n and math.abs(n)<math.huge and n or null
end
local function text(s)
  return type(s)=="string" and #s>0 and #s<=120 and not s:find("%c") and s or null
end
local function flag(v)
  if type(v)=="boolean" then return v end
  return null
end
local function array() return setmetatable({},{__jsontype="array"}) end
local function ascending(a,b) return a[1]<b[1] end
-- SkillsTab:LoadSkill reads tonumber(mainActiveSkill) or 1; CalcSetup
-- and Build's selection controls also use group.mainActiveSkill or 1.
-- Project the effective default, not whether the UI has stored it yet.
-- Explicit non-default selectors remain distinct.
local function selectedSkill(g)
  if g.mainActiveSkill == nil then return 1 end
  assert(integer(g.mainActiveSkill,1,1024),"INVALID_STATS: STRUCTURE_SKILL_SELECTOR")
  return g.mainActiveSkill
end
function M.checkSelectorProjection()
  assert(selectedSkill({})==1 and selectedSkill({mainActiveSkill=1})==1
    and selectedSkill({mainActiveSkill=2})==2,"INVALID_STATS: STRUCTURE_SKILL_SELECTOR")
  for _, value in ipairs({0,-1,1.5,"1",false}) do
    assert(not pcall(selectedSkill,{mainActiveSkill=value}),"R2_EXPECTED_REJECTION")
  end
end
local function itemIdentity(item)
  local req=item.requirements or {}
  return {id(item.id),text(item.base and item.baseName),text(item.base and item.base.type),
    text(item.rarity),number(item.quality),number(req.level),number(req.strMod),
    number(req.dexMod),number(req.intMod)}
end
function M.inventory(b)
  local items=array()
  for itemId,item in pairs(b.itemsTab.items) do
    assert(#items<4096 and item.id==itemId and item.base,"R2_ITEM_READBACK")
    items[#items+1]=itemIdentity(item)
  end
  table.sort(items,ascending)
  return items
end
function M.capture(b)
  assert(b and b.targetVersion and not launch.promptMsg and b.calcsTab.mainEnv,
    "BUILD_NOT_READY: STRUCTURE")
  local spec, tab, skills = b.spec,b.itemsTab,b.skillsTab
  local nodes,masteries,groups,equipped=array(),array(),array(),array()
  local used,asc,secondary,sockets,ws1,ws2=spec:CountAllocNodes()
  local counts={used,asc,secondary,sockets,ws1,ws2}
  for i=1,6 do assert(integer(counts[i],0,4096),"INVALID_STATS: STRUCTURE_COUNTS") end
  local mode1,mode2=0,0
  for nodeId,node in pairs(spec.allocNodes) do
    assert(#nodes<4096 and node.id==nodeId and node.alloc and spec.nodes[nodeId]==node,
      "INVALID_STATS: STRUCTURE_NODE")
    local mode=node.allocMode or 0
    assert(integer(mode,0,2),"INVALID_STATS: STRUCTURE_NODE")
    if mode==1 then mode1=mode1+1 elseif mode==2 then mode2=mode2+1 end
    nodes[#nodes+1]={id(nodeId),mode,text(node.type),node.isFreeAllocate~=nil,
      not not node.isGrantedPassive}
  end
  assert(mode1==ws1 and mode2==ws2,"INVALID_STATS: STRUCTURE_COUNTS")
  table.sort(nodes,ascending)
  for nodeId,effectId in pairs(spec.masterySelections or {}) do
    assert(#masteries<128,"INVALID_STATS: STRUCTURE_MASTERY")
    masteries[#masteries+1]={id(nodeId),id(effectId)}
  end
  table.sort(masteries,ascending)
  assert(#skills.socketGroupList<=128,"INVALID_STATS: STRUCTURE_GROUP_LIMIT")
  for index,g in ipairs(skills.socketGroupList) do
    local gems=array()
    assert(type(g.gemList)=="table" and #g.gemList<=32,"INVALID_STATS: STRUCTURE_GEM_LIMIT")
    for gi,gem in ipairs(g.gemList) do
      local gd=gem.gemData
      local effect=gem.grantedEffect or (gd and gd.grantedEffect)
      local origin="UNKNOWN"
      if gem.fromItem or (effect and effect.fromItem) then origin="ITEM"
      elseif gem.fromTree or (effect and effect.fromTree) then origin="TREE"
      elseif gd and effect then origin="GEM" end
      -- Use only resolved engine identities. Never echo unresolved nameSpec.
      gems[#gems+1]={gi,text(gd and gd.name or (effect and effect.name)),
        text(effect and effect.id),number(gem.level),number(gem.quality),flag(gem.enabled),
        origin,flag(effect and not not effect.support)}
    end
    local slot=g.slot
    groups[#groups+1]={index,flag(g.enabled),selectedSkill(g),
      slotSet[slot] and slot or null,slot==nil and "UNBOUND" or (slotSet[slot] and "CORE" or "OTHER"),gems}
  end
  local omitted=0
  for name,slot in pairs(tab.slots) do
    if not slotSet[name] and slot.selItemId and slot.selItemId~=0 then
      omitted=omitted+1
      assert(omitted<=4096,"INVALID_STATS: STRUCTURE_SLOT_LIMIT")
    end
  end
  for _,name in ipairs(slots) do
    local slot=assert(tab.slots[name],"BUILD_NOT_READY: STRUCTURE_SLOT")
    local setSlot=assert(tab.activeItemSet[name],"BUILD_NOT_READY: STRUCTURE_SLOT")
    local itemId=slot.selItemId
    assert(integer(itemId,0,2147483647) and itemId==setSlot.selItemId,
      "SMOKE_REPEAT_MISMATCH: STRUCTURE_SLOT")
    if itemId~=0 then
      local item=assert(tab.items[itemId],"BUILD_NOT_READY: STRUCTURE_ITEM")
      assert(item.id==itemId,"SMOKE_REPEAT_MISMATCH: STRUCTURE_ITEM")
      equipped[#equipped+1]={name,unpack(itemIdentity(item))}
    end
  end
  return {1,id(skills.activeSkillSetId),counts,nodes,masteries,groups,equipped,omitted}
end
-- Verify both the saved native override and the actual allocated node.
-- Only explicit selections of native attribute nodes are covered. Never
-- infer Strength from a missing override, or trust a user-supplied label.
function M.attributeChoices(b)
  local spec=b.spec
  local choices=array()
  local seen={}
  local names={"Strength","Dexterity","Intelligence"}
  for nodeId,override in pairs(spec.hashOverrides) do
    local base=assert(spec.tree.nodes[nodeId],"R2_UNEXPECTED_FIXTURE")
    local node=assert(spec.allocNodes[nodeId],"R2_UNEXPECTED_FIXTURE")
    assert(#choices<4096 and base.isAttribute and node.isAttribute and override.isAttribute
      and node==spec.nodes[nodeId] and node.alloc and node.id==nodeId and override.id==nodeId
      and not node.isGrantedPassive and node.isFreeAllocate==nil and not node.conqueredBy,
      "R2_UNEXPECTED_FIXTURE")
    local index
    for i,name in ipairs(names) do if override.dn==name then index=i end end
    local option=index and base.options[index]
    assert(option and option.dn==names[index] and node.dn==option.dn and
      type(option.modKey)=="string" and #option.modKey>0 and
      override.modKey==option.modKey and node.modKey==option.modKey,
      "R2_UNEXPECTED_FIXTURE")
    assert(type(option.sd)=="table" and type(node.sd)=="table" and type(override.sd)=="table"
      and #option.sd==#node.sd and #option.sd==#override.sd and #option.sd>0,"R2_UNEXPECTED_FIXTURE")
    for i,line in ipairs(option.sd) do
      assert(node.sd[i]==line and override.sd[i]==line,"R2_UNEXPECTED_FIXTURE")
    end
    seen[nodeId]=true
    choices[#choices+1]={id(nodeId),names[index]}
  end
  for nodeId,node in pairs(spec.allocNodes) do
    if node.isAttribute then assert(seen[nodeId],"R2_UNEXPECTED_FIXTURE") end
  end
  table.sort(choices,ascending)
  return choices
end
-- Exact four plain rolled numeric affix types of the original Gemling Twister.
-- Other unique, variant, radius and corrupted profiles remain unsupported.
local heartRules={
  {"^Gain (%d+)%% of Damage as Extra Fire Damage$","DamageGainAsFire","BASE",9,15},
  {"^Gain (%d+)%% of Damage as Extra Lightning Damage$","DamageGainAsLightning","BASE",9,15},
  {"^(%d+)%% increased Critical Damage Bonus$","CritMultiplier","INC",6,12},
  {"^(%d+)%% increased Skill Effect Duration$","Duration","INC",3,8},
}
-- Fixed mechanics observed on historical Diamonds. The kill mod
-- encodes a PercentStat tag, and the exposure line expands to three mods.
local gemlingDayOneHeart = {
  ["Gain 13% of Damage as Extra Fire Damage"] = {{"DamageGainAsFire","BASE",13}},
  ["3% of Damage taken Recouped as Life"] = {{"LifeRecoup","BASE",3}},
  ["Recover 1% of maximum Mana on Kill"] = {{"ManaOnKill","BASE",1,{type="PercentStat",stat="Mana",percent=1}}},
  ["22% increased Exposure Effect"] = {{"FireExposureEffect","INC",22},{"ColdExposureEffect","INC",22},
    {"LightningExposureEffect","INC",22}},
}
local function verifyHeartModShape(mod, rule)
  if mod.name~=rule[1] or mod.type~=rule[2] or mod.value~=rule[3]
    or mod.flags~=(rule[5] or 0) or mod.keywordFlags~=0 or #mod~=(rule[4] and 1 or 0) then return false end
  if rule[4] then
    local tag=mod[1]
    if type(tag)~="table" then return false end
    for key,value in pairs(rule[4]) do if tag[key]~=value then return false end end
    for key in pairs(tag) do if rule[4][key]==nil then return false end end
  end
  return true
end
local deadeyeWeekOneHeart = {
  ["Gain 14% of Damage as Extra Cold Damage"] = {{"DamageGainAsCold","BASE",14}},
  ["6% increased Critical Hit Chance"] = {{"CritChance","INC",6}},
  ["Recover 2% of maximum Mana on Kill"] = {{"ManaOnKill","BASE",1,{type="PercentStat",stat="Mana",percent=2}}},
  ["Gain 9% of Damage as Extra Chaos Damage"] = {{"DamageGainAsChaos","BASE",9}},
}
local infernalistWeekOneHeart = {
  ["Gain 13% of Damage as Extra Lightning Damage"] = {{"DamageGainAsLightning","BASE",13}},
  ["7% increased Critical Damage Bonus"] = {{"CritMultiplier","INC",7}},
  ["6% increased Critical Spell Damage Bonus"] = {{"CritMultiplier","INC",6,nil,ModFlag.Spell}},
  ["13% increased Mana Cost Efficiency"] = {{"ManaCostEfficiency","INC",13}},
}
local martialHeart = {
  ["2% increased Movement Speed"] = {{"MovementSpeed","INC",2}},
  ["Gain 14% of Damage as Extra Fire Damage"] = {{"DamageGainAsFire","BASE",14}},
  ["Gain 14% of Damage as Extra Cold Damage"] = {{"DamageGainAsCold","BASE",14}},
  ["6% increased Mana Regeneration Rate"] = {{"ManaRegen","INC",6}},
}
local deadeyeLatestHeart = {
  ["Gain 18% of Damage as Extra Cold Damage"] = {{"DamageGainAsCold","BASE",18}},
  ["Gain 15% of Damage as Extra Lightning Damage"] = {{"DamageGainAsLightning","BASE",15}},
  ["4% increased Critical Hit Chance"] = {{"CritChance","INC",4}},
  ["11% increased Critical Damage Bonus"] = {{"CritMultiplier","INC",11}},
}
local function verifyHistoricalHeart(item, env, profile)
  local rules,seen={},{}
  for _,line in ipairs(item.explicitModLines) do
    local expected=profile[line.line]
    assert(expected and not seen[line.line] and not line.custom and not line.crafted
      and not line.fractured and not line.mutated and not line.desecrated
      and #line.modList==#expected,"R2_ITEM_MOD_PARSE")
    seen[line.line]=true
    for index,rule in ipairs(expected) do
      assert(verifyHeartModShape(line.modList[index],rule),"R2_ITEM_MOD_PARSE")
      rules[#rules+1]=rule
    end
  end
  assert(#rules==#item.modList,"R2_ITEM_MOD_PARSE")
  local observed,calculated,sources={},{},{}
  for _,rule in ipairs(rules) do
    local source
    for _,mod in ipairs(item.modList) do
      if verifyHeartModShape(mod,rule) then
        assert(not source and not observed[mod] and type(mod.source)=="string","R2_ITEM_MOD_PARSE")
        observed[mod]=true
        source=mod.source
      end
    end
    assert(source,"R2_ITEM_MOD_PARSE")
    sources[source]=true
    local inCalculation=0
    for _,active in ipairs(env.player.modDB.mods[rule[1]] or {}) do
      if active.source==source and verifyHeartModShape(active,rule) then
        assert(not calculated[active],"R2_ITEM_MOD_PARSE")
        calculated[active]=true
        inCalculation=inCalculation+1
      end
    end
    assert(inCalculation==1,"R2_ITEM_MOD_PARSE")
  end
  for _,mods in pairs(env.player.modDB.mods) do
    for _,active in ipairs(mods) do
      if sources[active.source] then assert(calculated[active],"R2_ITEM_MOD_PARSE") end
    end
  end
end
local function verifyHeartMods(item,env)
  assert(not item.variantList and not item.mutated and not item.doubleCorrupted
    and #item.explicitModLines==#heartRules,"R2_ITEM_MOD_PARSE")
  if #item.modList==6 then return verifyHistoricalHeart(item,env,gemlingDayOneHeart) end
  if #item.modList==4 then
    for _,line in ipairs(item.explicitModLines) do
      if line.line=="Recover 2% of maximum Mana on Kill" then
        return verifyHistoricalHeart(item,env,deadeyeWeekOneHeart)
      end
      if line.line=="6% increased Critical Spell Damage Bonus" then
        return verifyHistoricalHeart(item,env,infernalistWeekOneHeart)
      end
      if line.line=="2% increased Movement Speed" then
        return verifyHistoricalHeart(item,env,martialHeart)
      end
      if line.line=="Gain 18% of Damage as Extra Cold Damage" then
        return verifyHistoricalHeart(item,env,deadeyeLatestHeart)
      end
    end
  end
  assert(#item.modList==#heartRules,"R2_ITEM_MOD_PARSE")
  local expected={}
  for _,line in ipairs(item.explicitModLines) do
    local matched=false
    for _,rule in ipairs(heartRules) do
      local roll=tonumber(line.line:match(rule[1]))
      if roll then
        local name,kind=rule[2],rule[3]
        assert(not expected[name] and roll>=rule[4] and roll<=rule[5]
          and not line.custom and not line.crafted and not line.fractured and not line.mutated
          and #line.modList==1,"R2_ITEM_MOD_PARSE")
        local mod=line.modList[1]
        assert(mod.name==name and mod.type==kind and mod.value==roll,"R2_ITEM_MOD_PARSE")
        expected[name]={kind,roll}
        matched=true;break
      end
    end
    assert(matched,"R2_ITEM_MOD_PARSE")
  end
  for _,mod in ipairs(item.modList) do
    local e=expected[mod.name]
    assert(e and mod.type==e[1] and mod.value==e[2],"R2_ITEM_MOD_PARSE")
    expected[mod.name]=nil
  end
  assert(next(expected)==nil,"R2_ITEM_MOD_PARSE")
end
-- One uncorrupted Time-Lost Emerald with the four numeric notable lines
-- and Very Large override used by the original Gemling Twister. Verify the
-- nested parsed mods AND the actual MAIN node/DB projection, not geometry.
local function timeLostRules()
  return {
    {"^(%d+)%% increased Critical Hit Chance for Attacks$","CritChance",ModFlag.Attack,3,7},
    {"^(%d+)%% increased Projectile Speed$","ProjectileSpeed",0,2,3},
    {"^(%d+)%% increased Critical Damage Bonus for Attack Damage$","CritMultiplier",ModFlag.Attack,5,10},
    {"^(%d+)%% increased Critical Damage Bonus with Spears$","CritMultiplier",bit.bor(ModFlag.Spear,ModFlag.Hit),5,10},
  }
end
-- CalcSetup adds a single positive WeaponSet condition to every modifier
-- on a weapon-specific node. Common nodes must remain unconditional.
local function radiusTagMode(mod)
  if #mod==0 then return 0 end
  local tag=mod[1]
  assert(#mod==1 and type(tag)=="table" and tag.type=="Condition"
    and (tag.var=="WeaponSet1" or tag.var=="WeaponSet2"),"R2_ITEM_MOD_PARSE")
  for k in pairs(tag) do assert(k=="type" or k=="var","R2_ITEM_MOD_PARSE") end
  return tag.var=="WeaponSet1" and 1 or 2
end
local function timeLostTagMode(mod)
  local mode=radiusTagMode(mod)
  assert(mode~=1,"R2_ITEM_MOD_PARSE")
  return mode
end
local function verifyMartialRadius(b,env,node,item)
  local errorCode="R2_ITEM_MOD_PARSE"
  local lines={
    ["23% increased Effect of Small Passive Skills in Radius"]=true,
    ["Notable Passive Skills in Radius also grant 7% increased Critical Hit Chance"]=true,
    ["17% increased Effect of Notable Passive Skills in Radius"]=true,
    ["Small Passive Skills in Radius also grant 3% increased maximum Energy Shield"]=true,
    ["Upgrades Radius to Very Large"]=true,
  }
  assert(node.id==32763 and item.id==3 and b.spec.curAscendClass.internalId=="Monk1"
    and not b.itemsTab.activeItemSet.useSecondWeaponSet and not item.variantList and not item.mutated
    and not item.doubleCorrupted and item.jewelData.timeLostJewelRadiusOverride==4
    and #item.explicitModLines==5 and #item.modList==5 and #item.jewelData.funcList==4,errorCode)
  local callbacks={}
  for _,line in ipairs(item.explicitModLines) do
    assert(lines[line.line] and #line.modList==1 and not line.custom and not line.fractured
      and not line.mutated and not line.desecrated,errorCode)
    lines[line.line]=nil
    local mod=line.modList[1]
    assert(mod.type=="LIST" and type(mod.value)=="table",errorCode)
    if line.line=="Upgrades Radius to Very Large" then
      assert(mod.name=="JewelData" and mod.value.key=="timeLostJewelRadiusOverride" and mod.value.value==4,errorCode)
    else
      assert(mod.name=="JewelFunc" and mod.value.type=="Other" and type(mod.value.func)=="function"
        and not callbacks[mod.value.func],errorCode)
      callbacks[mod.value.func]=true
    end
  end
  for _,fn in ipairs(item.jewelData.funcList) do
    assert(fn.type=="Other" and callbacks[fn.func],errorCode)
    callbacks[fn.func]=nil
  end
  assert(next(callbacks)==nil,errorCode)
  for _,fn in ipairs(item.jewelData.funcList) do callbacks[fn.func]=true end
  local inRadius=env.spec.nodes[node.id].nodesInRadius[4]
  assert(type(inRadius)=="table" and next(inRadius) and #env.radiusJewelList==4,"R2_ITEM_CALC_SLOT")
  for _,rad in ipairs(env.radiusJewelList) do
    assert(rad.nodeId==node.id and rad.item==item and rad.nodes==inRadius and rad.type=="Other"
      and callbacks[rad.func] and (rad.effectScale==nil or rad.effectScale==1),"R2_ITEM_CALC_SLOT")
    callbacks[rad.func]=nil
  end
  local shapes={
    CritChance={8,"Notable",{}},
    EnergyShield={3,"Normal",{{type="Global"}}},
    JewelNotablePassiveSkillEffect={17,"Notable",{{type="GlobalEffect",effectType="Global",unscalable=true}}},
    JewelSmallPassiveSkillEffect={23,"Normal",{{type="GlobalEffect",effectType="Global",unscalable=true}}},
  }
  local function sameTag(tag,expected)
    if type(tag)~="table" then return false end
    for key,value in pairs(expected) do if tag[key]~=value then return false end end
    for key in pairs(tag) do if expected[key]==nil then return false end end
    return true
  end
  local function modifierMode(mod,shape)
    assert(shape and mod.type=="INC" and mod.value==shape[1] and mod.flags==0 and mod.keywordFlags==0,errorCode)
    local tags=shape[3]
    if #tags==1 then assert(sameTag(mod[1],tags[1]),errorCode) end
    local mode=#mod-#tags
    assert(mode==0 or (mode==1 and sameTag(mod[#mod],{type="Condition",var="WeaponSet1"})),errorCode)
    return mode
  end
  local source="Tree:"..node.id
  local affected,expected=array(),{Normal={[0]=0,[1]=0},Notable={[0]=0,[1]=0}}
  for nid,n in pairs(env.allocNodes) do
    local mods,seen,mode=0,{},n.allocMode or 0
    for _,mod in ipairs(n.finalModList) do
      if mod.source==source then
        local shape=shapes[mod.name]
        assert(not seen[mod.name] and modifierMode(mod,shape)==mode and n.type==shape[2],errorCode)
        seen[mod.name]=true
        mods=mods+1
      end
    end
    if mods>0 then
      local actual=b.spec.allocNodes[nid]
      assert(mods==2 and inRadius[nid] and actual and actual.type==n.type and (actual.allocMode or 0)==mode
        and not actual.isGrantedPassive and not actual.conqueredBy and (mode==0 or mode==1)
        and #affected<128,"R2_ITEM_CALC_SLOT")
      expected[n.type][mode]=expected[n.type][mode]+1
      affected[#affected+1]={id(nid),mode,n.type}
    end
  end
  assert(expected.Normal[0]+expected.Normal[1]>0 and expected.Notable[0]+expected.Notable[1]>0,errorCode)
  local actual={}
  for name,mods in pairs(env.modDB.mods) do
    for _,mod in ipairs(mods) do
      if mod.source==source then
        local shape=shapes[name]
        local mode=modifierMode(mod,shape)
        assert(env.modDB:EvalMod(mod,nil)==shape[1],errorCode)
        actual[name]=actual[name] or {[0]=0,[1]=0}
        actual[name][mode]=actual[name][mode]+1
      end
    end
  end
  for name,shape in pairs(shapes) do
    assert(actual[name] and actual[name][0]==expected[shape[2]][0] and actual[name][1]==expected[shape[2]][1],
      "R2_ITEM_BASE_DELTA")
  end
  table.sort(affected,ascending)
  return affected
end
function M.checkTimeLostTagProjection()
  assert(timeLostTagMode({})==0)
  assert(timeLostTagMode({{type="Condition",var="WeaponSet2"}})==2)
  for _,bad in ipairs({
    {{type="Condition",var="WeaponSet1"}},
    {{type="Condition",var="WeaponSet2",neg=true}},
    {{type="Condition",var="WeaponSet2",actor="enemy"}},
    {{type="Condition",var="WeaponSet2"},{type="Condition",var="Other"}},
    {{type="Multiplier",var="WeaponSet2"}},{{type="Condition",varList={"WeaponSet2"}}},
  }) do assert(not pcall(timeLostTagMode,bad),"R2_ITEM_MOD_PARSE") end
end
local function verifyTimeLost(b,env,node,item)
  local rules=timeLostRules()
  local rolls=array()
  local callbacks={}
  local override=false
  assert(not item.variantList and not item.mutated and not item.doubleCorrupted
    and #item.explicitModLines==5 and #item.modList==5
    and item.jewelData.timeLostJewelRadiusOverride==4
    and type(item.jewelData.funcList)=="table" and #item.jewelData.funcList==4,"R2_ITEM_MOD_PARSE")
  for _,line in ipairs(item.explicitModLines) do
    assert(#line.modList==1 and not line.custom and not line.fractured
      and not line.mutated and not line.desecrated,"R2_ITEM_MOD_PARSE")
    local mod=line.modList[1]
    if line.line=="Upgrades Radius to Very Large" then
      assert(not override and mod.name=="JewelData" and mod.type=="LIST"
        and type(mod.value)=="table" and mod.value.key=="timeLostJewelRadiusOverride"
        and mod.value.value==4,"R2_ITEM_MOD_PARSE")
      override=true
    else
      assert(not line.crafted and mod.name=="JewelFunc" and mod.type=="LIST"
        and type(mod.value)=="table" and mod.value.type=="Other"
        and type(mod.value.func)=="function" and not callbacks[mod.value.func],"R2_ITEM_MOD_PARSE")
      local inner=line.line:match("^Notable Passive Skills in Radius also grant (.+)$")
      local matched=false
      for i,rule in ipairs(rules) do
        local roll=inner and tonumber(inner:match(rule[1]))
        if roll then
          local parsed,extra=modLib.parseMod(inner)
          assert(not rolls[i] and roll>=rule[4] and roll<=rule[5]
            and not extra and type(parsed)=="table" and #parsed==1,"R2_ITEM_MOD_PARSE")
          local m=parsed[1]
          assert(m.name==rule[2] and m.type=="INC" and m.flags==rule[3]
            and m.keywordFlags==0 and m.value==roll and #m==0,"R2_ITEM_MOD_PARSE")
          rolls[i]=roll
          callbacks[mod.value.func]=i
          matched=true;break
        end
      end
      assert(matched,"R2_ITEM_MOD_PARSE")
    end
  end
  assert(override and #rolls==4,"R2_ITEM_MOD_PARSE")
  local finalFuncs,finalOverride={},0
  for _,mod in ipairs(item.modList) do
    assert(mod.type=="LIST" and type(mod.value)=="table","R2_ITEM_MOD_PARSE")
    if mod.name=="JewelData" then
      assert(mod.value.key=="timeLostJewelRadiusOverride" and mod.value.value==4,"R2_ITEM_MOD_PARSE")
      finalOverride=finalOverride+1
    else
      assert(mod.name=="JewelFunc" and mod.value.type=="Other"
        and callbacks[mod.value.func] and not finalFuncs[mod.value.func],"R2_ITEM_MOD_PARSE")
      finalFuncs[mod.value.func]=true
    end
  end
  assert(finalOverride==1,"R2_ITEM_MOD_PARSE")
  local nativeFuncs={}
  for _,func in ipairs(item.jewelData.funcList) do
    assert(func.type=="Other" and finalFuncs[func.func] and not nativeFuncs[func.func],"R2_ITEM_MOD_PARSE")
    nativeFuncs[func.func]=true
  end
  local calcSocket=env.spec.nodes[node.id]
  local inRadius=calcSocket and calcSocket.nodesInRadius and calcSocket.nodesInRadius[4]
  assert(type(inRadius)=="table" and next(inRadius),"R2_ITEM_CALC_SLOT_TREE")
  assert(type(env.radiusJewelList)=="table" and #env.radiusJewelList==4,"R2_ITEM_CALC_SLOT_ITEM")
  local activeFuncs={}
  for _,rad in ipairs(env.radiusJewelList) do
    assert(rad.nodeId==node.id and rad.item==item and rad.nodes==inRadius and rad.type=="Other"
      and nativeFuncs[rad.func] and not activeFuncs[rad.func]
      and (rad.effectScale==nil or rad.effectScale==1),"R2_ITEM_CALC_SLOT_ITEM")
    activeFuncs[rad.func]=true
  end
  local source="Tree:"..node.id
  -- Narrow extension for the source-reviewed Gemling socket and two exact
  -- weapon-set-2 notables. The JS verifier also binds it to the original XML
  -- digest. All other existing radius profiles still require common nodes.
  local fixedMode2=node.id==32763 and item.id==3 and b.spec.treeVersion=="0_5"
    and b.spec.curClassName=="Mercenary" and b.characterLevel==100
    and b.spec.curAscendClass.internalId=="Mercenary3"
    and b.itemsTab.activeItemSet.useSecondWeaponSet
  local function counts() return {[0]={0,0,0,0},[2]={0,0,0,0}} end
  local function countMod(mod,buckets)
    if mod.source~=source then return end
    for i,rule in ipairs(rules) do
      if mod.name==rule[2] and mod.flags==rule[3] then
        assert(mod.type=="INC" and mod.keywordFlags==0 and mod.value==rolls[i],
          "R2_ITEM_MOD_PARSE")
        local mode=timeLostTagMode(mod)
        assert(mode==0 or fixedMode2,"R2_ITEM_MOD_PARSE")
        if mode==2 then
          assert(env.modDB:Flag(nil,"Condition:WeaponSet2")
            and not env.modDB:Flag(nil,"Condition:WeaponSet1")
            and env.modDB:EvalMod(mod,nil)==mod.value,"R2_ITEM_CALC_SLOT_SELECTION")
        end
        buckets[mode][i]=buckets[mode][i]+1
        return
      end
    end
    assert(false,"R2_ITEM_MOD_PARSE")
  end
  local affected=array()
  local byMode={[0]=0,[2]=0}
  for nid,n in pairs(env.allocNodes) do
    local isAffected=inRadius[nid] and n.type=="Notable"
    local mode
    if isAffected then
      local actual=b.spec.allocNodes[nid]
      assert(actual and actual.type=="Notable" and not actual.ascendancyName
        and not actual.conqueredBy and not actual.isGrantedPassive
        and actual.isFreeAllocate==nil and #affected<128,"R2_ITEM_CALC_SLOT_TREE")
      mode=actual.allocMode or 0
      assert(mode==(n.allocMode or 0) and (mode==0 or
        (fixedMode2 and mode==2 and (nid==38342 or nid==47514))),"R2_ITEM_CALC_SLOT_TREE")
      affected[#affected+1]=id(nid)
      byMode[mode]=byMode[mode]+1
    end
    assert(type(n.finalModList)=="table","R2_ITEM_CALC_SLOT_RECORD")
    local perNode=counts()
    for _,mod in ipairs(n.finalModList) do countMod(mod,perNode) end
    for _,bucket in ipairs({0,2}) do
      for i=1,4 do
        assert(perNode[bucket][i]==(isAffected and mode==bucket and 1 or 0),"R2_ITEM_BASE_DELTA")
      end
    end
  end
  assert(#affected>0,"R2_ITEM_CALC_SLOT_TREE")
  -- Verify each source-specific count, including the native conditional
  -- distinction. Display-only unallocated nodes must never enter MAIN.
  local total=counts()
  for _,mods in pairs(env.modDB.mods) do
    for _,mod in ipairs(mods) do countMod(mod,total) end
  end
  for _,mode in ipairs({0,2}) do
    for i=1,4 do assert(total[mode][i]==byMode[mode],"R2_ITEM_BASE_DELTA") end
  end
  table.sort(affected)
  return affected,rolls
end
-- Prove the two independent radius callbacks in the original Deadeye
-- profile, their effect on allocated small/notable nodes and the MAIN DB.
local function verifyAgainstDarkness(b,env,node,item)
  local scope="R2_ITEM_MOD_PARSE"
  local latest=item.id==5
  local cold="Notable Passive Skills in Radius also grant Gain 4% of Damage as Extra Cold Damage"
  local other=latest and "Notable Passive Skills in Radius also grant Gain 4% of Damage as Extra Chaos Damage"
    or "Small Passive Skills in Radius also grant +4% to Lightning Resistance"
  local names={Notable={DamageGainAsCold=true}}
  if latest then names.Notable.DamageGainAsChaos=true else names.Normal={LightningResist=true} end
  assert(b.spec.treeVersion=="0_5" and b.spec.curAscendClass.internalId=="Ranger1"
    and node.id==32763 and not item.variantList and not item.mutated and not item.doubleCorrupted
    and #item.explicitModLines==2 and #item.modList==2 and type(item.jewelData.funcList)=="table"
    and #item.jewelData.funcList==2,scope)
  local function callback(mod)
    assert(type(mod)=="table" and mod.name=="JewelFunc" and mod.type=="LIST"
      and mod.flags==0 and mod.keywordFlags==0 and #mod==0 and type(mod.source)=="string"
      and type(mod.value)=="table" and mod.value.type=="Other" and type(mod.value.func)=="function",scope)
    return mod.value.func
  end
  local callbacks,seen={},{}
  for _,line in ipairs(item.explicitModLines) do
    assert((line.line==cold or line.line==other) and not seen[line.line] and #line.modList==1 and not line.custom and not line.crafted
      and not line.fractured and not line.mutated and not line.desecrated,scope)
    local mod=line.modList[1]
    local func=callback(mod)
    assert(not callbacks[func],scope)
    seen[line.line]=true
    callbacks[func]=mod.source
  end
  local tracked={}
  for _,mod in ipairs(item.modList) do
    local func=callback(mod)
    assert(callbacks[func]==mod.source and not tracked[func],scope)
    tracked[func]=true
  end
  for _,func in ipairs(item.jewelData.funcList) do
    assert(func.type=="Other" and tracked[func.func],scope)
    tracked[func.func]=nil
  end
  assert(next(tracked)==nil,scope)
  local calcSocket=env.spec.nodes[node.id]
  local inRadius=calcSocket and calcSocket.nodesInRadius and calcSocket.nodesInRadius[1]
  assert(type(inRadius)=="table" and next(inRadius),"R2_ITEM_CALC_SLOT_TREE")
  assert(type(env.radiusJewelList)=="table" and #env.radiusJewelList==2,"R2_ITEM_CALC_SLOT_ITEM")
  for _,rad in ipairs(env.radiusJewelList) do
    assert(rad.nodeId==node.id and rad.item==item and rad.nodes==inRadius and rad.type=="Other"
      and callbacks[rad.func] and not tracked[rad.func]
      and (rad.effectScale==nil or rad.effectScale==1),"R2_ITEM_CALC_SLOT_ITEM")
    tracked[rad.func]=true
  end
  local source="Tree:"..node.id
  local function checkMod(mod)
    local name,mode=mod.name,radiusTagMode(mod)
    assert((names.Notable[name] or (names.Normal and names.Normal[name])) and mod.type=="BASE"
      and mod.flags==0 and mod.keywordFlags==0 and mod.value==4,scope)
    local enabled=mode==0 or mode==(b.itemsTab.activeItemSet.useSecondWeaponSet and 2 or 1)
    assert((env.modDB:EvalMod(mod,nil) or 0)==(enabled and 4 or 0),"R2_ITEM_CALC_SLOT_SELECTION")
    return name,mode
  end
  local affected,expected=array(),{}
  local hits={}
  for nid,n in pairs(env.allocNodes) do
    local kind=inRadius[nid] and names[n.type] and not (n.type=="Normal" and n.isAttribute) and n.type
    local mode=n.allocMode or 0
    local nodeMods={}
    if kind then
      local actual=b.spec.allocNodes[nid]
      assert(actual and actual.type==kind and (actual.allocMode or 0)==mode and not actual.ascendancyName
        and not actual.conqueredBy and not actual.isGrantedPassive and actual.isFreeAllocate==nil
        and #affected<128,"R2_ITEM_CALC_SLOT_TREE")
      affected[#affected+1]={id(nid),mode,kind}
      for name in pairs(names[kind]) do
        local key=name..":"..mode
        expected[key]=(expected[key] or 0)+1
        nodeMods[name]=true
      end
      hits[kind]=true
    end
    for _,mod in ipairs(n.finalModList) do
      if mod.source==source then
        local name,actualMode=checkMod(mod)
        assert(nodeMods[name] and actualMode==mode,"R2_ITEM_BASE_DELTA")
        nodeMods[name]=nil
      end
    end
    assert(next(nodeMods)==nil,"R2_ITEM_BASE_DELTA")
  end
  assert((latest or hits.Normal) and hits.Notable,"R2_ITEM_CALC_SLOT_TREE")
  for _,mods in pairs(env.modDB.mods) do
    for _,mod in ipairs(mods) do
      if mod.source==source then
        local name,mode=checkMod(mod)
        local key=name..":"..mode
        assert(expected[key] and expected[key]>0,"R2_ITEM_BASE_DELTA")
        expected[key]=expected[key]-1
      end
    end
  end
  for _,count in pairs(expected) do assert(count==0,"R2_ITEM_BASE_DELTA") end
  table.sort(affected,ascending)
  return affected,latest
end
-- Narrow ordinary, Heart, and single Time-Lost profiles.
-- Actual inclusion in the main calculation is mandatory; refusal yields no stats.
local infernalistMinionLines = {
  ["Minions deal 14% increased Damage"] = {"Damage",14},
  ["Minions have 2% increased Attack and Cast Speed"] = {"Speed",2},
}
local function matchesScopedMinionMod(mod,rule,source)
  if mod.name~="MinionModifier" or mod.type~="LIST" or mod.source~=source or
    mod.flags~=0 or mod.keywordFlags~=0 or #mod~=0 or type(mod.value)~="table" then return false end
  local nested=mod.value.mod
  if type(nested)~="table" then return false end
  for key in pairs(mod.value) do if key~="mod" then return false end end
  return nested.name==rule[1] and nested.type=="INC" and nested.value==rule[2]
    and nested.source==source and nested.flags==0 and nested.keywordFlags==0 and #nested==0
end
local function scopedMinionJewel(item,env)
  local rules,source={},nil
  for _,line in ipairs(item.explicitModLines) do
    local rule=infernalistMinionLines[line.line]
    if rule then
      local mod=line.modList[1]
      source=source or mod.source
      assert(type(source)=="string" and not rules[rule[1]] and #line.modList==1 and not line.custom
        and not line.crafted and not line.fractured and not line.mutated and not line.desecrated
        and matchesScopedMinionMod(mod,rule,source),"R2_ITEM_MOD_PARSE")
      rules[rule[1]]=rule
    end
  end
  if not source then return false end
  assert(rules.Damage and rules.Speed,"R2_ITEM_MOD_PARSE")
  local remaining={Damage=true,Speed=true}
  for _,mod in ipairs(item.modList) do
    if mod.type=="LIST" then
      local nested=type(mod.value)=="table" and mod.value.mod
      local name=type(nested)=="table" and nested.name
      assert(name and remaining[name] and matchesScopedMinionMod(mod,rules[name],source),"R2_ITEM_MOD_PARSE")
      remaining[name]=nil
    end
  end
  assert(next(remaining)==nil,"R2_ITEM_MOD_PARSE")
  local active={Damage=true,Speed=true}
  for _,mod in ipairs(env.player.modDB.mods.MinionModifier or {}) do
    if mod.source==source then
      local nested=type(mod.value)=="table" and mod.value.mod
      local name=type(nested)=="table" and nested.name
      assert(name and active[name] and matchesScopedMinionMod(mod,rules[name],source),"R2_ITEM_MOD_PARSE")
      active[name]=nil
    end
  end
  assert(next(active)==nil,"R2_ITEM_MOD_PARSE")
  return true
end
local function verifyActiveJewelMods(item,env,expectedCount,deadeye)
  assert(item and item.type=="Jewel" and item.baseName=="Sapphire" and item.rarity=="RARE"
    and (not item.corrupted or (deadeye and item.id==1)) and not item.mirrored and not item.sanctified and not item.jewelRadiusIndex
    and type(item.modList)=="table" and #item.modList==expectedCount,"R2_ITEM_IDENTITY")
  local source=item.modList[1].source
  assert(type(source)=="string","R2_ITEM_MOD_PARSE")
  local function tagKind(mod)
    if #mod==0 then return "None" end
    if #mod~=1 or type(mod[1])~="table" then return nil end
    local tag=mod[1]
    local count=0
    for _ in pairs(tag) do count=count+1 end
    if tag.type=="Global" and count==1 then return "Global" end
    if item.id==18 and tag.type=="Condition" and tag.var=="Shapeshifted" and count==2 then return "Shapeshifted" end
    if item.id==18 and tag.type=="PercentStat" and tag.stat=="Life" and tag.percent==1 and count==3 then
      return "LifeOnKill"
    end
    if item.id==10 and tag.type=="PercentStat" and tag.stat=="EnergyShield" and tag.percent=="6" and count==3 then
      return "AilmentThreshold"
    end
    if deadeye and item.id==1 and tag.type=="Condition" and tag.var=="CriticalStrike" and count==2 then
      return "CriticalStrike"
    end
    if item.id==2 and tag.type=="PercentStat" and tag.stat=="Mana" and tag.percent==2 and count==3 then
      return "ManaOnKill"
    end
  end
  local checked={}
  for _,mod in ipairs(item.modList) do
    local tag=tagKind(mod)
    local numeric=(mod.type=="INC" or ((tag=="LifeOnKill" or tag=="AilmentThreshold" or tag=="ManaOnKill")
      and mod.name==tag and mod.type=="BASE") or (deadeye and item.id==6 and mod.name=="ColdPenetration" and mod.type=="BASE"))
      and type(mod.value)=="number" and mod.value==mod.value and math.abs(mod.value)<math.huge
    local minion=deadeye and item.id==7 and matchesScopedMinionMod(mod,{"Damage",7},source)
    assert(mod.source==source and (numeric or minion),"R2_ITEM_MOD_PARSE")
    assert(tag,"R2_ITEM_MOD_PARSE")
    local matched=0
    for _,active in ipairs(env.player.modDB.mods[mod.name] or {}) do
      if active.source==source and active.type==mod.type and (active.value==mod.value or
          (minion and matchesScopedMinionMod(active,{"Damage",7},source))) and active.flags==mod.flags
          and active.keywordFlags==mod.keywordFlags and tagKind(active)==tag then
        assert(not checked[active],"R2_ITEM_MOD_PARSE")
        checked[active]=true
        matched=matched+1
      end
    end
    assert(matched==1,"R2_ITEM_MOD_PARSE")
  end
  for _,mods in pairs(env.player.modDB.mods) do
    for _,active in ipairs(mods) do
      if active.source==source then assert(checked[active],"R2_ITEM_MOD_PARSE") end
    end
  end
end
local function verifyPassiveGrant(spec,env,item,slotName,valueMatches,nodeIds)
  local grants=0
  for _,mod in ipairs(item.modList) do
    if mod.name=="GrantedPassive" then
      assert(mod.type=="LIST" and valueMatches(mod.value) and mod.flags==0 and mod.keywordFlags==0
        and #mod==0,"R2_ITEM_MOD_PARSE")
      local resolved=spec:ResolveGrantedPassiveNodes(mod.value)
      assert(#resolved==#nodeIds,"R2_ITEM_MOD_PARSE")
      local ids={}
      for _,node in ipairs(resolved) do ids[node.id]=true end
      for _,nodeId in ipairs(nodeIds) do assert(ids[nodeId],"R2_ITEM_MOD_PARSE") end
      local activeGrants=0
      for _,active in ipairs(env.player.modDB.mods.GrantedPassive or {}) do
        if active.source==mod.source then
          assert(active.type==mod.type and valueMatches(active.value) and active.sourceSlot==slotName
            and active.flags==0 and active.keywordFlags==0 and #active==0,"R2_ITEM_MOD_PARSE")
          activeGrants=activeGrants+1
        end
      end
      assert(activeGrants==1,"R2_ITEM_MOD_PARSE")
      grants=grants+1
    end
  end
  assert(grants==1,"R2_ITEM_MOD_PARSE")
end
local function verifyGrantedSocket(spec,tab,env,nodeId,jewelId)
  local node=spec.allocNodes[nodeId]
  local jewel=env.player.itemList["Jewel "..nodeId]
  assert(node and node.alloc and node.sinister and node.isGrantedPassive and node.isFreeAllocate~=nil
    and env.allocNodes[nodeId]==node and jewel and jewel==tab.items[jewelId],"R2_ITEM_SLOT")
  return jewel
end
local function zarokhsGift(value) return value=="zarokh's gift" end
local function twoSinister(value)
  if type(value)~="table" or value.type~="SinisterJewelSockets" or value.count~=2 then return false end
  for key in pairs(value) do if key~="type" and key~="count" then return false end end
  return true
end
-- The host admits independently verified socket rows at exact corpus digests.
local function extraSockets(b)
  local tab,spec,env=b.itemsTab,b.spec,b.calcsTab.mainEnv
  local slot=tab.slots["Gloves Jewel Socket 1"]
  local helmet,gloves=env.player.itemList.Helmet,env.player.itemList.Gloves
  if not slot or not slot.selItemId or slot.selItemId==0 then
    if finalInfernalistContract(spec) then
      local voices=env.player.itemList["Jewel 32763"]
      assert(helmet and helmet==tab.items[19] and helmet.baseName=="Runemastered Armoured Cap"
        and voices and voices==tab.items[6] and voices.title=="Voices" and voices.corrupted,"R2_ITEM_IDENTITY")
      verifyPassiveGrant(spec,env,helmet,"Helmet",zarokhsGift,{11184})
      verifyPassiveGrant(spec,env,voices,"Jewel",twoSinister,{26178,62152})
      local grants={{11184,19,1,null},{26178,6,9,32763},{62152,6,4,32763}}
      for _,row in ipairs(grants) do verifyGrantedSocket(spec,tab,env,row[1],row[3]) end
      dofile(sourceDir.."observe-final-snapshots.lua").infernalistEquipment(env)
      return {grants,null}
    end
    local voices=env.player.itemList["Jewel 60735"]
    if not (spec.curAscendClass and spec.curAscendClass.internalId=="Ranger1" and helmet and helmet.id==19
      and voices and voices.id==3 and voices.title=="Voices") then return nil end
    assert(helmet==tab.items[19] and helmet.baseName=="Ancestral Tiara" and tab.activeItemSet.Helmet.selItemId==19
      and voices==tab.items[3] and voices.corrupted,"R2_ITEM_SLOT")
    verifyPassiveGrant(spec,env,helmet,"Helmet",zarokhsGift,{11184})
    verifyPassiveGrant(spec,env,voices,"Jewel",twoSinister,{26178,62152})
    local grants={{11184,19,7,null},{26178,3,6,60735},{62152,3,1,60735}}
    for _,row in ipairs(grants) do
      local jewel=verifyGrantedSocket(spec,tab,env,row[1],row[3])
      assert((not not jewel.corrupted)==(row[3]==1),"R2_ITEM_IDENTITY")
      verifyActiveJewelMods(jewel,env,4,true)
    end
    return {grants,null}
  end
  local jewel=env.player.itemList[slot.slotName]
  local set=tab.activeItemSet
  local oracle=slot.selItemId==20
  local profile=({
    [20]={21,"Sirenscale Gloves",5},[18]={19,"Runeforged Secured Wraps",4},[10]={11,"Fists of Stone",5},
    [28]={29,"Runeforged Sirenscale Gloves",5},
  })[slot.selItemId]
  assert(profile,"R2_ITEM_SLOT")
  local gloveId,jewelId,base=profile[1],slot.selItemId,profile[2]
  assert(slot.slotName=="Gloves Jewel Socket 1" and slot.slotNum==1
    and slot.parentSlot==tab.slots.Gloves and not slot.inactive and slot.selItemId==jewelId
    and set==tab.itemSets[tab.activeItemSetId] and set[slot.slotName].selItemId==jewelId
    and set.Gloves.selItemId==gloveId
    and gloves and gloves==tab.items[gloveId] and gloves.baseName==base
    and gloves.jewelSocketCount==1 and gloves.socketedJewelEffectModifier==1
    and gloves.runes and gloves.runes[1]=="Cadigan's Epiphany"
    and jewel and jewel==tab.items[jewelId] and tab:IsItemValidForSlot(jewel,slot.slotName),"R2_ITEM_SLOT")
  if jewelId==28 then
    assert(finalOracleContract(spec) and helmet and helmet==tab.items[20] and helmet.baseName=="Ancestral Tiara"
      and set.Helmet.selItemId==20,"R2_ITEM_IDENTITY")
    local voices=env.player.itemList["Jewel 55190"]
    assert(voices and voices==tab.items[9] and voices.title=="Voices" and voices.corrupted,"R2_ITEM_IDENTITY")
    verifyPassiveGrant(spec,env,helmet,"Helmet",zarokhsGift,{11184})
    verifyPassiveGrant(spec,env,voices,"Jewel",twoSinister,{26178,62152})
    local grants={{11184,20,5,null},{26178,9,10,55190},{62152,9,12,55190}}
    for _,row in ipairs(grants) do verifyGrantedSocket(spec,tab,env,row[1],row[3]) end
    dofile(sourceDir.."observe-final-snapshots.lua").oracleGlove(env,jewel)
    return {grants,{gloveId,jewelId}}
  end
  verifyActiveJewelMods(jewel,env,profile[3])
  if not oracle then return {null,{gloveId,jewelId}} end
  local treeJewel=verifyGrantedSocket(spec,tab,env,11184,4)
  assert(set.Helmet.selItemId==23 and helmet and helmet==tab.items[23] and helmet.baseName=="Kamasan Tiara","R2_ITEM_SLOT")
  verifyPassiveGrant(spec,env,helmet,"Helmet",zarokhsGift,{11184})
  verifyActiveJewelMods(treeJewel,env,4)
  return {{{11184,23,4,null}},{gloveId,jewelId}}
end
function M.treeJewels(b,grants)
  local spec,tab=b.spec,b.itemsTab
  local env=b.calcsTab.mainEnv
  local rows,seen,used=array(),{},{}
  local heartCount,radiusCount=0,0
  local varashta=varashtaContract(spec)
  local varashtaProof=varashta and dofile(sourceDir.."observe-varashta.lua")
  local oracleFinal=finalOracleContract(spec)
  local infernalistFinal=finalInfernalistContract(spec)
  local finalProof=(oracleFinal or infernalistFinal) and dofile(sourceDir.."observe-final-snapshots.lua")
  local active={}
  for _,nodeId in ipairs(tab.activeSocketList or {}) do active[nodeId]=true end
  for nodeId,itemId in pairs(spec.jewels) do
    if itemId~=0 then
      local node=spec.allocNodes[nodeId]
      local baseNode=spec.tree.nodes[nodeId]
      local slot=tab.sockets[nodeId]
      local item=tab.items[itemId]
      local granted
      for _,row in ipairs(grants or {}) do if nodeId==row[1] and itemId==row[3] then granted=true end end
      assert(#rows<64 and integer(nodeId,1,2147483647) and integer(itemId,1,2147483647)
        and not used[itemId] and node and baseNode and node==spec.nodes[nodeId]
        and node.alloc and node.type=="Socket" and baseNode.type=="Socket"
        and (node.allocMode or 0)==0 and not node.ascendancyName
        and not (node.expansionJewel and node.expansionJewel.parent) and not node.containJewelSocket and not node.charmSocket
        and (granted or (not node.sinister and not node.isGrantedPassive and node.isFreeAllocate==nil))
        and not node.conqueredBy and active[nodeId] and slot and not slot.inactive
        and slot.nodeId==nodeId and slot.slotName=="Jewel "..nodeId and tab.slots[slot.slotName]==slot
        and slot.selItemId==itemId,"R2_ITEM_SLOT")
      local voices=grants and #grants==3 and nodeId==60735 and itemId==3 and item and item.corrupted
        and item.title=="Voices" and item.baseName=="Sapphire" and item.rarity=="UNIQUE"
      assert(item and item.id==itemId and item.base and item.base.type=="Jewel" and item.type=="Jewel"
        and not item.clusterJewel and (not item.corrupted or varashta or finalProof or voices or (granted and nodeId==62152 and itemId==1))
        and not item.mirrored and not item.sanctified
        and tab:IsItemValidForSlot(item,slot.slotName),"R2_ITEM_IDENTITY")
      -- CalcSetup removes a duplicate Heart from MAIN once the unique limit
      -- disables it. Check the native limit flag before MAIN readback.
      assert(not (item.title=="Heart of the Well" and item.limit==1 and item.jewelData
        and item.jewelData.limitDisabled),"R2_ITEM_IDENTITY")
      assert(env.allocNodes[nodeId],"R2_ITEM_CALC_SLOT_TREE")
      assert(env.player.itemList[slot.slotName]==item,"R2_ITEM_CALC_SLOT_SELECTION")
      seen[nodeId]=itemId;used[itemId]=true
      if varashtaProof then
        rows[#rows+1]=varashtaProof.verify(b,env,node,item)
      elseif oracleFinal then
        rows[#rows+1]=finalProof.oracleJewel(env,node,item)
      elseif infernalistFinal then
        rows[#rows+1]=finalProof.infernalistJewel(spec,env,node,item)
      else
        local plain=not item.base.subType and not item.jewelRadiusIndex
        local ordinary=plain and (item.baseName=="Ruby" or item.baseName=="Emerald" or item.baseName=="Sapphire")
          and (item.rarity=="MAGIC" or item.rarity=="RARE") and not item.limit
        local heart=plain and item.baseName=="Diamond" and item.rarity=="UNIQUE"
          and item.title=="Heart of the Well" and item.limit==1
        local radius=item.baseName=="Time-Lost Emerald" and item.rarity=="RARE"
          and item.base.subType=="Radius" and item.jewelRadiusIndex==4 and not item.limit
        local darkness=item.baseName=="Time-Lost Diamond" and item.rarity=="UNIQUE"
          and item.title=="Against the Darkness" and item.base.subType=="Radius" and item.jewelRadiusIndex==1 and item.limit==1
        local sapphire=item.baseName=="Time-Lost Sapphire" and item.rarity=="RARE" and item.base.subType=="Radius"
          and item.jewelRadiusIndex==4 and not item.limit
        assert(ordinary or heart or radius or darkness or sapphire or voices,"R2_ITEM_IDENTITY")
        if radius or darkness or sapphire then
          radiusCount=radiusCount+1
          assert(radiusCount==1,"R2_ITEM_IDENTITY")
        end
        if heart then heartCount=heartCount+1 end
        if heart or darkness then
          assert(heartCount<=1 and not env.configInput.ignoreJewelLimits
            and type(item.jewelData)=="table" and not item.jewelData.limitDisabled
            and not (env.itemWarnings and env.itemWarnings.jewelLimitWarning),"R2_ITEM_IDENTITY")
        end
        assert(type(item.jewelData)=="table" and type(item.grantedSkills)=="table"
          and #item.grantedSkills==0 and type(item.modList)=="table"
          and #item.modList>0 and #item.modList<=128,"R2_ITEM_MOD_PARSE")
        for k,v in pairs(item.jewelData) do
          assert((k=="fromNothingKeystones" and type(v)=="table" and next(v)==nil)
            or ((radius or darkness or sapphire) and k=="funcList")
            or ((radius or sapphire) and k=="timeLostJewelRadiusOverride"),"R2_ITEM_MOD_PARSE")
        end
        -- Initial narrow numeric-only, non-corrupted profile. No claim that
        -- this is full item legality or semantic support for every affix.
        for _,key in ipairs({"implicitModLines","enchantModLines","runeModLines","buffModLines","classRequirementModLines"}) do
          local list=item[key]
          assert(type(list)=="table" and #list==0,"R2_ITEM_MOD_PARSE")
        end
        assert(type(item.explicitModLines)=="table" and #item.explicitModLines>=1
          and #item.explicitModLines<=6,"R2_ITEM_MOD_PARSE")
        local martial=b.spec.curAscendClass and b.spec.curAscendClass.internalId=="Monk1"
          and tab.slots["Gloves Jewel Socket 1"] and tab.slots["Gloves Jewel Socket 1"].selItemId==10
        local unresolvedPrefix=false
        for _,line in ipairs(item.explicitModLines) do
          assert(type(line.modList)=="table" and #line.modList>0 and not line.variantList,"R2_ITEM_MOD_PARSE")
          if line.extra then
            local mod=line.modList[1]
            assert(martial and itemId==1 and nodeId==61419 and not unresolvedPrefix
              and line.line=="48% increased Effect of Prefixes" and line.extra=="  of Prefixes "
              and #line.modList==1 and mod.name=="LocalEffect" and mod.type=="INC" and mod.value==48
              and mod.flags==0 and mod.keywordFlags==0 and #mod==0 and not mod.source,"R2_ITEM_MOD_PARSE")
            unresolvedPrefix=true
          end
        end
        local scopedMinion=ordinary and item.baseName=="Sapphire" and item.rarity=="RARE" and scopedMinionJewel(item,env)
        if not radius and not darkness and not sapphire and not voices and not granted then
          for _,mod in ipairs(item.modList) do
            assert((scopedMinion and mod.name=="MinionModifier" and mod.type=="LIST")
              or ((mod.type=="BASE" or mod.type=="INC" or mod.type=="MORE")
              and type(mod.value)=="number" and mod.value==mod.value and math.abs(mod.value)<math.huge
              and mod.name~="GrantedPassive"),"R2_ITEM_MOD_PARSE")
          end
        end
        if heart then verifyHeartMods(item,env) end
        local row={id(nodeId),id(itemId),item.baseName,item.rarity}
        if voices then row[5]="CORRUPTED_VOICES_TWO_SOCKETS" end
        if granted and nodeId==62152 and itemId==1 then row[5]="CORRUPTED_SAPPHIRE_CRITICAL_AILMENTS" end
        if martial and itemId==1 then
          assert(unresolvedPrefix,"R2_ITEM_MOD_PARSE")
          verifyActiveJewelMods(item,env,5)
          row[5]="PREFIX_EFFECT_UNMODELED"
        end
        if martial and itemId==2 then verifyActiveJewelMods(item,env,4) end
        if scopedMinion then row[5]="SCOPED_SAPPHIRE_MINION_MODIFIERS" end
        if heart then row[5]="HEART_OF_THE_WELL" end
        if darkness then
          local affected,latest=verifyAgainstDarkness(b,env,node,item)
          row[5]=latest and "AGAINST_THE_DARKNESS_DEADEYE" or "AGAINST_THE_DARKNESS_SMALL"
          row[6]=affected
        end
        if radius then
          row[5]="TIME_LOST_EMERALD_VERY_LARGE"
          row[6],row[7]=verifyTimeLost(b,env,node,item)
        end
        if sapphire then
          row[5]="TIME_LOST_SAPPHIRE_MARTIAL"
          row[6]=verifyMartialRadius(b,env,node,item)
        end
        rows[#rows+1]=row
      end
    end
  end
  for nodeId,slot in pairs(tab.sockets) do
    if slot.selItemId and slot.selItemId~=0 then assert(seen[nodeId]==slot.selItemId,"R2_ITEM_SLOT") end
  end
  table.sort(rows,ascending)
  return rows
end
-- Actual identities that distinguish missing item bases or silent gem variant
-- fallback. Only trusted data identifiers; never emit raw item content.
function M.nativeIdentity(b)
  -- Primary ascendancy is independently observed in the calculation context.
  -- Secondary ascendancy remains outside this managed inspection profile.
  assert(b.spec.curSecondaryAscendClassId==nil or b.spec.curSecondaryAscendClassId==0,
    "R2_UNEXPECTED_FIXTURE")
  local inventory,groups=array(),array()
  local seen={}
  for itemId,item in pairs(b.itemsTab.items) do
    assert(#inventory<4096 and item.id==itemId and item.base,
      "R2_ITEM_READBACK")
    inventory[#inventory+1]=id(itemId)
    seen[itemId]=true
  end
  table.sort(inventory)
  assert(#b.itemsTab.itemOrderList==#inventory,"R2_ITEM_READBACK")
  for _, itemId in ipairs(b.itemsTab.itemOrderList) do
    assert(seen[itemId],"R2_ITEM_READBACK")
    seen[itemId]=nil
  end
  for _, g in ipairs(b.skillsTab.socketGroupList) do
    assert(#groups<128 and #g.gemList<=32,"R2_GEM_READBACK")
    local gems=array()
    for _, gem in ipairs(g.gemList) do
      local gd=gem.gemData
      gems[#gems+1]={text(gd and gd.gameId),text(gd and gd.variantId)}
    end
    groups[#groups+1]={g.source~=nil,gems}
  end
  -- Exact catalog cardinality/order and active object identity. Do not
  -- expose saved titles or claim inactive-set numerical/semantic parity.
  local function catalog(list,byId,activeId,active)
    assert(#list>=1 and #list<=30,"R2_UNEXPECTED_FIXTURE")
    local ids,seen=array(),{}
    for _,key in ipairs(list) do
      assert(byId[key] and byId[key].id==key and not seen[key],"R2_UNEXPECTED_FIXTURE")
      ids[#ids+1]=id(key)
      seen[key]=true
    end
    for key in pairs(byId) do assert(seen[key],"R2_UNEXPECTED_FIXTURE") end
    assert(seen[activeId] and byId[activeId]==active,"R2_UNEXPECTED_FIXTURE")
    return ids
  end
  local tree,skills,items=b.treeTab,b.skillsTab,b.itemsTab
  assert(#tree.specList>=1 and #tree.specList<=30 and tree.specList[tree.activeSpec]==b.spec,
    "R2_UNEXPECTED_FIXTURE")
  local activeSkills=assert(skills.skillSets[skills.activeSkillSetId],"R2_GEM_READBACK")
  assert(activeSkills.socketGroupList==skills.socketGroupList,"R2_GEM_READBACK")
  local result={inventory,groups,{#tree.specList,
    catalog(skills.skillSetOrderList,skills.skillSets,skills.activeSkillSetId,activeSkills),
    catalog(items.itemSetOrderList,items.itemSets,items.activeItemSetId,items.activeItemSet)},M.attributeChoices(b)}
  local extra=extraSockets(b)
  local jewels=M.treeJewels(b,extra and extra[1])
  if #jewels>0 then result[5]=jewels end
  if extra then
    assert(#jewels>0,"R2_ITEM_SLOT")
    result[6]=extra
  end
  if varashtaContract(b.spec) then
    assert(not extra,"R2_ITEM_SLOT")
    result[6]=null
    result[7]=dofile(sourceDir.."observe-varashta.lua").minion(b.calcsTab.mainEnv)
  end
  return result
end
function M.encode(snapshot)
  local result=json.encode(snapshot)
  assert(type(result)=="string" and #result<=256*1024 and not result:find("[\r\n]"),
    "INVALID_STATS: STRUCTURE_OUTPUT")
  return result
end
return M
