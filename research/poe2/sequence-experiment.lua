-- SPDX-License-Identifier: GPL-3.0-only
-- Run only the same reviewed fixed operation modules inside one disposable
-- process. No file save, no dynamic path, no rollback claim on rejection.
local M={}
local json=require("dkjson")
function M.run(b,wire,operations,observation,structure,scriptDir,emit)
  assert(type(wire)=="string" and #wire<=4096,"R2_UNEXPECTED_FIXTURE")
  local plan,pos,err=json.decode(wire,1,json.null)
  assert(not err and type(plan)=="table" and #plan>=2 and #plan<=4 and pos==#wire+1,
    "R2_UNEXPECTED_FIXTURE")
  local modules={
    gem=dofile(scriptDir.."gem-experiment.lua"),
    passive=dofile(scriptDir.."passive-experiment.lua"),
    equipment=dofile(scriptDir.."equipment-experiment.lua")
  }
  for _,step in ipairs(plan) do
    assert(type(step)=="table" and #step==2 and modules[step[1]]
      and type(step[2])=="table","R2_UNEXPECTED_FIXTURE")
  end
  emit("POB2_SEQ_0\t")
  for index,step in ipairs(plan) do
    local prefix="POB2_SEQ_"..index.."\t"
    local status,reason,proof=modules[step[1]].run(b,json.encode(step[2]),operations,observation,structure,scriptDir)
    assert(status=="APPLIED" or status=="REJECTED","R2_UNEXPECTED_FIXTURE")
    io.write(prefix,"POB2_EXPERIMENT_V1\t",status,"\t",reason,"\n")
    if proof then io.write(prefix,"POB2_WEAPON_AFFIX_V1\t",structure.encode(proof),"\n") end
    emit(prefix)
    if status=="REJECTED" then
      io.write("POB2_SEQUENCE_END_V1\t",index,"\tREJECTED\n")
      return "REJECTED"
    end
  end
  io.write("POB2_SEQUENCE_END_V1\t",#plan,"\tAPPLIED\n")
  return "APPLIED"
end
return M
