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
io.write("POB2_MIGRATION_DEFAULTS_UNIT_PASS\n")
