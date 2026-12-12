-- SPDX-License-Identifier: GPL-3.0-only
-- Fixed typed operation in an already isolated one-shot engine. No export.
local M={}
local json=require("dkjson")
local function integer(v,lo,hi)
  return type(v)=="number" and v==math.floor(v) and v>=lo and v<=hi
end
function M.run(b,wire,operations,observation,structure)
  assert(type(wire)=="string" and #wire<=512,"R2_UNEXPECTED_FIXTURE")
  local plan,pos,err=json.decode(wire,1,json.null)
  assert(not err and type(plan)=="table" and #plan==5 and pos==#wire+1,
    "R2_UNEXPECTED_FIXTURE")
  local gi,idx,effectId,oldLevel,newLevel=unpack(plan)
  assert(integer(gi,1,32) and integer(idx,1,12) and integer(oldLevel,1,20)
    and integer(newLevel,1,20) and oldLevel~=newLevel and type(effectId)=="string"
    and #effectId<=120 and effectId:match("^[%w_./:%-]+$"),"R2_UNEXPECTED_FIXTURE")
  local group=b.skillsTab.socketGroupList[gi]
  local gem=group and group.gemList[idx]
  local gd=gem and gem.gemData
  assert(group and group.enabled and not group.source and gem and gem.enabled
    and gd and gd.grantedEffectId==effectId and gem.level==oldLevel,
    "R2_GEM_IDENTITY")
  local before=observation.key(observation.capture(b))
  local structuralBefore=structure.encode(structure.capture(b))
  local identityBefore=structure.encode(structure.nativeIdentity(b))
  local ok,reason=pcall(operations.setGemLevel,b,gi,idx,gd.name,newLevel)
  if ok then
    local _,changed=operations.getGem(b,gi,idx,gd.name)
    assert(changed.level==newLevel and changed.gemData.grantedEffectId==effectId,
      "R2_GEM_READBACK")
    return "APPLIED","NONE"
  end
  -- Only known guard rejections may be returned. Unexpected or partial
  -- failures invalidate the entire request, not a purported safe result.
  local rejected=tostring(reason):match(": (R2_[A-Z_]+)$")
  local known={R2_GEM_REQUIREMENT=true,R2_GEM_REQUIREMENT_UNKNOWN=true,
    R2_INVALID_GEM_LEVEL=true,R2_UNSUPPORTED_GEM=true,R2_GEM_IDENTITY=true,
    R2_INVALID_GEM_INDEX=true}
  assert(known[rejected] and before==observation.key(observation.capture(b))
    and structuralBefore==structure.encode(structure.capture(b))
    and identityBefore==structure.encode(structure.nativeIdentity(b)),
    "R2_EXPECTED_REJECTION")
  return "REJECTED",rejected
end
return M
