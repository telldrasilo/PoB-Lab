-- SPDX-License-Identifier: GPL-3.0-only
-- Jewel evidence for the exact final Oracle and Infernalist snapshots.
local M={}
local function matchValue(a,b,depth)
  if a==b then return true end
  if depth==0 or type(a)~="table" or type(b)~="table" then return false end
  for key,value in pairs(a) do if not matchValue(value,b[key],depth-1) then return false end end
  for key in pairs(b) do if a[key]==nil then return false end end
  return true
end
local function matchMod(actual,expected)
  if actual.name~=expected.name or actual.type~=expected.type or actual.flags~=expected.flags
    or actual.keywordFlags~=expected.keywordFlags or #actual~=#expected
    or not matchValue(actual.value,expected.value,5) then return false end
  for i=1,#actual do if not matchValue(actual[i],expected[i],5) then return false end end
  return true
end
local function checkSuffixEffect(item)
  local count=0
  for _,line in ipairs(item.explicitModLines) do
    if line.line:match("^%d+%% increased Effect of Suffixes$") then
      local mod=line.modList[1]
      assert(#line.modList==1 and mod.name=="LocalEffect" and mod.type=="INC"
        and type(line.extra)=="string" and #line.extra>0 and not mod.source,"R2_ITEM_MOD_PARSE")
      count=count+1
    end
  end
  assert(count==1,"R2_ITEM_MOD_PARSE")
end
local function checkMods(item,mods,scale)
  local raw,expected=new("ModList"),new("ModList")
  for _,mod in ipairs(item.modList) do
    if scale==1 then raw:AddMod(copyTable(mod,true)) else raw:MergeMod(copyTable(mod,true)) end
  end
  expected:ScaleAddList(raw,scale)
  local source=item.modList[1].source
  local seen={}
  for _,mod in ipairs(expected) do
    assert(mod.source==source and type(source)=="string","R2_ITEM_MOD_PARSE")
    local match
    for _,active in ipairs(mods[mod.name] or {}) do
      if active.source==source and not seen[active] and matchMod(active,mod) then
        match=active
        break
      end
    end
    assert(match,"R2_ITEM_BASE_DELTA")
    seen[match]=true
  end
  for _,list in pairs(mods) do
    for _,mod in ipairs(list) do
      if mod.source==source then assert(seen[mod],"R2_ITEM_BASE_DELTA") end
    end
  end
end
local function verifyRadius(env,node,item,scale,small,notable,affectedCount)
  local radius=node.nodesInRadius[4]
  local list=item.jewelData.funcList
  local count=small+notable
  assert(item.jewelRadiusIndex==4 and item.jewelData.timeLostJewelRadiusOverride==4
    and type(radius)=="table" and type(list)=="table" and #list==count and #item.explicitModLines==count+1,
    "R2_ITEM_CALC_SLOT")
  local funcs,checks={},{Normal=new("ModList"),Notable=new("ModList")}
  for _,cb in ipairs(list) do
    assert(cb.type=="Other" and type(cb.func)=="function" and not funcs[cb.func],"R2_ITEM_MOD_PARSE")
    funcs[cb.func]=true
  end
  for _,rad in ipairs(env.radiusJewelList) do
    if rad.item==item then
      assert(rad.nodeId==node.id and rad.nodes==radius and rad.type=="Other" and funcs[rad.func]
        and (rad.effectScale or 1)==scale,"R2_ITEM_CALC_SLOT")
      funcs[rad.func]=nil
    end
  end
  assert(next(funcs)==nil,"R2_ITEM_CALC_SLOT")
  for _,line in ipairs(item.explicitModLines) do
    assert(not line.extra and #line.modList==1,"R2_ITEM_MOD_PARSE")
    if line.line~="Upgrades Radius to Very Large" then
      local bonus=line.line:match("^Notable Passive Skills in Radius also grant (.+)$")
      local kind=bonus and "Notable" or "Normal"
      bonus=bonus or line.line:match("^Small Passive Skills in Radius also grant (.+)$")
      local parsed,extra=modLib.parseMod(assert(bonus,"R2_ITEM_MOD_PARSE"))
      assert(not extra and type(parsed)=="table" and #parsed==1,"R2_ITEM_MOD_PARSE")
      checks[kind]:ScaleAddList(parsed,scale)
    end
  end
  assert(#checks.Normal==small and #checks.Notable==notable,"R2_ITEM_MOD_PARSE")
  local source="Tree:"..node.id
  local affected=setmetatable({},{__jsontype="array"})
  local totals={}
  local function checkContribution(mod,expected)
    for _,shape in ipairs(expected) do
      if matchMod(mod,shape) then return shape.name..":"..shape.flags end
    end
    error("R2_ITEM_BASE_DELTA")
  end
  for nodeId,n in pairs(env.allocNodes) do
    local seen={}
    for _,mod in ipairs(n.finalModList) do
      if mod.source==source then
        assert(radius[nodeId] and checks[n.type] and (n.allocMode or 0)==0,"R2_ITEM_CALC_SLOT")
        local key=checkContribution(mod,checks[n.type])
        assert(not seen[key],"R2_ITEM_BASE_DELTA")
        seen[key]=true
        totals[key]=(totals[key] or 0)+1
      end
    end
    if next(seen) then
      for _,shape in ipairs(checks[n.type]) do assert(seen[shape.name..":"..shape.flags],"R2_ITEM_BASE_DELTA") end
      affected[#affected+1]={nodeId,0,n.type}
    end
  end
  assert(#affected==affectedCount,"R2_ITEM_BASE_DELTA")
  for _,rows in pairs(env.modDB.mods) do
    for _,mod in ipairs(rows) do
      if mod.source==source then
        local key
        for _,expected in pairs(checks) do
          for _,shape in ipairs(expected) do if matchMod(mod,shape) then key=shape.name..":"..shape.flags end end
        end
        assert(key and totals[key] and totals[key]>0 and env.modDB:EvalMod(mod,nil)==mod.value,"R2_ITEM_BASE_DELTA")
        totals[key]=totals[key]-1
      end
    end
  end
  for _,n in pairs(totals) do assert(n==0,"R2_ITEM_BASE_DELTA") end
  table.sort(affected,function(a,b) return a[1]<b[1] end)
  return affected
end
function M.oracleGlove(env,item)
  assert(item.id==28 and item.baseName=="Sapphire" and item.rarity=="RARE" and item.corrupted
    and #item.modList==5,"R2_ITEM_IDENTITY")
  checkMods(item,env.itemModDB.mods,1)
  checkSuffixEffect(item)
  local weapon,offhand,boots=env.player.itemList["Weapon 1"],env.player.itemList["Weapon 2"],env.player.itemList.Boots
  assert(weapon and weapon.id==26 and offhand and offhand.id==30 and boots and boots.id==32,"R2_ITEM_IDENTITY")
  local function checkUnparsed(item,prefix,total)
    local count=0
    for _,line in ipairs(item.runeModLines) do
      if line.line:match(prefix) and line.extra then
        assert(type(line.extra)=="string" and #line.extra>0 and #line.modList==0,"R2_ITEM_MOD_PARSE")
        count=count+1
      end
    end
    assert(count==total,"R2_ITEM_MOD_PARSE")
  end
  checkUnparsed(weapon,"^Bonded: ",5)
  checkUnparsed(offhand,"^Bonded: Minions have 50%% increased Cooldown Recovery Rate for Command Skills$",1)
  checkUnparsed(boots,"Movement Speed",1)
  checkUnparsed(boots,"Energy Shield Recharge Rate",1)
end
function M.oracleJewel(env,node,item)
  local id=item.id
  assert((not not item.corrupted)==(id~=2) and not item.mirrored and not item.sanctified and not item.clusterJewel
    and not item.variantList and not item.doubleCorrupted,"R2_ITEM_IDENTITY")
  assert(env.modDB.multipliers.CorruptedRareJewelEffect==0.48,"R2_ITEM_CALC_SLOT")
  local scale=item.rarity=="RARE" and not node.sinister and 1.48 or 1
  checkMods(item,env.itemModDB.mods,scale)
  if id==1 or (id>=5 and id<=8) or id==10 or id==12 then checkSuffixEffect(item) end
  if id==3 then
    assert(item.title=="The Adorned" and item.rarity=="UNIQUE" and item.baseName=="Diamond"
      and item.jewelData.corruptedRareJewelIncEffect==48 and not item.jewelData.limitDisabled,"R2_ITEM_IDENTITY")
  elseif id==9 then
    assert(item.title=="Voices" and item.rarity=="UNIQUE" and item.baseName=="Sapphire","R2_ITEM_IDENTITY")
  elseif id==2 then
    assert(item.title=="Heart of the Well" and item.rarity=="UNIQUE" and item.baseName=="Diamond"
      and #item.modList==5 and not item.jewelData.limitDisabled,"R2_ITEM_IDENTITY")
  end
  if id==4 or id==11 then
    assert(item.baseName=="Time-Lost Sapphire" and item.rarity=="RARE","R2_ITEM_IDENTITY")
    local wide=id==11
    return {node.id,id,item.baseName,item.rarity,"ORACLE_ADORNED_RADIUS",verifyRadius(env,node,item,1.48,wide and 1 or 0,4,wide and 14 or 15)}
  end
  return {node.id,id,item.baseName,item.rarity,"ORACLE_FINAL_JEWEL"}
end
local function disconnected(spec,env,node,geometry,total,affectedCount)
  local rows=setmetatable({},{__jsontype="array"})
  local eligible=spec:NodesInIntuitiveLeapLikeRadius(node)
  assert(#eligible==total,"R2_ITEM_CALC_SLOT")
  for _,n in ipairs(eligible) do
    assert(geometry[n.id] and spec.allocNodes[n.id]==n and env.allocNodes[n.id]==n,"R2_ITEM_CALC_SLOT")
    if not n.connectedToStart then
      local mode=n.allocMode or 0
      assert(#n.intuitiveLeapLikesAffecting==1 and n.intuitiveLeapLikesAffecting[1]==node and not n.isGrantedPassive
        and n.isFreeAllocate==nil and (mode==0 or mode==1 or mode==2),"R2_ITEM_CALC_SLOT")
      rows[#rows+1]={n.id,mode,n.type}
    end
  end
  assert(#rows==affectedCount,"R2_ITEM_CALC_SLOT")
  table.sort(rows,function(a,b) return a[1]<b[1] end)
  return rows
end
local function verifyInferenceRadius(spec,env,node,item,controlled)
  local own=node.nodesInRadius[item.jewelRadiusIndex]
  local active=0
  for _,rad in ipairs(env.radiusJewelList) do
    if rad.item==item then
      assert(rad.nodeId==node.id and rad.nodes==own and rad.type=="Self" and type(rad.func)=="function",
        "R2_ITEM_CALC_SLOT")
      active=active+1
    end
  end
  assert(active==1,"R2_ITEM_CALC_SLOT")
  local geometry,expected,populated,affected
  if controlled then
    assert(item.title=="Controlled Metamorphosis" and item.jewelRadiusIndex==11 and item.jewelData.intuitiveLeapLike
      and #item.modList==3,"R2_ITEM_IDENTITY")
    geometry,expected,populated,affected=own,56,10,5
  else
    assert(item.title=="From Nothing" and item.jewelRadiusIndex==1 and item.jewelData.fromNothingKeystone=="conduit"
      and matchValue(item.jewelData.fromNothingKeystones,{conduit=true},3) and #item.modList==2,"R2_ITEM_IDENTITY")
    local keystone=spec.tree.keystoneMap.conduit
    assert(keystone.id==33979 and not spec.allocNodes[33979],"R2_ITEM_CALC_SLOT")
    geometry,expected,populated,affected=keystone.nodesInRadius[1],59,11,9
  end
  local count=0
  for _ in pairs(geometry) do count=count+1 end
  assert(count==expected,"R2_ITEM_CALC_SLOT")
  return disconnected(spec,env,node,geometry,populated,affected)
end
local function checkGrantedNotable(spec,env,id,name,flags,value,tag)
  local node=env.allocNodes[id]
  assert(not spec.allocNodes[id] and node and node.type=="Notable","R2_ITEM_CALC_SLOT")
  local count=0
  for _,mod in ipairs(env.modDB.mods[name] or {}) do
    if mod.source=="Tree:"..id then
      assert(mod.type=="INC" and mod.value==value and mod.flags==0 and mod.keywordFlags==flags
        and #mod==(tag and 1 or 0) and matchValue(mod[1],tag,3),"R2_ITEM_MOD_PARSE")
      count=count+1
    end
  end
  assert(count==1,"R2_ITEM_BASE_DELTA")
end
local function checkMegalomaniac(spec,env,item)
  assert(item.title=="Megalomaniac" and #item.enchantModLines==2 and #item.modList==2,"R2_ITEM_IDENTITY")
  local grants={dynamism=3688,deterioration=14343}
  for _,mod in ipairs(item.modList) do
    local node=grants[mod.value]
    assert(mod.name=="GrantedPassive" and mod.type=="LIST" and node and mod.flags==0 and mod.keywordFlags==0 and #mod==0,
      "R2_ITEM_MOD_PARSE")
    local actual=spec:ResolveGrantedPassiveNodes(mod.value)
    assert(#actual==1 and actual[1].id==node,"R2_ITEM_CALC_SLOT")
    grants[mod.value]=nil
  end
  assert(next(grants)==nil,"R2_ITEM_CALC_SLOT")
  checkGrantedNotable(spec,env,3688,"Damage",0,40,{type="Condition",var="TriggeredSkillRecently"})
  checkGrantedNotable(spec,env,14343,"AilmentMagnitude",14680064,20)
end
local function checkPrism(env,item)
  local mod=item.modList[1]
  assert(item.title=="Prism of Belief" and #item.modList==1 and mod.name=="GemProperty" and mod.type=="LIST"
    and matchValue(mod.value,{key="level",keyOfScaledMod="value",keyword="spark",value=3},3),"R2_ITEM_MOD_PARSE")
  assert(env.player.mainSkill.activeEffect.grantedEffect.id=="CometPlayer"
    and env.player.mainSkill.activeEffect.level==38,"R2_ITEM_CALC_SLOT")
  local spark=0
  for _,skill in ipairs(env.player.activeSkillList) do
    if skill.activeEffect.grantedEffect.id=="SparkPlayer" and skill.activeEffect.level==39 then spark=spark+1 end
  end
  assert(spark==1,"R2_ITEM_CALC_SLOT")
end
function M.infernalistJewel(spec,env,node,item)
  local id=item.id
  assert((not not item.corrupted)==(id==2 or id==3 or id==6 or id==7)
    and not item.mirrored and not item.sanctified and not item.clusterJewel
    and not item.variantList and not item.doubleCorrupted,"R2_ITEM_IDENTITY")
  checkMods(item,env.itemModDB.mods,1)
  if id==1 or id==4 or id==9 then checkSuffixEffect(item) end
  if id==2 then checkMegalomaniac(spec,env,item) end
  if id==3 then checkPrism(env,item) end
  if id==5 or id==7 then
    local kind=id==5 and "CONTROLLED_METAMORPHOSIS_INFERNALIST" or "FROM_NOTHING_INFERNALIST"
    return {node.id,id,item.baseName,item.rarity,kind,verifyInferenceRadius(spec,env,node,item,id==5)}
  end
  if id==8 then
    return {node.id,id,item.baseName,item.rarity,"TIME_LOST_SAPPHIRE_INFERNALIST",verifyRadius(env,node,item,1,0,4,16)}
  end
  return {node.id,id,item.baseName,item.rarity,"INFERNALIST_FINAL_JEWEL"}
end
function M.infernalistEquipment(env)
  local byId={}
  for _,item in pairs(env.player.itemList) do byId[item.id]=item end
  local count=0
  for _,line in ipairs(byId[24].runeModLines) do
    if line.extra and line.line:match("^Bonded: ") then
      assert(#line.modList==0,"R2_ITEM_MOD_PARSE")
      count=count+1
    end
  end
  assert(count==5,"R2_ITEM_MOD_PARSE")
  local function hasUnparsed(lines,phrase,partial)
    for _,line in ipairs(lines) do
      if line.extra and line.line:find(phrase,1,true) and #line.modList==partial then return true end
    end
    return false
  end
  assert(hasUnparsed(byId[14].explicitModLines,"When you kill a Rare monster",0)
    and hasUnparsed(byId[11].explicitModLines,"Remnants can be collected",0),"R2_ITEM_MOD_PARSE")
  for _,id in ipairs({11,15,16,21,24,25}) do
    local item=byId[id]
    assert(hasUnparsed(item.explicitModLines,"Runic Ward",1) or hasUnparsed(item.implicitModLines,"Runic Ward",1),
      "R2_ITEM_MOD_PARSE")
  end
end
return M
