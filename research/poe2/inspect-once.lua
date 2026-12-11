-- SPDX-License-Identifier: GPL-3.0-only
-- Internal one-shot engine entrypoint, not a registered MCP tool.
-- Trusted parent MUST preflight XML, use a disposable offline source snapshot,
-- provide the fixed regular input file, bound the child and verify readback.
-- No arbitrary path/URL or raw input echo. Only a trusted synthetic CI
-- adapter may request bounded candidate capture into fixed private files.
local function phase(name)
  io.stderr:write("POB_CI_PHASE ENGINE_PHASE_",name,"\n")
  io.stderr:flush()
end
phase("BOOTSTRAP")
local scriptDir = assert(arg[0]:match("^(.*[/\\])"),"R2_SCRIPT_PATH")
dofile(scriptDir .. "headless-bootstrap.lua")
local observation = dofile(scriptDir .. "observe-build.lua")
local structure = dofile(scriptDir .. "observe-structure.lua")
local diagnostics = dofile(scriptDir .. "import-diagnostics.lua")
phase("IMPORT")
local f = assert(io.open("pob2-inspect.xml","rb"),"INVALID_SYNTHETIC_XML")
local bytes = assert(f:read(5*1024*1024+1),"INVALID_SYNTHETIC_XML")
assert(f:close())
assert(#bytes > 0 and #bytes <= 5*1024*1024,"INVALID_SYNTHETIC_XML")
local loaded,loadError=pcall(loadBuildFromXML,bytes,"isolated-inspect")
if not loaded or launch.promptMsg or main.mode ~= "BUILD" or not build.targetVersion then
  -- A declaration-stage fallback means an unclassified native import
  -- failure, not proof of a bad XML field or a bad calculation.
  diagnostics.fail(diagnostics.nativeComponent(launch.promptMsg or loadError) or "DECLARATION")
end
phase("EVIDENCE")
-- The pinned ItemsTab:UpdateSockets derives its UI socket list/inactive
-- flags from spec.allocNodes. A cold import in TREE view need not draw
-- ItemsTab, and CalcSetup calls this method only on a granted-node change.
-- Refresh that derived state, not allocation, socket selection or stats.
-- An invalid saved selection must still fail the independent readback.
local hasTreeJewel=false
for _,itemId in pairs(build.spec.jewels) do
  if itemId~=0 then hasTreeJewel=true;break end
end
if hasTreeJewel then
  local spec,tab=build.spec,build.itemsTab
  local before,shape=diagnostics.guard("RECORD",function()
    return observation.key(observation.capture(build)),structure.encode(structure.capture(build))
  end)
  local mainEnv,view=build.calcsTab.mainEnv,build.viewMode
  local jewels,selections,nodes={},{},{}
  for nodeId,itemId in pairs(spec.jewels) do jewels[nodeId]=itemId end
  for nodeId,slot in pairs(tab.sockets) do selections[nodeId]={slot,slot.selItemId} end
  for nodeId,node in pairs(spec.allocNodes) do nodes[nodeId]=node end
  diagnostics.guard("TREE",function() tab:UpdateSockets() end)
  diagnostics.guard("TREE",function()
    assert(build.spec==spec and build.itemsTab==tab and build.calcsTab.mainEnv==mainEnv
      and build.viewMode==view and observation.key(observation.capture(build))==before
      and structure.encode(structure.capture(build))==shape,"R2_MUTATION_RELOAD_MISMATCH")
  end)
  for nodeId,itemId in pairs(spec.jewels) do
    assert(jewels[nodeId]==itemId,"R2_MUTATION_RELOAD_MISMATCH")
  end
  for nodeId,itemId in pairs(jewels) do
    assert(spec.jewels[nodeId]==itemId,"R2_MUTATION_RELOAD_MISMATCH")
  end
  for nodeId,slot in pairs(tab.sockets) do
    local prior=selections[nodeId]
    assert(prior and prior[1]==slot and prior[2]==slot.selItemId,"R2_MUTATION_RELOAD_MISMATCH")
  end
  for nodeId,prior in pairs(selections) do
    assert(tab.sockets[nodeId]==prior[1],"R2_MUTATION_RELOAD_MISMATCH")
  end
  for nodeId,node in pairs(spec.allocNodes) do
    assert(nodes[nodeId]==node,"R2_MUTATION_RELOAD_MISMATCH")
  end
  for nodeId,node in pairs(nodes) do
    assert(spec.allocNodes[nodeId]==node,"R2_MUTATION_RELOAD_MISMATCH")
  end
end
local gemWire=os.getenv("POB2_GEM_LEVEL_EXPERIMENT")
local passiveWire=os.getenv("POB2_PASSIVE_EXPERIMENT")
local equipmentWire=os.getenv("POB2_EQUIPMENT_EXPERIMENT")
local sequenceWire=os.getenv("POB2_SEQUENCE_EXPERIMENT")
assert((gemWire and 1 or 0)+(passiveWire and 1 or 0)+(equipmentWire and 1 or 0)+(sequenceWire and 1 or 0)<=1,"R2_UNEXPECTED_FIXTURE")
local wire=gemWire or passiveWire or equipmentWire
local captureMode=os.getenv("POB2_CANDIDATE_CAPTURE")
assert(not captureMode or (captureMode=="export" and sequenceWire) or
  (captureMode=="inspect" and not wire and not sequenceWire),"R2_UNEXPECTED_FIXTURE")
local function emit(inspectionMarker,structureMarker,nativeMarker,inventoryMarker,prefix)
  prefix=prefix or ""
  local snapshot,structuralSnapshot=diagnostics.guard("RECORD",function()
    return observation.capture(build),structure.encode(structure.capture(build))
  end)
  local ok,native=pcall(structure.nativeIdentity,build)
  if not ok then
    -- Preserve the reviewed bounded diagnostic, never echo an item or path.
    local code,component=diagnostics.nativeAssertion(native)
    if code then
      if component then io.stderr:write("POB2_ENGINE_COMPONENT_V1\t",component,"\n") end
      io.stderr:write("POB2_ENGINE_ASSERT_V1\t",code,"\n")
      io.stderr:flush()
      error("BUILD_NOT_READY: INSPECT_STRUCTURE_FAILED",0)
    end
    error(native,0)
  end
  local nativeSnapshot=structure.encode(native)
  io.write(prefix,inspectionMarker,"\t",observation.key(snapshot),"\n")
  io.write(prefix,structureMarker,"\t",structuralSnapshot,"\n")
  io.write(prefix,nativeMarker,"\t",nativeSnapshot,"\n")
  io.write(prefix,inventoryMarker,"\t",structure.encode(structure.inventory(build)),"\n")
end
local function invoke(callback,...)
  -- Translate only reviewed assertion identifiers; no exception text,
  -- paths or input-dependent values may leave the child as diagnostics.
  local ok,status,reason,proof=pcall(callback,...)
  if not ok then
    local code=tostring(status):match(": (R2_[A-Z_]+)$") or tostring(status)
    local safe={R2_ITEM_FIXTURE=true,R2_ITEM_MOD_PARSE=true,R2_ITEM_IDENTITY=true,R2_ITEM_BASE_DELTA=true,
      R2_ITEM_READBACK=true,R2_ITEM_REQUIREMENT=true,R2_ITEM_REQUIREMENT_UNKNOWN=true,
      R2_EXPECTED_REJECTION=true,R2_SCRIPT_PATH=true,R2_UNEXPECTED_FIXTURE=true,
      R2_GEM_READBACK=true,R2_GEM_IDENTITY=true,R2_MUTATION_RELOAD_MISMATCH=true}
    if not safe[code] then code="R2_UNEXPECTED_FIXTURE" end
    io.stderr:write("POB2_ENGINE_ASSERT_V1\t",code,"\n")
    io.stderr:flush()
    error("BUILD_NOT_READY: INSPECT_EXPERIMENT_FAILED",0)
  end
  return status,reason,proof
end
if sequenceWire then
  local operations=dofile(scriptDir.."r2-operations.lua")
  local sequence=dofile(scriptDir.."sequence-experiment.lua")
  local result=invoke(sequence.run,build,sequenceWire,operations,observation,structure,scriptDir,function(prefix)
    emit("POB2_INSPECT_V1","POB2_STRUCTURE_V1","POB2_DECLARATIONS_V1","POB2_INVENTORY_V1",prefix)
  end)
  if captureMode=="export" and result=="APPLIED" then
    local capture=dofile(scriptDir.."candidate-fidelity.lua")
    invoke(capture.export,build,observation,structure)
  end
  phase("EVIDENCE")
  return
end
if wire then
  emit("POB2_INSPECT_EXPECTED_V1","POB2_STRUCTURE_EXPECTED_V1","POB2_DECLARATIONS_BEFORE_V1","POB2_INVENTORY_BEFORE_V1")
  local operations=dofile(scriptDir .. "r2-operations.lua")
  local experiment=dofile(scriptDir .. (gemWire and "gem-experiment.lua" or equipmentWire and "equipment-experiment.lua" or "passive-experiment.lua"))
  local status,reason,proof=invoke(experiment.run,build,wire,operations,observation,structure,scriptDir)
  io.write("POB2_EXPERIMENT_V1\t",status,"\t",reason,"\n")
  if proof then io.write("POB2_WEAPON_AFFIX_V1\t",structure.encode(proof),"\n") end
end
if captureMode=="inspect" then
  local capture=dofile(scriptDir.."candidate-fidelity.lua")
  invoke(capture.inspect,build,structure)
end
phase("EVIDENCE")
if os.getenv("POB2_FIXED_MAIN_SKILL_PROOF")=="1" then
  assert(not wire and not sequenceWire and not captureMode,"R2_UNEXPECTED_FIXTURE")
  local proof=diagnostics.guard("GEM",function()
    return dofile(scriptDir.."public-main-skill-proof.lua").capture(build)
  end)
  diagnostics.guard("ITEM",function()
    return dofile(scriptDir.."public-effective-equipment.lua").verify(build)
  end)
  io.write("POB2_FIXED_MAIN_SKILL_V1\t",structure.encode(proof),"\n")
end
emit("POB2_INSPECT_V1","POB2_STRUCTURE_V1","POB2_DECLARATIONS_V1","POB2_INVENTORY_V1")
