-- SPDX-License-Identifier: GPL-3.0-only
-- Reuse the reviewed native one-node allocation/refund guards.
local M={}
local json=require("dkjson")
function M.run(b,wire,operations,observation,structure)
  assert(type(wire)=="string" and #wire<=128,"R2_UNEXPECTED_FIXTURE")
  local plan,pos,err=json.decode(wire,1,json.null)
  assert(not err and type(plan)=="table" and #plan==2 and pos==#wire+1,
    "R2_UNEXPECTED_FIXTURE")
  local kind,id=unpack(plan)
  assert((kind=="allocate_passive" or kind=="refund_passive") and type(id)=="number"
    and id==math.floor(id) and id>=1 and id<=65535,"R2_UNEXPECTED_FIXTURE")
  assert((b.spec.allocNodes[id]~=nil)==(kind=="refund_passive"),"R2_UNEXPECTED_FIXTURE")
  local before=observation.key(observation.capture(b))
  local structuralBefore=structure.encode(structure.capture(b))
  local identityBefore=structure.encode(structure.nativeIdentity(b))
  local operation=kind=="allocate_passive" and operations.allocateSinglePassive or operations.refundSinglePassive
  local ok,reason=pcall(operation,b,id)
  if ok then
    assert((b.spec.allocNodes[id]~=nil)==(kind=="allocate_passive"),
      "SMOKE_REPEAT_MISMATCH: R2_PASSIVE_READBACK")
    return "APPLIED","NONE"
  end
  local rejected=tostring(reason):match(": (R2_[A-Z_]+)$")
  local known={R2_PASSIVE_CONTEXT=true,R2_PASSIVE_ID=true}
  if kind=="allocate_passive" then
    known.R2_PASSIVE_PATH=true
    known.R2_PASSIVE_BUDGET=true
  else known.R2_PASSIVE_DEPENDENTS=true end
  assert(known[rejected] and before==observation.key(observation.capture(b))
    and structuralBefore==structure.encode(structure.capture(b))
    and identityBefore==structure.encode(structure.nativeIdentity(b)),
    "R2_EXPECTED_REJECTION")
  return "REJECTED",rejected
end
return M
