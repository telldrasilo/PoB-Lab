-- SPDX-License-Identifier: GPL-3.0-only
-- Initial native crafted rare profile: a single local physical prefix
-- and a single local attack speed suffix. No custom modifiers.
local M={}
local function integer(n,lo,hi)
  return type(n)=="number" and n==math.floor(n) and n>=lo and n<=hi
end
local function choose(item,ilvl,modId,value,kind,group,pattern,order)
  assert(type(modId)=="string" and #modId<=80 and modId:match("^[%w_]+$")
    and integer(value,1,1000),"R2_ITEM_AFFIX")
  local mod=item.affixes and item.affixes[modId]
  assert(mod and mod.type==kind and mod.group==group and #mod==1
    and type(mod[1])=="string" and mod.statOrder and mod.statOrder[1]==order and integer(mod.level,1,ilvl)
    and type(mod.weightKey)=="table" and type(mod.weightVal)=="table"
    and item:GetModSpawnWeight(mod)>0,"R2_ITEM_AFFIX")
  local low,high=mod[1]:match(pattern)
  low,high=tonumber(low),tonumber(high)
  assert(low and high and low<=high and integer(value,low,high),"R2_ITEM_AFFIX")
  local fraction=low==high and 0 or round((value-low)/(high-low),3)
  local expected=kind=="Prefix" and value.."% increased Physical Damage"
    or value.."% increased Attack Speed"
  assert(itemLib.applyRange(mod[1],fraction,1)==expected,"R2_ITEM_AFFIX")
  return {modId=modId,range=fraction,value=value,line=expected,level=mod.level,order=order}
end
function M.plan(item,ilvl,prefixId,prefixValue,suffixId,suffixValue)
  assert(integer(ilvl,1,100) and (item.base.req.level or 0)<=ilvl,"R2_ITEM_AFFIX")
  local prefix=choose(item,ilvl,prefixId,prefixValue,"Prefix","LocalPhysicalDamagePercent",
    "^%((%d+)%-(%d+)%)%% increased Physical Damage$",830)
  local suffix=choose(item,ilvl,suffixId,suffixValue,"Suffix","LocalIncreasedAttackSpeed",
    "^%((%d+)%-(%d+)%)%% increased Attack Speed$",946)
  return {ilvl=ilvl,prefix=prefix,suffix=suffix,base=item.base,baseName=item.baseName,
    quality=item.quality,implicit=item.implicitModLines[1] and item.implicitModLines[1].line,
    requiredLevel=math.max(item.base.req.level or 0,math.floor(prefix.level*0.8),math.floor(suffix.level*0.8))}
end
local function actualAffix(item,list,expected)
  assert(type(list)=="table" and #list==3 and list[1].modId==expected.modId
    and list[2].modId=="None" and list[3].modId=="None","R2_ITEM_IDENTITY")
  assert(type(list[1].range)=="number" and list[1].range>=0 and list[1].range<=1
    and itemLib.applyRange(item.affixes[list[1].modId][1],list[1].range,1)==expected.line,"R2_ITEM_READBACK")
  return list[1].modId
end
function M.verify(item,plan)
  assert(item.base==plan.base and item.baseName==plan.baseName and item.quality==plan.quality
    and item.rarity=="RARE" and item.crafted and item.affixLimit==6
    and item.itemLevel==plan.ilvl and item.requirements.level==plan.requiredLevel
    and #item.explicitModLines==2 and #item.classRequirementModLines==0
    and item.itemSocketCount==0 and item.jewelSocketCount==0
    and #item.implicitModLines==(plan.implicit and 1 or 0),"R2_ITEM_IDENTITY")
  if plan.implicit then
    local implicit=item.implicitModLines[1]
    assert(implicit.line==plan.implicit and not implicit.extra and #implicit.modList>0,"R2_ITEM_MOD_PARSE")
  end
  local p=actualAffix(item,item.prefixes,plan.prefix)
  local s=actualAffix(item,item.suffixes,plan.suffix)
  -- ParseRaw can retain a ranged line and a separate selected fraction.
  -- BuildModList resolves that line through itemLib.applyRange. Verify the
  -- same exact two resolved native lines, independent of display order.
  local resolved={}
  for _,mod in ipairs(item.explicitModLines) do
    assert(type(mod.line)=="string" and not mod.extra and type(mod.modList)=="table"
      and #mod.modList>0 and not mod.custom and not mod.rune and not mod.enchant
      and not mod.variantList and not mod.corruptedRange,"R2_ITEM_MOD_PARSE")
    local line=mod.line
    if line:find("%(") then
      assert(type(mod.range)=="number" and mod.range>=0 and mod.range<=1
        and (mod.valueScalar==nil or mod.valueScalar==1),"R2_ITEM_MOD_PARSE")
      line=itemLib.applyRange(line,mod.range,1)
    end
    assert(line==plan.prefix.line or line==plan.suffix.line,"R2_ITEM_MOD_PARSE")
    assert(not resolved[line],"R2_ITEM_MOD_PARSE")
    resolved[line]=true
  end
  assert(resolved[plan.prefix.line] and resolved[plan.suffix.line],"R2_ITEM_MOD_PARSE")
  local damage=tonumber(plan.prefix.line:match("^(%d+)%% increased Physical Damage$"))
  local speed=tonumber(plan.suffix.line:match("^(%d+)%% increased Attack Speed$"))
  assert(damage==plan.prefix.value and speed==plan.suffix.value,"R2_ITEM_MOD_PARSE")
  -- Independent check of actual native local weaponData against its pinned
  -- base and parsed local modifiers. Combat DPS stays engine-only.
  local w=item.weaponData and item.weaponData[1]
  local base=plan.base.weapon
  assert(w and w.AttackSpeedInc==speed
    and w.PhysicalMin==round(base.PhysicalMin*(1+damage/100)*(1+plan.quality/100))
    and w.PhysicalMax==round(base.PhysicalMax*(1+damage/100)*(1+plan.quality/100))
    and w.AttackRate==round(base.AttackRateBase*(1+speed/100),2),"R2_ITEM_BASE_DELTA")
  -- Before AddItem the object has no ID; only emit a proof after assignment.
  if item.id then
    return {item.id,item.itemLevel,p,damage,s,speed,item.requirements.level,w.PhysicalMin,w.PhysicalMax,w.AttackRate}
  end
end
function M.craft(item,plan)
  item.rarity="RARE"
  item.title="Synthetic Candidate"
  item.crafted=true
  item.affixLimit=6
  item.itemLevel=plan.ilvl
  -- Pinned Item.lua:1711-1715 assumes each affix slot already exists.
  -- If missing, Craft writes list[i] but dereferences its stale local
  -- affix (nil). ParseRaw:1313-1329 normally prepopulates these slots
  -- for a crafted rare item. We constructed a normal item, so mirror
  -- that exact native slot initialization before invoking Craft.
  local function initializedSlots(selected)
    return {{modId=selected.modId,range=selected.range},
      {modId="None"},{modId="None"}}
  end
  item.prefixes=initializedSlots(plan.prefix)
  item.suffixes=initializedSlots(plan.suffix)
  local ok=pcall(item.Craft,item)
  assert(ok,"R2_ITEM_FIXTURE")
  M.verify(item,plan)
  return item
end
return M
