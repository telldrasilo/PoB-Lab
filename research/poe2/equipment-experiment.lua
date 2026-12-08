-- SPDX-License-Identifier: GPL-3.0-only
-- First weapon set, ordinary normal two-handed replacement from the
-- existing inventory. No item construction, arbitrary slot or raw text.
local M={}
local json=require("dkjson")
local function id(n)
  return type(n)=="number" and n==math.floor(n) and n>=1 and n<=2147483647
end
local function finite(n)
  return type(n)=="number" and n==n and math.abs(n)<math.huge
end
local function normalWeapon(item,tab)
  return item and item.base and item.base.tags.twohand and item.base.tags.two_hand_weapon
    and item.base.weapon and item.rarity=="NORMAL" and item:GetPrimarySlot()=="Weapon 1"
    and item.weaponData and item.weaponData[1] and item.weaponData[1].type==item.base.type
    and #item.explicitModLines==0 and #item.runeModLines==0 and #item.enchantModLines==0
    and #item.buffModLines==0 and (item.jewelSocketCount or 0)==0
    and tab:IsItemValidForSlot(item,"Weapon 1")
end
local function requirements(b,item)
  local req,base=item.requirements,item.base.req
  assert(type(req)=="table" and type(base)=="table" and finite(req.level)
    and (base.level==nil or finite(base.level)), "R2_ITEM_REQUIREMENT_UNKNOWN")
  assert(math.max(req.level,base.level or 0)<=b.characterLevel,"R2_ITEM_REQUIREMENT")
  for _, stat in ipairs({"Str","Dex","Int"}) do
    local low=stat:lower()
    local effective=b.calcsTab.mainOutput[stat]
    assert(finite(effective) and finite(req[low.."Mod"])
      and (base[low]==nil or finite(base[low])),"R2_ITEM_REQUIREMENT_UNKNOWN")
    assert(math.max(req[low.."Mod"],base[low] or 0)<=effective,"R2_ITEM_REQUIREMENT")
  end
end
function M.run(b,wire,operations,observation,structure)
  assert(type(wire)=="string" and #wire<=128,"R2_UNEXPECTED_FIXTURE")
  local plan,pos,err=json.decode(wire,1,json.null)
  assert(not err and type(plan)=="table" and #plan==2 and pos==#wire+1,
    "R2_UNEXPECTED_FIXTURE")
  local oldId,newId=unpack(plan)
  assert(id(oldId) and id(newId) and oldId~=newId,"R2_UNEXPECTED_FIXTURE")
  local tab=b.itemsTab
  local set=tab.activeItemSet
  local slot=tab.slots["Weapon 1"]
  local original,candidate=tab.items[oldId],tab.items[newId]
  assert(original and candidate and original.id==oldId and candidate.id==newId
    and slot.selItemId==oldId and set["Weapon 1"].selItemId==oldId,"R2_ITEM_READBACK")
  local actor=b.calcsTab.mainEnv.player
  local before=observation.key(observation.capture(b))
  local structuralBefore=structure.encode(structure.capture(b))
  local identityBefore=structure.encode(structure.nativeIdentity(b))
  local inventoryBefore=structure.encode(structure.inventory(b))
  local raw={}
  for key,item in pairs(tab.items) do raw[key]={item=item,raw=item.raw} end
  local function sameInventory()
    assert(inventoryBefore==structure.encode(structure.inventory(b))
      and identityBefore==structure.encode(structure.nativeIdentity(b)),"R2_ITEM_READBACK")
    for key,item in pairs(tab.items) do
      assert(raw[key] and raw[key].item==item and raw[key].raw==item.raw,"R2_ITEM_READBACK")
    end
  end
  -- All recoverable refusals precede the native write.
  local ok,reason=pcall(function()
    assert(#tab.itemSetOrderList==1 and not set.useSecondWeaponSet
      and not b.characterLevelAutoMode,"R2_ITEM_SLOT")
    for _, name in ipairs({"Weapon 2","Weapon 1 Swap","Weapon 2 Swap"}) do
      assert(tab.slots[name].selItemId==0 and set[name].selItemId==0,"R2_ITEM_SLOT")
    end
    for _, equipped in pairs(tab.slots) do
      assert(equipped.selItemId~=newId,"R2_ITEM_SLOT")
    end
    assert(normalWeapon(original,tab) and normalWeapon(candidate,tab)
      and original.base.type==candidate.base.type,"R2_ITEM_SLOT")
    local skill=actor.mainSkill
    local group=b.skillsTab.socketGroupList[b.mainSocketGroup]
    assert(group and group.enabled and not group.source and skill and skill.skillTypes[SkillType.Attack]
      and skill.activeEffect and skill.activeEffect.grantedEffect.weaponTypes
      and skill.activeEffect.grantedEffect.weaponTypes[candidate.base.type]
      and actor.itemList["Weapon 1"]==original and not actor.itemList["Weapon 2"]
      and actor.weaponData1==original.weaponData[1],"R2_ITEM_SLOT")
    requirements(b,original)
    requirements(b,candidate)
  end)
  if not ok then
    local rejected=tostring(reason):match(": (R2_[A-Z_]+)$")
    assert((rejected=="R2_ITEM_SLOT" or rejected=="R2_ITEM_REQUIREMENT"
      or rejected=="R2_ITEM_REQUIREMENT_UNKNOWN") and before==observation.key(observation.capture(b))
      and structuralBefore==structure.encode(structure.capture(b)),"R2_EXPECTED_REJECTION")
    sameInventory()
    return "REJECTED",rejected
  end
  local stats={}
  for _, name in ipairs({"Str","Dex","Int"}) do stats[name]=b.calcsTab.mainOutput[name] end
  tab:EquipItemInSet(candidate,tab.activeItemSetId)
  b.modFlag=true
  b.buildFlag=true
  runCallback("OnFrame")
  actor=b.calcsTab.mainEnv.player
  assert(not launch.promptMsg and slot.selItemId==newId and set["Weapon 1"].selItemId==newId
    and actor.itemList["Weapon 1"]==candidate and not actor.itemList["Weapon 2"]
    and actor.weaponData1==candidate.weaponData[1]
    and actor.mainSkill.skillTypes[SkillType.Attack],"R2_ITEM_READBACK")
  for _, name in ipairs({"Str","Dex","Int"}) do
    assert(b.calcsTab.mainOutput[name]==stats[name],"R2_ITEM_REQUIREMENT")
  end
  -- Post-write failures abort the whole isolated request, never a clean refusal.
  requirements(b,candidate)
  sameInventory()
  return "APPLIED","NONE"
end
return M
