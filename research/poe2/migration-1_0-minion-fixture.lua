-- SPDX-License-Identifier: GPL-3.0-only
-- Fixed synthetic verification input for a Raised Zombie and an incomplete
-- Cast on Elemental Ailment setup; only in the same approved v0.25.0 guest.
local scriptDir = assert(arg[0]:match("^(.*[/\\])"))
assert(loadfile(scriptDir .. "headless-bootstrap.lua"))("0.25.0")
assert(latestTreeVersion == "1_0" and liveTargetVersion == "0_1")
local json = require("dkjson")
local jewellery = {
  {"Amulet","Lapis Amulet","+15 to Intelligence"},
  {"Ring 1","Sapphire Ring","+20% to Cold Resistance"},
  {"Ring 2","Topaz Ring","+20% to Lightning Resistance"},
  {"Helmet","Twig Circlet"},
}
local function fixedCase(name, id, level)
  newBuild()
  assert(build.spec.tree.classNameMap.Witch == 1)
  build.spec:SelectClass(1)
  build.characterLevelAutoMode = false
  build.characterLevel = 82
  local tab = build.itemsTab
  local equipped = {}
  for _, row in ipairs(jewellery) do
    local slot, base, implicit = unpack(row)
    local raw = "Rarity: MAGIC\n" .. base .. " of the Philosopher\nItem Level: 44\nImplicits: " ..
      (implicit and "1\n" .. implicit .. "\n" or "0\n") .. "+24 to Intelligence\n"
    local item = new("Item"):Item(raw)
    assert(tab.slots[slot].selItemId == 0 and item.baseName == base and item.rarity == "MAGIC"
      and #item.explicitModLines == 1 and item.explicitModLines[1].line == "+24 to Intelligence"
      and tab:IsItemValidForSlot(item,slot), "MATRIX_EQUIPMENT")
    tab:AddItem(item,true)
    tab.slots[slot]:SetSelItemId(item.id)
    tab:PopulateSlots()
    equipped[slot] = item
  end
  build.skillsTab:PasteSocketGroup("skillId:" .. id .. " " .. name .. " " .. level .. "/0  1\n")
  local selected
  for i, group in ipairs(build.skillsTab.socketGroupList) do
    for _, gem in ipairs(group.gemList) do
      if not group.source and gem.skillId == id then
        assert(not selected and #group.gemList == 1 and gem.level == level and gem.gemData.Tier <= level)
        selected = i
      end
    end
  end
  build.mainSocketGroup = assert(selected,"MATRIX_SKILL")
  build.configTab.input.enemyIsBoss = "Pinnacle"
  build.configTab.input.enemyLevel = 82
  build.configTab:BuildModList()
  build.modFlag,build.buildFlag = true,true
  runCallback("OnFrame")
  local env = build.calcsTab.mainEnv
  assert(not launch.promptMsg and env.mode == "MAIN" and env.enemyLevel == 82
    and env.configInput.enemyIsBoss == "Pinnacle" and build.spec.curClassName == "Witch"
    and env.weaponSet == 1 and tab.activeItemSet.weaponSet == 1, "MATRIX_CONTEXT")
  for slot,item in pairs(equipped) do
    assert(env.player.itemList[slot] == item and tab.activeItemSet[slot].selItemId == item.id, "MATRIX_EQUIPMENT")
  end
  local gem=build.skillsTab.socketGroupList[selected].gemList[1]
  assert(build.characterLevel>=gem.reqLevel and env.player.output.Int>=gem.reqInt, "MATRIX_REQUIREMENTS")
  return assert(build:SaveDB("PoB Lab qualification"))
end
local cases = {}
cases.minion=fixedCase("Raise Zombie","RaiseZombiePlayer",10)
cases.meta=fixedCase("Cast on Elemental Ailment","MetaCastOnElementalAilmentPlayer",14)
io.write("\nPOB2_MIGRATION_SUMMONER_FIXTURES_V1\t",assert(json.encode(cases)),"\n")
