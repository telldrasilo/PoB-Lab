-- SPDX-License-Identifier: GPL-3.0-only
-- First weapon set, ordinary normal two-handed replacement from existing
-- inventory or a typed pinned-base candidate. No arbitrary slot or raw text.
local M={}
local json=require("dkjson")
local function id(n)
  return type(n)=="number" and n==math.floor(n) and n>=1 and n<=2147483647
end
local function finite(n)
  return type(n)=="number" and n==n and math.abs(n)<math.huge
end
local function weaponShape(item,tab)
  return item and item.base and item.base.tags.twohand and item.base.tags.two_hand_weapon
    and item.base.weapon and item:GetPrimarySlot()=="Weapon 1"
    and item.weaponData and item.weaponData[1] and item.weaponData[1].type==item.base.type
    and #item.runeModLines==0 and #item.enchantModLines==0
    and #item.buffModLines==0 and (item.jewelSocketCount or 0)==0
    and tab:IsItemValidForSlot(item,"Weapon 1")
end
local function normalWeapon(item,tab)
  return weaponShape(item,tab) and item.rarity=="NORMAL" and #item.explicitModLines==0
end
-- Build from actual pinned base data, never from caller-supplied item text.
-- A single native implicit line with at most one integer range is supported.
local function createWeapon(b,tab,baseName,quality,roll)
  assert(type(baseName)=="string" and #baseName<=100 and baseName:match("^[A-Za-z][A-Za-z0-9 '%-]*$")
    and type(quality)=="number" and quality==math.floor(quality) and quality>=0 and quality<=20
    and (roll==json.null or (type(roll)=="number" and roll==math.floor(roll) and roll>=0 and roll<=10000)),
    "R2_UNEXPECTED_FIXTURE")
  local base=b.data.itemBases[baseName]
  assert(base and base.weapon and base.tags and base.tags.twohand and base.tags.two_hand_weapon
    and type(base.req)=="table","R2_ITEM_BASE")
  local implicit=base.implicit
  if implicit then
    assert(type(implicit)=="string" and #implicit>0 and #implicit<=256
      and not implicit:find("%c"),"R2_ITEM_IMPLICIT")
    local lo,hi=implicit:match("%((%d+)%-(%d+)%)")
    if lo then
      assert(roll~=json.null and roll>=tonumber(lo) and roll<=tonumber(hi),"R2_ITEM_IMPLICIT")
      local n
      implicit,n=implicit:gsub("%(%d+%-%d+%)",tostring(roll))
      assert(n==1,"R2_ITEM_IMPLICIT")
    else
      assert(roll==json.null,"R2_ITEM_IMPLICIT")
    end
    assert(not implicit:find("[()]"),"R2_ITEM_IMPLICIT")
  else
    assert(roll==json.null,"R2_ITEM_IMPLICIT")
  end
  local raw="Rarity: NORMAL\n"..baseName.."\nQuality: "..quality
    .."\nLevelReq: "..math.max(1,base.req.level or 0).."\nImplicits: "..(implicit and 1 or 0).."\n"
    ..(implicit and implicit.."\n" or "")
  local item=new("Item",raw)
  assert(item and item.base==base and item.baseName==baseName and item.quality==quality
    and normalWeapon(item,tab),"R2_ITEM_BASE")
  assert(#item.implicitModLines==(implicit and 1 or 0),"R2_ITEM_IMPLICIT")
  if implicit then
    local mod=item.implicitModLines[1]
    assert(mod.line==implicit and not mod.extra and type(mod.modList)=="table"
      and #mod.modList>0,"R2_ITEM_IMPLICIT")
  end
  return item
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
function M.run(b,wire,operations,observation,structure,scriptDir)
  assert(type(wire)=="string" and #wire<=512,"R2_UNEXPECTED_FIXTURE")
  local plan,pos,err=json.decode(wire,1,json.null)
  assert(not err and type(plan)=="table" and (#plan==2 or #plan==5 or #plan==10) and pos==#wire+1,
    "R2_UNEXPECTED_FIXTURE")
  local crafting=#plan==10
  local creating=#plan>=5
  local oldId,newId,baseName,quality,roll,ilvl,prefixId,prefixValue,suffixId,suffixValue=unpack(plan)
  local rare,affixPlan
  if crafting then
    assert(type(scriptDir)=="string" and #scriptDir>0,"R2_SCRIPT_PATH")
    rare=dofile(scriptDir.."rare-weapon.lua")
  end
  local function candidateValid(item,tab)
    if not crafting then return normalWeapon(item,tab) end
    return weaponShape(item,tab) and item.rarity=="RARE" and #item.explicitModLines==2
  end
  assert(id(oldId) and id(newId) and oldId~=newId,"R2_UNEXPECTED_FIXTURE")
  local tab=b.itemsTab
  local set=tab.activeItemSet
  local slot=tab.slots["Weapon 1"]
  local original,candidate=tab.items[oldId],tab.items[newId]
  assert(original and original.id==oldId
    and ((creating and not candidate) or (not creating and candidate and candidate.id==newId))
    and slot.selItemId==oldId and set["Weapon 1"].selItemId==oldId,"R2_ITEM_READBACK")
  if creating then
    local nextId=1
    while tab.items[nextId] do nextId=nextId+1 end
    assert(nextId==newId,"R2_ITEM_READBACK")
  end
  local actor=b.calcsTab.mainEnv.player
  local before=observation.key(observation.capture(b))
  local structuralBefore=structure.encode(structure.capture(b))
  local inventoryBefore=structure.inventory(b)
  local identityValueBefore=structure.nativeIdentity(b)
  local raw={}
  for key,item in pairs(tab.items) do raw[key]={item=item,raw=item.raw} end
  local function sameInventory(added)
    local observed=structure.inventory(b)
    local identity=structure.nativeIdentity(b)
    local expected=inventoryBefore
    local expectedIdentity=identityValueBefore
    if added then
      assert(creating and tab.items[newId]==candidate and candidate.id==newId,"R2_ITEM_READBACK")
      -- Prove exactly the new candidate is added, then compare the old records.
      local filtered,ids={},{}
      local newCount=0
      for _, row in ipairs(observed) do
        if row[1]==newId then
          newCount=newCount+1
          assert(row[2]==baseName and row[3]==original.base.type and row[4]==(crafting and "RARE" or "NORMAL")
            and row[5]==quality,"R2_ITEM_READBACK")
        else filtered[#filtered+1]=row end
      end
      for _, itemId in ipairs(identity[1]) do
        if itemId~=newId then ids[#ids+1]=itemId end
      end
      assert(newCount==1 and #observed==#expected+1 and #identity[1]==#expectedIdentity[1]+1,
        "R2_ITEM_READBACK")
      observed=setmetatable(filtered,getmetatable(expected))
      identity[1]=setmetatable(ids,getmetatable(expectedIdentity[1]))
    end
    assert(structure.encode(expected)==structure.encode(observed)
      and structure.encode(expectedIdentity)==structure.encode(identity),"R2_ITEM_READBACK")
    for key,item in pairs(tab.items) do
      if not (added and key==newId) then
        assert(raw[key] and raw[key].item==item and raw[key].raw==item.raw,"R2_ITEM_READBACK")
      end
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
    if creating then candidate=createWeapon(b,tab,baseName,quality,roll) end
    if crafting then
      affixPlan=rare.plan(candidate,ilvl,prefixId,prefixValue,suffixId,suffixValue)
      rare.craft(candidate,affixPlan)
    end
    assert(normalWeapon(original,tab) and candidateValid(candidate,tab)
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
    -- A failed native craft/readback is not a user guard rejection, even
    -- though the inventory has not been written. Preserve only fixed codes.
    if crafting and (rejected=="R2_ITEM_MOD_PARSE" or rejected=="R2_ITEM_IDENTITY"
      or rejected=="R2_ITEM_BASE_DELTA" or rejected=="R2_ITEM_FIXTURE"
      or rejected=="R2_ITEM_READBACK") then error(rejected,0) end
    assert((rejected=="R2_ITEM_SLOT" or rejected=="R2_ITEM_REQUIREMENT"
      or rejected=="R2_ITEM_REQUIREMENT_UNKNOWN" or (creating and
      (rejected=="R2_ITEM_BASE" or rejected=="R2_ITEM_IMPLICIT" or
       (crafting and rejected=="R2_ITEM_AFFIX"))))
      and before==observation.key(observation.capture(b))
      and structuralBefore==structure.encode(structure.capture(b)),"R2_EXPECTED_REJECTION")
    sameInventory()
    return "REJECTED",rejected
  end
  local stats={}
  for _, name in ipairs({"Str","Dex","Int"}) do stats[name]=b.calcsTab.mainOutput[name] end
  if creating then
    assert(not candidate.id and not tab.items[newId],"R2_ITEM_READBACK")
    local candidateRaw=candidate.raw
    local implicitBefore=candidate.implicitModLines[1] and candidate.implicitModLines[1].line
    tab:AddItem(candidate,true)
    assert(candidate.id==newId and tab.items[newId]==candidate,"R2_ITEM_READBACK")
    -- AddItem rebuilds mod lists. Recheck parsed identity and implicit after it.
    assert(candidateValid(candidate,tab) and candidate.baseName==baseName and candidate.quality==quality
      and candidate.raw==candidateRaw and #candidate.implicitModLines==(implicitBefore and 1 or 0),
      "R2_ITEM_READBACK")
    if implicitBefore then
      local mod=candidate.implicitModLines[1]
      assert(mod.line==implicitBefore and not mod.extra and type(mod.modList)=="table"
        and #mod.modList>0,"R2_ITEM_READBACK")
    end
  end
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
  sameInventory(creating)
  local proof=crafting and rare.verify(candidate,affixPlan) or nil
  return "APPLIED","NONE",proof
end
return M
