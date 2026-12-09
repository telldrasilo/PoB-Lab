-- SPDX-License-Identifier: GPL-3.0-only
-- Private research diagnostics. Return a fixed component, not error text,
-- paths, line numbers, item data or a claim of the precise root cause.
local M = {}
local components = { TREE=true, GEM=true, ITEM=true, SELECTION=true, DECLARATION=true, RECORD=true }
local sourceComponents = {
  ["Classes/PassiveSpec.lua"]="TREE", ["Classes/PassiveTree.lua"]="TREE",
  ["Classes/PassiveTreeView.lua"]="TREE",
  ["Classes/SkillsTab.lua"]="GEM", ["Modules/CalcActiveSkill.lua"]="GEM",
  ["Classes/Item.lua"]="ITEM", ["Classes/ItemsTab.lua"]="ITEM",
  ["Classes/ItemSlotControl.lua"]="ITEM", ["Modules/ItemTools.lua"]="ITEM",
  ["Modules/ItemSlotHelper.lua"]="ITEM",
  ["Classes/ConfigTab.lua"]="SELECTION", ["Modules/ConfigOptions.lua"]="SELECTION",
}
function M.nativeComponent(message)
  if type(message) ~= "string" then return nil end
  -- Pinned Launch:ShowErrMsg wraps the stock wrapper's first Lua error.
  -- Do not search subsequent lines/stack frames or match arbitrary substrings.
  local prefix = "^1Error:\n\n^0In 'OnFrame': "
  if message:sub(1,#prefix) == prefix then message=message:sub(#prefix+1) end
  if message:sub(1,2) == "./" then message=message:sub(3) end
  local source=message:match("^([A-Za-z]+/[A-Za-z0-9_]+%.lua):%d+: ")
  return sourceComponents[source]
end
local projectionComponents = {
  ["R2_ASCENDANCY_CHOICE"]="TREE",
  ["R2_ASCENDANCY_COUNT"]="TREE",
  ["INVALID_STATS: STRUCTURE_COUNTS"]="TREE",
  ["INVALID_STATS: STRUCTURE_NODE"]="TREE",
  ["INVALID_STATS: STRUCTURE_MASTERY"]="TREE",
  ["INVALID_STATS: STRUCTURE_GROUP_LIMIT"]="GEM",
  ["INVALID_STATS: STRUCTURE_GEM_LIMIT"]="GEM",
  ["INVALID_STATS: STRUCTURE_SKILL_SELECTOR"]="SELECTION",
  ["INVALID_STATS: STRUCTURE_SLOT_LIMIT"]="ITEM",
  ["BUILD_NOT_READY: STRUCTURE_SLOT"]="ITEM",
  ["SMOKE_REPEAT_MISMATCH: STRUCTURE_SLOT"]="ITEM",
  ["BUILD_NOT_READY: STRUCTURE_ITEM"]="ITEM",
  ["SMOKE_REPEAT_MISMATCH: STRUCTURE_ITEM"]="ITEM",
}
function M.projectionComponent(message)
  if type(message) ~= "string" then return nil end
  local code=message:match("^[^\n]+%.lua:%d+: ([^\n]+)$") or message
  return projectionComponents[code]
end
-- Refine the existing item-calculation diagnostic without adding a new
-- host/guest wire value. All accepted tokens are fixed; no raw error text.
local nativeAssertions={R2_ITEM_READBACK=true,R2_ITEM_SLOT=true,R2_ITEM_CALC_SLOT=true,
  R2_ITEM_IDENTITY=true,R2_ITEM_MOD_PARSE=true}
local calcSlotComponents={R2_ITEM_CALC_SLOT_TREE="TREE",R2_ITEM_CALC_SLOT_ITEM="ITEM",
  R2_ITEM_CALC_SLOT_RECORD="RECORD",R2_ITEM_CALC_SLOT_SELECTION="SELECTION"}
function M.nativeAssertion(message)
  if type(message)~="string" then return nil end
  local token=message:match("^[^\n]+%.lua:%d+: (R2_[A-Z_]+)$") or message
  if nativeAssertions[token] then return token end
  local component=calcSlotComponents[token]
  if component then return "R2_ITEM_CALC_SLOT",component end
end
function M.fail(component)
  if components[component] then
    io.stderr:write("POB2_ENGINE_COMPONENT_V1\t",component,"\n")
    io.stderr:flush()
  end
  error("BUILD_NOT_READY: INSPECT_COMPONENT_FAILED",0)
end
function M.guard(fallback,callback)
  local ok,a,b=pcall(callback)
  if not ok then M.fail(M.projectionComponent(a) or fallback) end
  return a,b
end
function M.selfCheck()
  assert(M.nativeComponent("^1Error:\n\n^0In 'OnFrame': Classes/SkillsTab.lua:123: private text\n^8v0.23.1")=="GEM")
  assert(M.nativeComponent("./Classes/PassiveSpec.lua:2: private text")=="TREE")
  assert(M.nativeComponent("Classes/ItemsTab.lua:3: private text")=="ITEM")
  assert(M.nativeComponent("Modules/ConfigOptions.lua:4: private text")=="SELECTION")
  assert(M.nativeComponent("Modules/CalcSetup.lua:5: private text")==nil)
  assert(M.nativeComponent("prefix Classes/ItemsTab.lua:3: private text")==nil)
  assert(M.nativeComponent("unknown\nClasses/SkillsTab.lua:123: text")==nil)
  assert(M.nativeComponent({})==nil)
  assert(M.projectionComponent("/private/observe-structure.lua:73: INVALID_STATS: STRUCTURE_COUNTS")=="TREE")
  assert(M.projectionComponent("INVALID_STATS: STRUCTURE_SKILL_SELECTOR")=="SELECTION")
  assert(M.projectionComponent("INVALID_STATS: STRUCTURE_GEM_LIMIT")=="GEM")
  assert(M.projectionComponent("BUILD_NOT_READY: STRUCTURE_SLOT")=="ITEM")
  assert(M.projectionComponent("private text: INVALID_STATS: STRUCTURE_COUNTS")==nil)
  assert(M.projectionComponent("R2_ASCENDANCY_CHOICE")=="TREE")
  assert(M.projectionComponent("R2_ASCENDANCY_COUNT")=="TREE")
  assert(M.projectionComponent({})==nil)
  for _,component in ipairs({"TREE","ITEM","RECORD","SELECTION"}) do
    local a,b=M.nativeAssertion("/private/observe-structure.lua:274: R2_ITEM_CALC_SLOT_"..component)
    assert(a=="R2_ITEM_CALC_SLOT" and b==component)
  end
  assert(M.nativeAssertion("R2_ITEM_CALC_SLOT")=="R2_ITEM_CALC_SLOT")
  assert(M.nativeAssertion("R2_ITEM_IDENTITY")=="R2_ITEM_IDENTITY")
  assert(M.nativeAssertion("R2_ITEM_CALC_SLOT_PRIVATE")==nil)
  assert(M.nativeAssertion("prefix R2_ITEM_CALC_SLOT_TREE")==nil)
  assert(M.nativeAssertion("/private/x.lua:1: R2_ITEM_CALC_SLOT_TREE\nraw")==nil)
  assert(M.nativeAssertion({})==nil)
  local a,b=M.guard("RECORD",function()return 1,2 end)
  assert(a==1 and b==2)
end
return M
