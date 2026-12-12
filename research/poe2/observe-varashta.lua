-- SPDX-License-Identifier: GPL-3.0-only
-- Native evidence for the exact Varashta snapshot admitted by the host.
local M={}
local function emptyArray() return setmetatable({},{__jsontype="array"}) end
local function sameFields(value,expected)
  if type(value)~="table" then return false end
  for key,v in pairs(expected) do if value[key]~=v then return false end end
  for key in pairs(value) do if expected[key]==nil then return false end end
  return true
end
local function count(values)
  local n=0
  for _ in pairs(values) do n=n+1 end
  return n
end
local function fixed(key,value,mod)
  return mod.type=="LIST" and mod.flags==0 and mod.keywordFlags==0 and #mod==0
    and sameFields(mod.value,{key=key,value=value})
end
local function checkItemMod(env,item,name,validate)
  local itemMod
  for _,mod in ipairs(item.modList) do
    if mod.name==name then
      assert(not itemMod and validate(mod),"R2_ITEM_MOD_PARSE")
      itemMod=mod
    end
  end
  assert(itemMod and type(itemMod.source)=="string" and itemMod.sourceSlot=="Jewel","R2_ITEM_MOD_PARSE")
  local found=0
  for _,mod in ipairs(env.player.modDB.mods[name] or {}) do
    if mod.source==itemMod.source then
      assert(mod.sourceSlot=="Jewel" and validate(mod),"R2_ITEM_MOD_PARSE")
      found=found+1
    end
  end
  assert(found==1,"R2_ITEM_MOD_PARSE")
end
local function coverageLine(lines,text,modCount)
  local matches=0
  for _,line in ipairs(lines) do
    if line.line==text then
      assert(type(line.extra)=="string" and #line.extra>0 and #line.modList==modCount,"R2_ITEM_MOD_PARSE")
      matches=matches+1
    end
  end
  assert(matches==1,"R2_ITEM_MOD_PARSE")
end
local function fromNothing(b,env,node,item)
  local spec,tab=b.spec,b.itemsTab
  local main=env.player.itemList["Weapon 1"]
  local helmet=env.player.itemList.Helmet
  assert(node.id==21984 and item.id==1 and item.baseName=="Diamond" and item.rarity=="UNIQUE"
    and item.title=="From Nothing" and item.jewelRadiusIndex==1 and #item.modList==2
    and #item.explicitModLines==1 and item.explicitModLines[1].line:gsub("\r\n","\n")==
      "Passives in Radius of Mind Over Matter can be Allocated\nwithout being connected to your tree"
    and #item.explicitModLines[1].modList==2,"R2_ITEM_IDENTITY")
  checkItemMod(env,item,"JewelData",function(mod) return fixed("fromNothingKeystone","mind over matter",mod) end)
  checkItemMod(env,item,"FromNothingKeystones",function(mod) return fixed("mind over matter",true,mod) end)
  local keystone=spec.tree.keystoneMap["mind over matter"]
  assert(keystone and keystone.id==45918 and count(keystone.nodesInRadius[1])==58 and not spec.allocNodes[45918],
    "R2_ITEM_CALC_SLOT")
  assert(item.jewelData.fromNothingKeystone=="mind over matter"
    and sameFields(item.jewelData.fromNothingKeystones,{["mind over matter"]=true})
    and item.jewelData.funcList==nil,"R2_ITEM_CALC_SLOT")
  local active=0
  for _,rad in ipairs(env.radiusJewelList) do
    if rad.item==item then
      assert(rad.nodeId==node.id and type(rad.func)=="function" and rad.type=="Self"
        and rad.nodes==node.nodesInRadius[1] and count(rad.nodes)==45,"R2_ITEM_CALC_SLOT")
      active=active+1
    end
  end
  assert(active==1,"R2_ITEM_CALC_SLOT")
  local allocated=spec:NodesInIntuitiveLeapLikeRadius(node)
  assert(#allocated==17,"R2_ITEM_CALC_SLOT")
  local disconnected=emptyArray()
  for _,n in ipairs(allocated) do
    assert(spec.allocNodes[n.id]==n and env.allocNodes[n.id]==n and keystone.nodesInRadius[1][n.id],
      "R2_ITEM_CALC_SLOT")
    if not n.connectedToStart then
      assert(n.type=="Notable" and (n.allocMode or 0)==0 and not n.isGrantedPassive and n.isFreeAllocate==nil
        and #n.intuitiveLeapLikesAffecting==1 and n.intuitiveLeapLikesAffecting[1]==node,"R2_ITEM_CALC_SLOT")
      disconnected[#disconnected+1]={n.id,0,"Notable"}
    end
  end
  assert(#disconnected==9,"R2_ITEM_CALC_SLOT")
  assert(main and main==tab.items[9] and helmet and helmet==tab.items[13],"R2_ITEM_IDENTITY")
  coverageLine(main.explicitModLines,"+5 maximum stacks of Puppet Master",1)
  coverageLine(main.runeModLines,"30% reduced Mana Cost Efficiency of Command Skills",1)
  coverageLine(main.runeModLines,"Bonded: Temporary Minion Skills have +2 to Limit of Minions summoned",0)
  coverageLine(helmet.runeModLines,"Bonded: Minions Revive 8% faster",0)
  table.sort(disconnected,function(a,b) return a[1]<b[1] end)
  return {node.id,item.id,item.baseName,item.rarity,"FROM_NOTHING_VARASHTA",disconnected}
end
local function timeLost(b,env,node,item)
  assert(item.rarity=="RARE" and item.baseName=="Time-Lost Sapphire" and item.jewelRadiusIndex==4
    and item.jewelData.timeLostJewelRadiusOverride==4 and #item.jewelData.funcList==3
    and #item.explicitModLines==4 and not item.variantList and not item.doubleCorrupted,"R2_ITEM_IDENTITY")
  local first=item.id==2
  assert((first and node.id==7960 and #item.enchantModLines==0)
    or (item.id==3 and node.id==61419 and #item.enchantModLines==1),"R2_ITEM_SLOT")
  if not first then
    assert(#item.enchantModLines[1].modList==1,"R2_ITEM_MOD_PARSE")
    checkItemMod(env,item,"CorruptedBloodImmune",function(mod)
      return mod.type=="FLAG" and mod.value==true and mod.flags==0 and mod.keywordFlags==0 and #mod==0
    end)
  end
  local radius=node.nodesInRadius[4]
  assert(count(radius)==(first and 88 or 101),"R2_ITEM_CALC_SLOT")
  local callbacks={}
  for _,cb in ipairs(item.jewelData.funcList) do
    assert(cb.type=="Other" and type(cb.func)=="function" and not callbacks[cb.func],"R2_ITEM_MOD_PARSE")
    callbacks[cb.func]=true
  end
  for _,rad in ipairs(env.radiusJewelList) do
    if rad.item==item then
      assert(rad.nodeId==node.id and rad.nodes==radius and rad.type=="Other" and callbacks[rad.func]
        and (rad.effectScale==nil or rad.effectScale==1),"R2_ITEM_CALC_SLOT")
      callbacks[rad.func]=nil
    end
  end
  assert(next(callbacks)==nil,"R2_ITEM_CALC_SLOT")
  local source="Tree:"..node.id
  local direct=first and "Defences" or "PresenceArea"
  local chance=first and 12 or 10
  local function contribution(mod)
    assert(mod.flags==0 and mod.keywordFlags==0,"R2_ITEM_MOD_PARSE")
    if mod.name==direct then
      assert(mod.type=="INC" and mod.value==(first and 3 or 12),"R2_ITEM_MOD_PARSE")
      if first then assert(#mod==1 and sameFields(mod[1],{type="Global"}),"R2_ITEM_MOD_PARSE")
      else assert(#mod==0,"R2_ITEM_MOD_PARSE") end
      return direct
    end
    local nested=type(mod.value)=="table" and mod.value.mod
    assert(mod.name=="MinionModifier" and mod.type=="LIST" and #mod==0 and type(nested)=="table"
      and sameFields(mod.value,{mod=nested}) and nested.type=="INC" and nested.flags==0 and nested.keywordFlags==0
      and nested.source==source and #nested==0 and ((nested.name=="CritChance" and nested.value==chance)
        or (nested.name=="CritMultiplier" and nested.value==14)),"R2_ITEM_MOD_PARSE")
    return nested.name
  end
  local affected=emptyArray()
  for nodeId,n in pairs(env.allocNodes) do
    local seen={}
    for _,mod in ipairs(n.finalModList) do
      if mod.source==source then
        local name=contribution(mod)
        assert(not seen[name],"R2_ITEM_BASE_DELTA")
        seen[name]=true
      end
    end
    if next(seen) then
      assert(radius[nodeId] and n.type=="Notable" and (n.allocMode or 0)==0 and seen[direct] and seen.CritChance
        and seen.CritMultiplier,"R2_ITEM_BASE_DELTA")
      affected[#affected+1]={nodeId,0,"Notable"}
    end
  end
  assert(#affected==(first and 7 or 4),"R2_ITEM_BASE_DELTA")
  local totals={}
  for _,mods in pairs(env.player.modDB.mods) do
    for _,mod in ipairs(mods) do
      if mod.source==source then
        local name=contribution(mod)
        totals[name]=(totals[name] or 0)+1
      end
    end
  end
  assert(totals[direct]==#affected and totals.CritChance==#affected and totals.CritMultiplier==#affected,"R2_ITEM_BASE_DELTA")
  assert(env.minion and env.minion.modDB,"R2_ITEM_CALC_SLOT")
  for name,value in pairs({CritChance=chance,CritMultiplier=14}) do
    local total=0
    for _,mod in ipairs(env.minion.modDB.mods[name] or {}) do
      if mod.source==source then
        assert(mod.type=="INC" and mod.value==value and mod.flags==0 and mod.keywordFlags==0 and #mod==0,"R2_ITEM_MOD_PARSE")
        total=total+1
      end
    end
    assert(total==#affected,"R2_ITEM_BASE_DELTA")
  end
  table.sort(affected,function(a,b) return a[1]<b[1] end)
  return {node.id,item.id,item.baseName,item.rarity,"TIME_LOST_SAPPHIRE_VARASHTA",affected}
end
function M.verify(b,env,node,item)
  assert(item.corrupted and not item.mirrored and not item.sanctified and not item.clusterJewel,"R2_ITEM_IDENTITY")
  if item.id==1 then return fromNothing(b,env,node,item) end
  return timeLost(b,env,node,item)
end
function M.minion(env)
  local result=env.minion and env.minion.output
  assert(type(result)=="table","R2_ITEM_CALC_SLOT")
  local values={result.Life,result.AverageDamage,result.TotalDPS,result.Speed,result.CritChance}
  assert(#values==5,"R2_ITEM_CALC_SLOT")
  for i=1,5 do
    local value=values[i]
    assert(type(value)=="number" and value>=0 and value<math.huge,"R2_ITEM_CALC_SLOT")
  end
  return values
end
return M
