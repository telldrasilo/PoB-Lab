-- SPDX-License-Identifier: GPL-3.0-only
-- Pure normalization coverage. No upstream bootstrap or owner Builds.
local dir = assert(arg[0]:match("^(.*[/\\])"))
local normalize = dofile(dir .. "migration-1_0-defaults.lua")
local function node(name, a, ...)
  local n = {elem=name,attrib=a or {}, ...}
  return n
end
local function fixture()
  return node("PathOfBuilding2", {},node("Build",{},node("TimelessData")),
    node("Config",{},node("ConfigSet",{id="1"})), node("Items",{}),
    node("Skills",{defaultGemQuality="nil"},node("SkillSet",{},node("Skill",{includeInFullDPS="nil"},
      node("Gem",{level="2"})))))
end
local x = fixture()
normalize(x)
assert(x[1][1].attrib.socketFilterDistance=="0" and x[2][1].attrib.title=="Default")
assert(#x[3]==1 and x[3][1].elem=="TradeSearchWeights" and #x[3][1]==0)
assert(x[4].attrib.defaultGemQuality=="0" and x[4][1][1].attrib.includeInFullDPS=="false")
local gem = x[4][1][1][1].attrib
assert(gem.statSetIndex=="nil" and gem.statSetIndexCalcs=="nil" and gem.level=="2")
normalize(x)
assert(#x[3]==1)
local y = fixture()
y[1][1].attrib.socketFilterDistance="10"
y[2][1].attrib.title="boss"
y[3][1]=node("TradeSearchWeights",{},node("Stat",{stat="TotalDPS",weightMult="2"}))
y[3][2]=node("TradeSearchWeights")
y[4].attrib.defaultGemQuality="20"
y[4][1][1].attrib.includeInFullDPS="true"
local g=y[4][1][1][1].attrib
g.statSetIndex="2"; g.statSetIndexCalcs="3"
normalize(y)
assert(y[1][1].attrib.socketFilterDistance=="10" and y[2][1].attrib.title=="boss")
assert(#y[3]==2 and y[3][1][1].attrib.weightMult=="2")
assert(y[4].attrib.defaultGemQuality=="20" and y[4][1][1].attrib.includeInFullDPS=="true")
assert(g.statSetIndex=="2" and g.statSetIndexCalcs=="3" and g.level=="2")
local default = fixture()[4][1][1]
default.attrib.source = "Default Attack"
default.attrib.mainActiveSkillCalcs = "nil"
local z = node("PathOfBuilding2",{},node("Skills",{},node("SkillSet",{},default)))
normalize(z)
assert(default.attrib.mainActiveSkillCalcs=="1")
default.attrib.mainActiveSkillCalcs="2"
normalize(z)
assert(default.attrib.mainActiveSkillCalcs=="2")
default.attrib.source="Item:1"
default.attrib.mainActiveSkillCalcs="nil"
normalize(z)
assert(default.attrib.mainActiveSkillCalcs=="nil")
default.attrib.source="Item:4:Splintered Tower Shield"
default.attrib.slot="Weapon 2 Swap"
normalize(z)
assert(default.attrib.mainActiveSkillCalcs=="1")
default.attrib.mainActiveSkillCalcs="3"
normalize(z)
assert(default.attrib.mainActiveSkillCalcs=="3" and default.attrib.source=="Item:4:Splintered Tower Shield"
  and default.attrib.slot=="Weapon 2 Swap")
default.attrib.mainActiveSkillCalcs="nil"
default.attrib.slot="Helmet"
normalize(z)
assert(default.attrib.mainActiveSkillCalcs=="nil")
-- The native loader writes explicit defaults for these public export sentinels.
local function desktopFixture(stat, calcs, corrupted, corruptLevel)
  return node("PathOfBuilding2",{},node("Build"),node("Tree"),node("Items"),node("Config"),
    node("Skills",{},node("SkillSet",{},node("Skill",{
      mainActiveSkill=stat,mainActiveSkillCalcs=calcs
    },node("Gem",{corrupted=corrupted,corruptLevel=corruptLevel})))))
end
local function socketGroup(root)
  for _, section in ipairs(root) do
    if section.elem=="Skills" then return section[1][1] end
  end
end
local compact=desktopFixture("nil","nil","nil","nil")
local saved=desktopFixture("1","1","false","0")
normalize(compact,saved)
local group=socketGroup(compact)
assert(group.attrib.mainActiveSkill=="1" and group.attrib.mainActiveSkillCalcs=="1")
assert(group[1].attrib.corrupted=="false" and group[1].attrib.corruptLevel=="0")
local nonDefault=desktopFixture("2","3","true","1")
normalize(nonDefault,desktopFixture("1","1","false","0"))
group=socketGroup(nonDefault)
assert(group.attrib.mainActiveSkill=="2" and group.attrib.mainActiveSkillCalcs=="3")
assert(group[1].attrib.corrupted=="true" and group[1].attrib.corruptLevel=="1")
local mismatch=desktopFixture("nil","nil","nil","nil")
normalize(mismatch,desktopFixture("2","2","true","1"))
group=socketGroup(mismatch)
assert(group.attrib.mainActiveSkill=="nil" and group.attrib.mainActiveSkillCalcs=="nil")
assert(group[1].attrib.corrupted=="nil" and group[1].attrib.corruptLevel=="nil")
io.write("POB2_MIGRATION_DEFAULTS_UNIT_PASS\n")
