-- SPDX-License-Identifier: GPL-3.0-only
-- Provenance for fixtures/public/lich90-contagion-0250.pob.txt. Run from the
-- pinned engine src directory with the existing offline native supervisor.
-- The checked-in input is the base64url encoding of deflate(row.xml).
local scriptDir = assert(arg[0]:match("^(.*[/\\])"))
assert(loadfile(scriptDir .. "headless-bootstrap.lua"))("0.25.0")
newBuild()
build.spec:SelectClass(assert(build.spec.tree.classNameMap.Witch))
build.characterLevelAutoMode=false
build.characterLevel=90
local spec=build.spec
local lich=assert(spec.tree.internalAscendNameMap.Witch3)
assert(lich.classId==spec.curClassId and lich.ascendClass.name=="Lich")
spec:SelectAscendClass(lich.ascendClassId)
local notable=assert(spec.nodes[56063])
local path=assert(spec:GetEffectiveAllocationPath(notable),"MISSING_PATH")
assert(notable.dn=="Lingering Horror" and #path>0 and #path<=89,"PATH")
spec.attributeIndex=3
spec:AllocNode(notable)
local ascIds={}
for id,n in pairs(spec.nodes) do
 if n.type=="Normal" and n.ascendancyName=="Lich" and n.path and not n.alloc and not n.isMultipleChoice and not n.isMultipleChoiceOption then
  local p=spec:GetEffectiveAllocationPath(n)
  if p and #p==1 and p[1]==n then ascIds[#ascIds+1]=id end
 end
end
table.sort(ascIds);local minor=assert(spec.nodes[assert(ascIds[1])])
spec:AllocNode(minor);spec:AddUndoState();spec:SetWindowTitleWithBuildClass()
local regular,asc,secondary=spec:CountAllocNodes()
assert(regular>0 and regular<=89 and asc==1 and secondary==0 and spec.allocNodes[notable.id] and spec.allocNodes[minor.id],"POINTS")
local tab=build.itemsTab
local gear={}
local function equip(slot,raw,base)
 local item=new("Item"):Item(raw)
 assert(item.baseName==base and tab:IsItemValidForSlot(item,slot),"ITEM "..slot)
 tab:AddItem(item,true)
 tab.slots[slot]:SetSelItemId(item.id)
 tab:PopulateSlots()
 gear[slot]=item
end
local jewelry={
 {"Amulet","Lapis Amulet","+15 to Intelligence"},
 {"Ring 1","Sapphire Ring","+25% to Cold Resistance"},
 {"Ring 2","Topaz Ring","+25% to Lightning Resistance"}
}
for _,p in ipairs(jewelry) do
 equip(p[1],"Rarity: MAGIC\n"..p[2].." of the Philosopher\nItem Level: 82\nImplicits: 1\n"..p[3].."\n+24 to Intelligence\n",p[2])
end
equip("Weapon 2 Swap","Rarity: NORMAL\nSplintered Tower Shield\nItem Level: 82\nQuality: 0\nImplicits: 1\nGrants Skill: Raise Shield\n","Splintered Tower Shield")
tab.activeItemSet.weaponSet=2
build.skillsTab:PasteSocketGroup("Weapon Set: Set 2\nskillId:ContagionPlayer Contagion 12/0  1\nSwift Affliction I 1/0  1\n")
local index
for i,g in ipairs(build.skillsTab.socketGroupList) do
 for _,gem in ipairs(g.gemList) do
  if gem.skillId=="ContagionPlayer" then assert(not index and gem.level==12 and not g.source);index=i end
 end
end
build.mainSocketGroup=assert(index,"ACTION")
local cfg=build.configTab.input
cfg.enemyLevel=82;cfg.enemyIsBoss="Pinnacle"
build.configTab:BuildModList();build.modFlag,build.buildFlag=true,true;runCallback("OnFrame")
local env=build.calcsTab.mainEnv
local o=env.player.output
local activeSupport=false
for _,effect in ipairs(env.player.mainSkill.effectList) do
 if effect.grantedEffect.id=="SupportSwiftAfflictionPlayer" then activeSupport=true end
end
assert(activeSupport,"SUPPORT_READBACK")
assert(not launch.promptMsg and env.weaponSet==2 and env.player.mainSkill.activeEffect.grantedEffect.id=="ContagionPlayer","ACTION_READBACK")
for _,p in ipairs(jewelry) do assert(env.player.itemList[p[1]]==gear[p[1]],"EQUIPMENT_READBACK") end
assert(env.player.itemList["Weapon 2"]==gear["Weapon 2 Swap"],"SHIELD")
assert(env.enemyLevel==82 and env.configInput.enemyIsBoss=="Pinnacle" and o.Int>=93 and o.ChaosDot>0,"SCENARIO")
local xml=assert(build:SaveDB("Witch Contagion boss"))
-- Exercise PoB's own cold save of its generated shield group. The first
-- self-save serializes a nil UI skill index which the engine reloads as 1.
loadBuildFromXML(xml, "Witch Contagion boss")
local imported = build.calcsTab.mainEnv
assert(not launch.promptMsg and imported.weaponSet == 2 and imported.enemyLevel == 82)
assert(imported.player.mainSkill.activeEffect.grantedEffect.id == "ContagionPlayer")
assert(imported.player.itemList["Weapon 2"].baseName == "Splintered Tower Shield")
assert(imported.player.output.ChaosDot == o.ChaosDot and imported.player.output.Int == o.Int)
xml=assert(build:SaveDB("Witch Contagion boss"))
local json=require("dkjson")
print("POB2_FIXED_DOT_SOURCE_V1\t"..assert(json.encode({xml=xml,life=o.Life,int=o.Int,chaosDot=o.ChaosDot,totalDot=o.TotalDot,passives=regular,ascPoints=asc,ascNode=minor.id,chaosNotable=notable.id,support="SupportSwiftAfflictionPlayer",shield=gear["Weapon 2 Swap"].id,enemy=env.enemyLevel})))
