-- SPDX-License-Identifier: GPL-3.0-only
-- Synthetic current-tree item, support and passive control.
local dir = assert(arg[0]:match("^(.*[/\\])"))
assert(loadfile(dir .. "headless-bootstrap.lua"))("0.25.0")
newBuild()
local spec, tab = build.spec, build.itemsTab
spec:SelectClass(spec.tree.classNameMap.Witch)
spec:SelectAscendClass(1)
build.characterLevelAutoMode = false
build.characterLevel = 52
local starts = {}
for id, node in pairs(spec.nodes) do
  if node.ascendancyName == spec.curAscendClassName and node.path and #node.path == 1
    and node.type == "Normal" and not node.isAttribute then starts[#starts+1] = id end
end
table.sort(starts)
assert(#starts >= 2)
spec:AllocNode(spec.nodes[44871])
spec:AllocNode(spec.nodes[starts[1]])
local boots = new("Item"):Item("Rarity: RARE\nStorm Road\nRough Greaves\nItem Level: 44\nImplicits: 0\n+11% to Lightning Resistance\n")
assert(tab:IsItemValidForSlot(boots,"Boots"))
tab:AddItem(boots,true)
tab.slots.Boots:SetSelItemId(boots.id)
local amulet = new("Item"):Item("Rarity: MAGIC\nLapis Amulet of the Philosopher\nItem Level: 44\nImplicits: 1\n+15 to Intelligence\n+24 to Intelligence\n")
assert(tab:IsItemValidForSlot(amulet,"Amulet"))
tab:AddItem(amulet,true)
tab.slots.Amulet:SetSelItemId(amulet.id)
tab:PopulateSlots()
build.skillsTab:PasteSocketGroup("skillId:SparkPlayer Spark 1/0  1\n")
build.skillsTab:PasteSocketGroup("skillId:ArcPlayer Arc 5/0  1\nskillId:SupportRapidCastingPlayer Rapid Casting I 1/0  1\n")
build.mainSocketGroup = 2
build.importTab:ImportQuestRewardConfig({})
build.configTab.input.enemyIsBoss = "None"
build.configTab.input.resistancePenalty = 0
build.configTab:BuildModList()
build.modFlag, build.buildFlag = true,true
runCallback("OnFrame")
assert(build.calcsTab.mainOutput.Int >= build.calcsTab.mainOutput.ReqInt)
assert(build.calcsTab.mainEnv.player.mainSkill.activeEffect.grantedEffect.id == "ArcPlayer")
print("PRIMARY_FIXTURE\t" .. require("dkjson").encode({xml=assert(build:SaveDB("Witch")),starts=starts}))
