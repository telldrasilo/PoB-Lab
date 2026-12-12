-- SPDX-License-Identifier: GPL-3.0-only
-- Read-only evidence for the fixed, public Gemling fixture only.
-- The parent enables this check only for the exact accepted XML digest.
-- No mutation, new calculation, GUI claim or arbitrary build support.
local M={}
local supportIds={
  "SupportSalvoPlayer","SupportProjectileAccelerationPlayerThree",
  "SupportElementalArmamentPlayerTwo","SupportGarukhansResolvePlayer",
  "SupportRakiatasFlowPlayer",
}
local function check(v) assert(v,"R2_GEM_READBACK") end
local function number(n)
  check(type(n)=="number" and n==n and math.abs(n)<=1000)
  return n
end
local function level(n) check(number(n)>=1 and n==math.floor(n));return n end
function M.capture(b)
  local env=assert(b.calcsTab.mainEnv,"R2_GEM_READBACK")
  local skill=assert(env.player.mainSkill,"R2_GEM_READBACK")
  local active=assert(skill.activeEffect,"R2_GEM_READBACK")
  local group=assert(b.skillsTab.socketGroupList[14],"R2_GEM_READBACK")
  local gem=assert(group.gemList[1],"R2_GEM_READBACK")
  check(env.mode=="MAIN" and b.mainSocketGroup==14 and env.mainSocketGroup==14
    and skill.actor==env.player and skill.socketGroup==group
    and group.enabled and not group.source and #group.gemList==6
    and gem.enabled and active.srcInstance==gem and active.gemData==gem.gemData
    and active.grantedEffect==gem.gemData.grantedEffect
    and active.grantedEffect.id=="TwisterPlayer"
    and not active.grantedEffect.support and not gem.fromItem and not gem.fromTree
    and gem.level==20 and gem.quality==20 and gem.corrupted==true and gem.corruptLevel==1
    and active.corrupted==true and active.corruptLevel==1)
  check(active.statSet and active.statSet.skillFlags and not active.statSet.skillFlags.disable
    and not skill.disableReason and skill.skillCfg and skill.skillCfg.skillCond.GemCorrupted
    and type(active.grantedEffectLevel)=="table")
  -- CalcActiveSkill creates effectList only from compatible supports, then
  -- merges modifiers from that exact list. supportList alone is insufficient.
  check(type(skill.effectList)=="table" and #skill.effectList==6 and skill.effectList[1]==active)
  local expected={}
  for i,id in ipairs(supportIds) do
    local source=group.gemList[i+1]
    check(source.enabled and source.gemData and source.gemData.grantedEffect
      and source.gemData.grantedEffect.id==id and source.gemData.grantedEffect.support)
    expected[id]={source=source,index=i}
  end
  local rows={}
  for i=2,#skill.effectList do
    local effect=skill.effectList[i]
    local id=effect.grantedEffect.id
    local e=expected[id]
    check(e and not rows[e.index] and effect.grantedEffect==e.source.gemData.grantedEffect
      and effect.srcInstance==e.source and effect.gemData==e.source.gemData
      and not effect.superseded and effect.isSupporting and effect.isSupporting[gem]
      and effect.grantedEffect.levels[effect.level]~=nil)
    rows[e.index]={id,level(effect.level),number(effect.quality)}
  end
  check(#rows==5)
  -- The native breakdown in baseSkillModList records already applied item/
  -- passive and support properties, not an independent damage calculation.
  local sums={GemLevel=0,GemCorruptionLevel=0,GemItemLevel=0,GemSupportLevel=0,
    GemItemQuality=0,GemSupportQuality=0}
  local db=assert(skill.baseSkillModList,"R2_GEM_READBACK")
  for _,mod in ipairs(db) do
    if sums[mod.name]~=nil then
      check(mod.type=="BASE")
      sums[mod.name]=sums[mod.name]+number(mod.value)
    end
  end
  local l,q=level(active.level),number(active.quality)
  check(sums.GemLevel==20 and sums.GemCorruptionLevel==1
    and active.grantedEffect.levels[l]~=nil
    and l==21+sums.GemItemLevel+sums.GemSupportLevel
    and math.abs(q-20-sums.GemItemQuality-sums.GemSupportQuality)<1e-9)
  return {20,1,20,l,q,sums.GemItemLevel,sums.GemSupportLevel,
    sums.GemItemQuality,sums.GemSupportQuality,rows}
end
return M
