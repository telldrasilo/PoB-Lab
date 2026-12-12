-- SPDX-License-Identifier: GPL-3.0-only
-- Synthetic calibration builds only. No character, network or file access.
local dir = assert(arg[0]:match("^(.*[/\\])"))
assert(loadfile(dir .. "headless-bootstrap.lua"))("0.25.0")
local json = require("dkjson")
local cases = {
  {1, "ChargedSlashPlayer", 1}, {12, "ChannelledBloodiedBladePlayer", 1},
  {14, "PerforatePlayer", 5}, {22, "CyclonePlayer", 7},
  {35, "BladeConduitPlayer", 9}, {50, "WorldcutterPlayer", 11},
  {65, "PerforatePlayer", 5}, {80, "CyclonePlayer", 7}, {90, "CyclonePlayer", 7, true},
}

-- Spend only connected travel nodes. Pick deterministically, never edit attributes directly.
local function travel(spec, count)
  for i=1,count do
    local best
    for id,n in pairs(spec.nodes) do
      if n.isAttribute and not n.alloc and n.path and not n.ascendancyName and
          (not best or n.pathDist < best.pathDist or n.pathDist == best.pathDist and id < best.id) then
        best=n
      end
    end
    local attribute = i%2==1 and "Strength" or "Dexterity"
    spec.attributeIndex = spec:GetAttributeIndexForNodeId(best.id, attribute)
    assert(spec.attributeIndex > 0)
    spec:AllocNode(best)
    assert(best.alloc)
    spec:ReplaceNode(best, spec.hashOverrides[best.id])
  end
end

local function make(level,id,tier,support)
  newBuild()
  local spec,tab = build.spec,build.itemsTab
  spec:SelectClass(spec.tree.classNameMap.Duelist)
  if level>=35 then
    spec:SelectAscendClass(2)
    assert(spec.curAscendClassName=="Knight")
  end
  build.characterLevelAutoMode=false
  build.characterLevel=level
  travel(spec, level>=50 and 12 or ({[1]=0,[5]=4,[7]=6,[9]=10,[11]=12})[tier])
  local paid,asc=spec:CountAllocNodes()
  assert(paid<level and asc==0)
  local sw=new("Item"):Item("Rarity: NORMAL\nCorroded Longsword\nQuality: 0\nItem Level: 1\n")
  assert(sw.type=="Two Hand Sword" and tab:IsItemValidForSlot(sw,"Weapon 1"))
  tab:AddItem(sw,true)
  tab.slots["Weapon 1"]:SetSelItemId(sw.id)
  tab:PopulateSlots()
  local line="skillId:"..id.." "..build.data.skills[id].name.." "..tier.."/0  1\n"
  if support then line=line.."skillId:SupportRapidAttacksPlayer Rapid Attacks I 1/0  1\n" end
  build.skillsTab:PasteSocketGroup(line)
  build.mainSocketGroup=1
  build.importTab:ImportQuestRewardConfig({})
  build.configTab.input.resistancePenalty=0
  build.configTab.input.enemyLevel=math.min(level,85)
  build.configTab.input.enemyIsBoss="None"
  build.configTab:BuildModList()
  build.modFlag,build.buildFlag=true,true
  runCallback("OnFrame")
  local env=build.calcsTab.mainEnv
  local effect=env.player.mainSkill.activeEffect
  local gem,o=effect.srcInstance,env.player.output
  assert(not launch.promptMsg and env.player.itemList["Weapon 1"]==sw and not env.player.itemList["Weapon 2"])
  assert(effect.grantedEffect.id==id and gem.level==tier and gem.gemData.Tier==tier)
  assert(o.Str>=gem.reqStr and o.Dex>=gem.reqDex and o.TotalDPS>0 and env.enemyLevel==math.min(level,85))
  assert(not support or #env.player.mainSkill.effectList==2)
  local xml=assert(build:SaveDB("Duelist"))
  return xml,{dps=o.TotalDPS,life=o.Life,mana=o.Mana,spirit=o.Spirit,level=level,id=id}
end

local function child(root,name)
  for _,node in ipairs(root) do if type(node)=="table" and node.elem==name then return node end end
  error(name)
end
local function verifySwitch(xml, observations)
  loadBuildFromXML(xml,"Linked stages")
  for i,c in ipairs(cases) do
    local title="Level "..c[1]
    local choice=assert(build:GetLoadoutByName(title))
    assert(choice.specId==i and choice.itemSetId==i and choice.skillSetId==i and choice.configSetId==i)
    -- SetActiveLoadout does not switch global character level.
    build.characterLevel=c[1]
    build:SetActiveLoadout(choice)
    build.configTab:BuildModList()
    build.modFlag,build.buildFlag=true,true
    runCallback("OnFrame")
    local env=build.calcsTab.mainEnv
    local o=env.player.output
    assert(build.treeTab.activeSpec==i and build.itemsTab.activeItemSetId==i
      and build.skillsTab.activeSkillSetId==i and build.configTab.activeConfigSetId==i)
    assert(not launch.promptMsg and env.player.mainSkill.activeEffect.grantedEffect.id==c[2])
    assert(env.enemyLevel==math.min(c[1],85) and env.configInput.enemyIsBoss=="None")
    assert(build.characterLevel==c[1] and o.Life==observations[i].life and math.abs(o.TotalDPS-observations[i].dps)<1e-7)
  end
end
local linked,observations={},{}
local sections={Tree="Spec",Items="ItemSet",Skills="SkillSet",Config="ConfigSet"}
for i,c in ipairs(cases) do
  local xml,observation=make(unpack(c))
  observations[i]=observation
  local root=common.xml.ParseXML(xml)[1]
  if i==1 then linked=root end
  for section,kind in pairs(sections) do
    local node=child(child(root,section),kind)
    node.attrib.title="Level "..c[1]
    if section~="Tree" then node.attrib.id=tostring(i) end
    if i>1 then table.insert(child(linked,section),node) end
  end
end
local xml=assert(common.xml.ComposeXML(linked))
verifySwitch(xml,observations)
local function conditional(nodeId,ids,variant)
  make(90,"CyclonePlayer",7)
  local spec=build.spec
  local node=spec.nodes[nodeId]
  assert(node.ascendancyName=="Knight" and node.path)
  if variant then assert(spec:SwitchVariantNode(nodeId,variant)) end
  spec:AllocNode(node)
  assert(node.alloc and (not variant or spec.hashOverrides[nodeId].variantEffectId==variant))
  build.modFlag,build.buildFlag=true,true
  runCallback("OnFrame")
  local env=build.calcsTab.mainEnv
  assert(not launch.promptMsg and env.player.mainSkill.activeEffect.grantedEffect.id=="CyclonePlayer")
  local flags={}
  for _,id in ipairs(ids) do
    assert(build.data.skills[id])
    flags[id]=false
    for _,sk in ipairs(env.player.activeSkillList) do
      if sk.activeEffect.grantedEffect.id==id then flags[id]=true end
    end
  end
  return {node=nodeId,active=flags,spirit=env.player.output.SpiritUnreserved,
    bannerValourInput=env.configInput.bannerValour or json.null,
    honourboundValour=json.null,uptime="UNVERIFIED"}
end
-- Positive control from ModItem.LifeLeech2, legal on ilvl 21 gloves.
make(90,"CyclonePlayer",7,true)
local tab=build.itemsTab
local gloves=new("Item"):Item("Rarity: MAGIC\nStocky Mitts of the Locust\nItem Level: 21\nQuality: 0\nImplicits: 0\nLeech 6% of Physical Attack Damage as Life\n")
assert(gloves.baseName=="Stocky Mitts" and tab:IsItemValidForSlot(gloves,"Gloves"))
tab:AddItem(gloves,true)
tab.slots.Gloves:SetSelItemId(gloves.id)
tab:PopulateSlots()
build.modFlag,build.buildFlag=true,true
runCallback("OnFrame")
local o=build.calcsTab.mainOutput
assert(o.LifeLeechRateTotal>0)
local leech={xml=build:SaveDB("Leech"),rate=o.LifeLeechRateTotal}
local conditions={
 conditional(36189,{"CulturalBannerVaalPlayer","CulturalBannerVaalBloodPoolPlayer"},44073),
 conditional(39210,{"HonourboundBladeEmpowermentPlayer","HonourboundBladeShockwavePlayer"}),
 conditional(52006,{"SquireCompanionPlayer","SquireCompanionSupport","CommandSquireLeapSlamPlayer","CommandSquireShieldWallPlayer","CommandSquireWarcryPlayer"})
}
io.write("\nKNIGHT_FIXTURES\t",json.encode({xml=xml,leech=leech,conditions=conditions,observations=observations}),"\n")
