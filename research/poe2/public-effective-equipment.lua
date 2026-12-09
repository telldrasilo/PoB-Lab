-- SPDX-License-Identifier: GPL-3.0-only
-- Fixed original Gemling fixture: native MAIN equipment and consumable
-- inclusion, NOT general affix parity or real combat uptime.
local M={}
local gear={
  {"Weapon 1",15},{"Weapon 2",17},{"Helmet",11},{"Body Armour",10},
  {"Gloves",6},{"Boots",9},{"Amulet",18},{"Ring 1",5},{"Ring 2",19},{"Belt",14},
  {"Jewel 32763",3},{"Jewel 60735",1},{"Jewel 61834",2},
}
local flasks={8,7}
local charms={13,16,12}
local function check(v) assert(v,"R2_ITEM_READBACK") end
function M.verify(b)
  local env=assert(b.calcsTab.mainEnv,"R2_ITEM_READBACK")
  local tab=b.itemsTab
  check(env.mode=="MAIN" and env.mode_combat and tab.activeItemSet.useSecondWeaponSet
    and env.modDB:Flag(nil,"Condition:WeaponSet2")
    and not env.modDB:Flag(nil,"Condition:WeaponSet1"))
  local expected={}
  for _,row in ipairs(gear) do
    local item=tab.items[row[2]]
    check(item and item.id==row[2] and env.player.itemList[row[1]]==item)
    expected[row[1]]=item
  end
  for slot,item in pairs(env.player.itemList) do
    check(expected[slot]==item)
  end
  -- MAIN uses the unsuffixed slots for the active swap items; item 4 is
  -- the inactive first-set spear and must not enter effective equipment.
  check(tab.items[4] and tab.activeItemSet["Weapon 1"].selItemId==4
    and tab.activeItemSet["Weapon 1 Swap"].selItemId==15
    and tab.activeItemSet["Weapon 2 Swap"].selItemId==17)
  local db=env.player.modDB
  local function consumables(ids,actual,kind)
    local want={}
    check(type(actual)=="table" and db.conditions["Using"..kind]==true)
    for _,id in ipairs(ids) do
      local item=tab.items[id]
      check(item and item.id==id and item.type==kind and type(item.baseName)=="string"
        and actual[item]==true
        and db.conditions["Using"..item.baseName:gsub("%s+","")]==true)
      want[item]=true
    end
    for item,active in pairs(actual) do check(want[item] and active==true) end
  end
  consumables(flasks,env.flasks,"Flask")
  consumables(charms,env.charms,"Charm")
  check(env.player.output.EmptyCharms==0)
  -- The original amulet is instilled with Vulgar Methods. This is a
  -- calculation-only granted node, not an additional paid allocation.
  local node=env.allocNodes[27303]
  check(env.grantedPassives[27303]==true and node==b.spec.nodes[27303]
    and node.dn=="Vulgar Methods" and node.type=="Notable"
    and not b.spec.allocNodes[27303] and type(node.finalModList)=="table")
  return true
end
-- Pure model-level negative controls; the original two independent native
-- runs separately exercise the actual pinned engine objects.
function M.selfCheck()
  local function fixture()
    local items={}
    for i=1,19 do items[i]={id=i,baseName="Fixture "..i} end
    local db={conditions={UsingFlask=true,UsingCharm=true}}
    function db:Flag(_,name) return name=="Condition:WeaponSet2" end
    local env={mode="MAIN",mode_combat=true,modDB=db,
      player={modDB=db,itemList={},output={EmptyCharms=0}},flasks={},charms={},grantedPassives={[27303]=true}}
    for _,row in ipairs(gear) do env.player.itemList[row[1]]=items[row[2]] end
    for _,id in ipairs(flasks) do
      items[id].type="Flask";env.flasks[items[id]]=true
      db.conditions["UsingFixture"..id]=true
    end
    for _,id in ipairs(charms) do
      items[id].type="Charm";env.charms[items[id]]=true
      db.conditions["UsingFixture"..id]=true
    end
    local node={dn="Vulgar Methods",type="Notable",finalModList={}}
    env.allocNodes={[27303]=node}
    return {calcsTab={mainEnv=env},itemsTab={items=items,activeItemSet={
      useSecondWeaponSet=true,["Weapon 1"]={selItemId=4},
      ["Weapon 1 Swap"]={selItemId=15},["Weapon 2 Swap"]={selItemId=17}}},
      spec={nodes={[27303]=node},allocNodes={}}},env,items,db
  end
  check(M.verify(fixture()))
  local function reject(edit)
    local b,e,i,d=fixture();edit(b,e,i,d);check(not pcall(M.verify,b))
  end
  reject(function(b,e,i) e.player.itemList["Weapon 1"]=i[4] end)
  reject(function(b,e,i) e.player.itemList["Weapon 1 Swap"]=i[4] end)
  reject(function(b,e) e.player.itemList.Amulet=nil end)
  reject(function(b,e,i) e.flasks[i[7]]=nil end)
  reject(function(b,e,i) e.charms[i[12]]=nil end)
  reject(function(b,e,i,d) d.conditions.UsingFixture12=nil end)
  reject(function(b,e) e.player.output.EmptyCharms=1 end)
  reject(function(b,e) e.grantedPassives[27303]=nil end)
  reject(function(b,e) b.spec.allocNodes[27303]=e.allocNodes[27303] end)
  reject(function(b) b.itemsTab.activeItemSet.useSecondWeaponSet=false end)
end
return M
