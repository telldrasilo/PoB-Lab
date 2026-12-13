-- SPDX-License-Identifier: GPL-3.0-only
-- Internal ordinary-gem qualification worker. Only invoked inside a pre-staged
-- disposable v0.25.0 engine. No filenames, native commands or XML on errors.
local function insist(ok, reason)
  if not ok then error("MIGRATION_" .. reason, 0) end
  return ok
end

local function only(parent, name)
  local match
  for _, child in ipairs(parent) do
    if type(child) == "table" and child.elem == name then
      insist(not match, "MULTIPLE_" .. name:upper())
      match = child
    end
  end
  return insist(match, "MISSING_" .. name:upper())
end

local function parse(xml)
  local nodes = common.xml.ParseXML(xml)
  insist(nodes and #nodes == 1 and nodes[1].elem == "PathOfBuilding2", "XML")
  return nodes[1]
end

local scriptDir = assert(arg[0]:match("^(.*[/\\])"))
local normalizeDefaults = dofile(scriptDir .. "migration-1_0-defaults.lua")
local cache = { PlayerStat = true, MinionStat = true, FullDPSSkill = true, Buffs = true }
local function structuralXml(root, knight)
  -- These four Build children are cached numerical/display outputs of Save,
  -- and can change when a gem level changes. Retain every input section.
  local descriptor = only(root, "Build")
  for i = #descriptor, 1, -1 do
    if type(descriptor[i]) == "table" and cache[descriptor[i].elem] then
      table.remove(descriptor, i)
    end
  end
  normalizeDefaults(root, nil, knight)
  return insist(common.xml.ComposeXML(root), "XML")
end

-- Tree selection is ordinal. Each other section has its own ID namespace.
local function selectedChild(root, section, kind, knight)
  local parent = only(root, section)
  if not knight then return only(parent, kind) end
  local wanted = parent.attrib["active" .. kind]
  local selected, index = nil, 0
  for _, row in ipairs(parent) do
    if type(row) == "table" and row.elem == kind then
      index = index + 1
      local key = kind == "Spec" and tostring(index) or row.attrib.id
      if key == wanted then
        insist(not selected, "MULTIPLE_" .. kind:upper())
        selected = row
      end
    end
  end
  return insist(selected, "MISSING_" .. kind:upper())
end

-- SkillsTab may round-trip an unresolved name verbatim. Check every set
-- before equality, and require exact name resolution rather than a fuzzy hit.
local function resolveNames(root)
  for _, set in ipairs(only(root, "Skills")) do
    for _, group in ipairs(set) do
      for _, gem in ipairs(group) do
        local g = gem.attrib
        if gem.elem == "Gem" and not (g.skillId or g.gemId or g.variantId) then
          local err, data = build.skillsTab:FindSkillGem(g.nameSpec)
          insist(not err and data and data.name == g.nameSpec, "GEM_IDENTITY")
          g.skillId, g.gemId, g.variantId = data.grantedEffectId, data.gameId, data.variantId
        end
      end
    end
  end
end

local function findAction(root, skillId, knight)
  local descriptor = only(root, "Build").attrib
  local spec = selectedChild(root, "Tree", "Spec", knight)
  local itemSet = selectedChild(root, "Items", "ItemSet", knight)
  local skillSet = selectedChild(root, "Skills", "SkillSet", knight)
  selectedChild(root, "Config", "ConfigSet", knight)
  local selectedSet = tonumber(itemSet.attrib.weaponSet)
  insist(spec.attrib.treeVersion == "1_0" and descriptor.targetVersion == "0_1"
    and descriptor.characterLevelAutoMode == "false", "PROFILE")
  insist(selectedSet == 1 or selectedSet == 2, "THIRD_SET_UNSUPPORTED")
  for _, section in ipairs(spec) do
    insist(type(section) ~= "table" or section.elem ~= "WeaponSet3", "THIRD_SET_UNSUPPORTED")
  end
  for _, slot in ipairs(itemSet) do
    if type(slot) == "table" and slot.elem == "Slot" and
        (slot.attrib.name == "Weapon 1 Set 3" or slot.attrib.name == "Weapon 2 Set 3") then
      insist(slot.attrib.itemId == "0", "THIRD_SET_UNSUPPORTED")
    end
  end
  local index, selected = 0, nil
  for _, group in ipairs(skillSet) do
    if type(group) == "table" and group.elem == "Skill" then
      insist(not group.attrib.removed, "REMOVED_GROUP_UNSUPPORTED")
      index = index + 1
      if index == tonumber(descriptor.mainSocketGroup) then selected = group end
    end
  end
  insist(selected and selected.attrib.enabled == "true" and selected.attrib["set" .. selectedSet] == "true"
    and not selected.attrib.source, "SELECTED_GROUP")
  local target
  for _, node in ipairs(selected) do
    if type(node) == "table" and node.elem == "Gem" and node.attrib.skillId == skillId then
      insist(not target and node.attrib.enabled == "true" and node.attrib.gemId and node.attrib.variantId
        and node.attrib.corrupted ~= "true" and (tonumber(node.attrib.corruptLevel) or 0) == 0, "GEM_IDENTITY")
      target = node
    end
  end
  return insist(target, "GEM_IDENTITY"), selectedSet, selected
end

local fields = {
  "Life","Mana","Spirit","EnergyShield","LifeUnreserved","ManaUnreserved","SpiritUnreserved",
  "EnergyShieldUnreserved","TotalDPS","AverageDamage","Speed","ManaCost","LifeCost","ESCost",
  "LifeRegen","ManaRegen","EnergyShieldRegen","TotalEHP","PhysicalMaximumHitTaken",
  "FireMaximumHitTaken","ColdMaximumHitTaken","LightningMaximumHitTaken","ChaosMaximumHitTaken",
  "FireResist","ColdResist","LightningResist","ChaosResist",
  "LifeLeechRate","ManaLeechRate","EnergyShieldLeechRate","SkillTriggerRate","TriggerRateCap",
}
-- PoB preserves unparsed modifier text in SaveDB but ignores it in
-- Item:BuildModListForSlotNum. Refuse before presenting a measurement.
local function checkItemModifiers(items, knight)
  local unmodelledRefresh
  for _, item in pairs(items) do
    for _, category in ipairs({"classRequirementModLines","buffModLines","enchantModLines","runeModLines","implicitModLines","explicitModLines"}) do
      for _, line in ipairs(item[category] or {}) do
        if line.extra then
          -- The pinned sword base declares this implicit, but ModParser
          -- has no refresh model. Only report native hits with a warning.
          insist(knight and category=="implicitModLines" and item.base.implicit==
            "Hits have (10-15)% chance to refresh Bleeding Duration" and
            line.line:match("^Hits have 1[0-5]%% chance to refresh Bleeding Duration$"), "UNPARSED_ITEM_MOD")
          unmodelledRefresh=true
        end
      end
    end
  end
  return unmodelledRefresh
end

local function selectSupport(group, request)
  insist(request.skillId == "SupportRapidCastingPlayer", "SUPPORT_UNSUPPORTED")
  local target
  for _, child in ipairs(group) do
    if type(child) == "table" and child.elem == "Gem" and child.attrib.skillId == request.skillId then
      local a=child.attrib
      insist(not target and a.gemId=="Metadata/Items/Gems/SupportGemArcaneTempo"
        and a.variantId=="RapidCastingSupport" and a.level=="1" and a.quality=="0"
        and a.corrupted~="true" and (a.enabled=="true" or a.enabled=="false"), "SUPPORT_IDENTITY")
      target=child
    end
  end
  insist(target, "SUPPORT_MISSING")
  if request.enabled ~= nil then
    insist(type(request.enabled)=="boolean" and target.attrib.enabled ~= tostring(request.enabled), "SUPPORT_NO_CHANGE")
    target.attrib.enabled=tostring(request.enabled)
  end
  return target
end

local function supportReadback(b,active,mainGem,group,declared)
  local selected,applied=nil,false
  for _, g in ipairs(group.gemList) do
    if g.skillId == declared.attrib.skillId then
      local exact=b.data.gemsByGameId[declared.attrib.gemId]
      insist(not selected and exact and g.gemData==exact[declared.attrib.variantId]
        and g.gemData.grantedEffect.support and g.gemData.reqInt==100 and g.level==1
        and g.quality==0 and g.enabled==(declared.attrib.enabled=="true"), "SUPPORT_READBACK")
      selected=g
    end
  end
  insist(selected,"SUPPORT_READBACK")
  -- This first support mutation covers a single support budget. Do not
  -- promise another enabled support fits when the active set is more complex.
  for _, sg in ipairs(b.skillsTab.socketGroupList) do
    for _, g in ipairs(sg.gemList) do
      if sg.enabled and g.enabled and g.gemData and g.gemData.grantedEffect.support then
        insist(g==selected, "SUPPORT_BUDGET_UNSUPPORTED")
      end
    end
  end
  insist(not selected.enabled or b.calcsTab.mainOutput.Int>=5,"SUPPORT_REQUIREMENTS")
  for _, effect in ipairs(active.effectList) do
    if effect.srcInstance==selected and effect.grantedEffect==selected.gemData.grantedEffect and
        not effect.superseded and effect.isSupporting and effect.isSupporting[mainGem] then applied=true end
  end
  insist(applied==selected.enabled,"SUPPORT_NOT_APPLIED")
  return {skillId=selected.skillId,enabled=selected.enabled,applied=applied}
end

-- Fixed optional-quest-free Act 1 benchmark. Check every registered choice
-- against the native configuration on creation and on every fresh load.
local function verifyActOne(env)
  local config, output = env.configInput, env.player.output
  insist(config.resistancePenalty == 0 and env.enemyLevel == 12, "DESIGN_READBACK")
  local checked = 0
  for _, quest in ipairs(build.data.questRewards) do
    if quest.useConfig then
      local key = "quest" .. quest.Description .. quest.Area .. quest.Info
      if quest.Stat then
        insist(config[key] == false, "DESIGN_READBACK")
      else
        insist(quest.Options and config[key] == "None", "DESIGN_READBACK")
      end
      checked = checked + 1
    end
  end
  -- CalcDefence clamps displayed Life/Mana/Spirit to at least one. Verify
  -- the underlying Spirit pool as well as that exact native projection.
  insist(checked == 17 and env.player.modDB:Sum("BASE", nil, "Spirit") == 0
    and output.Spirit == 1 and output.FireResist == 0
    and output.ColdResist == 0 and output.LightningResist == 0, "DESIGN_READBACK")
end

-- Only the separately admitted dev executor accepts this read-only trial.
local function swordReadback(active, gem, group, native, req, json)
  local sword = native.player.itemList["Weapon 1"]
  local missing = not sword and active.disableReason == "Main Hand weapon is not usable with this skill"
    and active.activeEffect.statSet.skillFlags.disable and not native.player.output.TotalDPS and not native.player.output.AverageDamage
  insist((missing or sword and sword.type == "Two Hand Sword") and not native.player.itemList["Weapon 2"], "WEAPON_READBACK")
  local selected = active.activeEffect.statSet
  local out = native.player.output
  local rapid = false
  for _, linked in ipairs(group.gemList) do
    if linked ~= gem and linked.enabled then
      local applied = false
      for _, effect in ipairs(active.effectList) do
        if effect.srcInstance == linked and effect.grantedEffect == linked.gemData.grantedEffect
            and not effect.superseded and effect.isSupporting and effect.isSupporting[gem] then applied = true end
      end
      insist(applied, "SUPPORT_NOT_APPLIED")
      if linked.skillId == "SupportRapidAttacksPlayer" then
        insist(not rapid and out.Dex >= 5, "SUPPORT_REQUIREMENTS")
        rapid = true
      end
    end
  end
  local needs = {level=req}
  for _, item in pairs(native.player.itemList) do
    local r = item.requirements
    if r then
      insist(math.max(r.level or 0, r.naturalLevel or 0, r.runeLevel or 0) <= build.characterLevel, "GEM_REQUIREMENTS")
    end
  end
  insist(missing or sword.requirements and type(sword.requirements.level)=="number", "WEAPON_READBACK")
  insist(not (native.itemWarnings and native.itemWarnings.socketLimitWarning), "SUPPORT_BUDGET_UNSUPPORTED")
  for _, attr in ipairs({"Str", "Dex", "Int"}) do
    local aggregate = out["Req" .. attr]
    -- PoB omits attributes without a positive requirement.
    insist(aggregate == nil or (type(aggregate) == "number" and out[attr] >= aggregate), "GEM_REQUIREMENTS")
    needs[attr] = calcLib.getGemStatRequirement(req, gem.gemData["req" .. attr], false)
  end
  insist(gem.gemData.Tier and gem.level >= gem.gemData.Tier, "GEM_REQUIREMENTS")
  return {revision="76a451c47424c483ed5efb1e90d8ce1db524119a", weaponId=sword and sword.id or json.null,
    statSet=selected.index, label=selected.statSet.label, rapidAttacks=rapid, requirements=needs,
    spiritBase=native.player.modDB:Sum("BASE",nil,"Spirit") or json.null,
    manaPerSecond=out.ManaPerSecondCost or json.null, lifePerSecond=out.LifePerSecondCost or json.null,
    esPerSecond=out.ESPerSecondCost or json.null}
end

local primaryId = "poe2-pob2-0250-dev-76a451c"
local function zombieReadback(active, native)
    local minion = active.minion
    insist(minion and minion == native.minion and minion.type == "RaisedZombie" and
      minion.minionData == build.data.minions.RaisedZombie and minion.parent == native.player
      and minion.mainSkill and minion.mainSkill.activeEffect and minion.output, "MINION_READBACK")
    local effect = minion.mainSkill.activeEffect.grantedEffect
    local life, dps = minion.output.Life, minion.output.TotalDPS
    insist(effect and type(effect.id) == "string" and type(life) == "number" and life > 0
      and life < math.huge and type(dps) == "number" and dps > 0 and dps < math.huge, "MINION_READBACK")
    return effect.id, life, dps
end
local function observe(request, json, sha)
  local xml, id = request.xml, request.skillId
  local resolvedName
  if request.profileId == primaryId and type(id) == "string" then resolvedName = id:match("^name:(.+)$") end
  insist(type(xml) == "string" and #xml <= 768 * 1024 and type(id) == "string" and (resolvedName
    or #id <= 96 and id:match("^[A-Za-z][A-Za-z0-9_]*$")), "ARGUMENT")
  local root = parse(xml)
  if request.profileId then
    insist(not request.level and not request.support, "ARGUMENT")
    loadBuildFromXML(xml, "PoB Lab 1.0 gem comparison")
    resolveNames(root)
    if resolvedName then
      local err, data = build.skillsTab:FindSkillGem(resolvedName)
      insist(not err and data and data.name == resolvedName, "GEM_IDENTITY")
      id = data.grantedEffectId
    end
  end
  local sword = request.profileId and (request.profileId ~= primaryId or request.sword)
  local target, selectedSet, groupXml = findAction(root, id, request.profileId)
  local sourceLevel = tonumber(target.attrib.level)
  insist(sourceLevel and sourceLevel >= 1 and sourceLevel <= 20, "GEM_LEVEL")
  local support
  if request.support then
    insist(type(request.support)=="table" and request.level==nil,"ARGUMENT")
    support=selectSupport(groupXml, request.support)
  end
  local edited = request.level ~= nil or (support and request.support.enabled~=nil)
  if request.level ~= nil then
    local level = request.level
    insist(type(level) == "number" and level == math.floor(level) and level >= 1
      and level <= 20 and level ~= sourceLevel, "GEM_LEVEL")
    target.attrib.level = tostring(level)
  end
  if edited then xml = insist(common.xml.ComposeXML(root), "XML") end
  if not request.profileId then loadBuildFromXML(xml, "PoB Lab 1.0 gem comparison") end
  insist(not launch.promptMsg and main.mode == "BUILD" and not build.dbFileName, "IMPORT")
  local refresh = checkItemModifiers(build.itemsTab.items, request.profileId)
  local registry = build.data.gemsByGameId[target.attrib.gemId]
  local exact = registry and registry[target.attrib.variantId]
  insist(exact and exact.grantedEffectId == id, "GEM_IDENTITY")
  if exact.tags.meta or exact.tags.trigger then insist(false, "META_TRIGGER_UNSUPPORTED") end
  if exact.tags.minion and id ~= "RaiseZombiePlayer" then insist(false, "MINION_UNSUPPORTED") end
  local saved = insist(build:SaveDB("PoB Lab 1.0 gem comparison"), "SAVE")
  local roundTrip = parse(saved)
  local canonical = structuralXml(roundTrip, request.profileId)
  local supplied = structuralXml(root, request.profileId)
  if canonical ~= supplied then
    insist(request.profileId, "LOSSY_IMPORT")
    normalizeDefaults(root, roundTrip)
    insist(common.xml.ComposeXML(roundTrip) == insist(common.xml.ComposeXML(root), "XML"), "LOSSY_IMPORT")
  end
  local native = build.calcsTab.mainEnv
  if request.campaign ~= nil then
    insist(request.campaign == "act1-unclaimed" and id == "LightningArrowPlayer", "DESIGN_READBACK")
    verifyActOne(native)
  end
  local out, active = native.player.output, native.player.mainSkill
  if sword and request.profileId == primaryId then
    local weapon = native.player.itemList["Weapon 1"]
    if (weapon and weapon.type ~= "Two Hand Sword") or native.player.itemList["Weapon 2"] then sword = false end
  end
  local gem = active and active.activeEffect.srcInstance
  local group = build.skillsTab.socketGroupList[build.mainSocketGroup]
  local present = false
  for _, instance in ipairs(group and group.gemList or {}) do
    if instance == gem then present = true end
  end
  insist(present and exact and gem.gemData == exact and not exact.grantedEffect.support and
    exact.grantedEffectId == id and gem.enabled and gem.level == tonumber(target.attrib.level)
    and active.activeEffect.grantedEffect.id == id and
    ((sword and not native.player.itemList["Weapon 1"]) or
      (not active.disableReason and not active.activeEffect.statSet.skillFlags.disable)), "GEM_READBACK")
  insist(native.mode == "MAIN" and out == build.calcsTab.mainOutput and native.weaponSet == selectedSet
    and build.itemsTab.activeItemSet.weaponSet == selectedSet, "WEAPON_READBACK")
  local req = insist(exact.grantedEffect.levels[gem.level], "GEM_LEVEL").levelRequirement
  -- A disabled unarmed selection has no attack measurement. Still report
  -- its actual required level and the character's independent defences.
  insist(type(req) == "number" and (req <= build.characterLevel or
    sword and not native.player.itemList["Weapon 1"] and active.disableReason), "GEM_REQUIREMENTS")
  for _, attr in ipairs({"Str", "Dex", "Int"}) do
    local need = calcLib.getGemStatRequirement(req, exact["req" .. attr], false)
    insist(type(need) == "number" and type(out[attr]) == "number" and out[attr] >= need, "GEM_REQUIREMENTS")
  end
  local measured = {}
  local function measure(key)
    local metric = key
    -- Dev CalcOffence publishes the final rates after redirection as *LeechRateTotal.
    if request.profileId and key:match("LeechRate$") then metric = key .. "Total" end
    local n = out[metric]
    if type(n) == "number" and n == n and math.abs(n) < math.huge then
      measured[key] = string.format("%.17g", n)
    else
      measured[key] = json.null
    end
  end
  for _, key in ipairs(fields) do measure(key) end
  if id == "ContagionPlayer" then
    for _, linked in ipairs(group.gemList) do
      local data = linked.gemData
      if linked.enabled and data and data.grantedEffect and data.grantedEffect.support then
        local applied = false
        for _, effect in ipairs(active.effectList) do
          if effect.srcInstance == linked and effect.grantedEffect == data.grantedEffect
            and not effect.superseded and effect.isSupporting and effect.isSupporting[gem] then applied = true end
        end
        insist(applied, "GEM_READBACK")
      end
    end
    for _, key in ipairs({"TotalDot", "TotalDotInstance", "ChaosDot", "Duration"}) do measure(key) end
  end
  -- Compare the complete input across all phases, ignoring exactly the edited
  -- gem level. This includes equipment, supports, inactive slot content,
  -- passive allocations, input flags, and all scenario selections.
  local companion
  if id == "RaiseZombiePlayer" then
    local effect, life, dps = zombieReadback(active, native)
    companion = {type="RaisedZombie", skillId=effect, life=string.format("%.17g",life), dps=string.format("%.17g",dps)}
  end
  local observedSupport
  if support then
    observedSupport=supportReadback(build,active,gem,group,support)
    support.attrib.enabled="false"
  elseif not request.profileId then
    target.attrib.level = "0"
  end
  -- Bind the repeat and independent import to the entire native save,
  -- including generated defaults and grants removed only in the pair above.
  local structure = sha(request.profileId and canonical or structuralXml(root))
  return { unmodelledRefresh = refresh, version = launch.versionNumber, tree = build.spec.treeVersion, target = build.targetVersion,
    sourceSha256 = sha(request.xml), structure = structure, resolvedName = resolvedName, skillId = id, gemLevel = gem.level,
    className = build.spec.curClassName, characterLevel = build.characterLevel,
    selectedSet = selectedSet, effectiveSet = native.weaponSet,
    spec = build.treeTab.activeSpec, itemSet = build.itemsTab.activeItemSetId,
    skillSet = build.skillsTab.activeSkillSetId, configSet = build.configTab.activeConfigSetId,
    mainGroup = build.mainSocketGroup, enemyLevel = native.enemyLevel, skillPart = active.skillPart or json.null,
    statSet = request.profileId and not sword and active.activeEffect.statSet.index or nil,
    sword = sword and swordReadback(active, gem, group, native, req, json) or nil,
    boss = native.configInput.enemyIsBoss or json.null, stats = measured, companion = companion, support = observedSupport, xml = (edited or request.export == true) and saved or nil }
end

-- Reproducible source-backed ordinary attack design. This is a single
-- campaign benchmark, with no random gear, item affixes or passive spending.
local function designRanger(request, json, sha)
  insist(request.design == "ranger-lightning-arrow-campaign" and next(request) == "design" and next(request, "design") == nil, "DESIGN")
  newBuild()
  local classId = build.spec.tree.classNameMap.Ranger
  insist(classId and build.spec.tree.classes[classId].integerId == 2, "DESIGN_CLASS")
  build.spec:SelectClass(classId)
  build.characterLevelAutoMode = false
  build.characterLevel = 12
  local tab, slot = build.itemsTab, "Weapon 1"
  local bow = new("Item"):Item("Rarity: NORMAL\nCrude Bow\nQuality: 0\nItem Level: 1\n")
  insist(bow.baseName == "Crude Bow" and bow.type == "Bow" and bow.rarity == "NORMAL"
    and tab:IsItemValidForSlot(bow, slot) and tab.slots[slot].selItemId == 0, "DESIGN_WEAPON")
  tab:AddItem(bow, true)
  tab.slots[slot]:SetSelItemId(bow.id)
  tab:PopulateSlots()
  build.skillsTab:PasteSocketGroup("skillId:LightningArrowPlayer Lightning Arrow 1/0  1\n")
  local target
  for i, group in ipairs(build.skillsTab.socketGroupList) do
    for _, gem in ipairs(group.gemList) do
      if not group.source and gem.skillId == "LightningArrowPlayer" then
        insist(not target and gem.level == 1 and gem.quality == 0, "DESIGN_GEM")
        target = i
      end
    end
  end
  build.mainSocketGroup = insist(target, "DESIGN_GEM")
  build.importTab:ImportQuestRewardConfig({})
  build.configTab.input.resistancePenalty = 0
  build.configTab.input.enemyLevel = 12
  build.configTab.input.enemyIsBoss = "None"
  build.configTab.input.conditionEnemyShocked = false
  build.configTab:BuildModList()
  build.modFlag, build.buildFlag = true, true
  runCallback("OnFrame")
  local env = build.calcsTab.mainEnv
  verifyActOne(env)
  local equipped = env.player.itemList[slot]
  insist(not launch.promptMsg and build.spec.curClassName == "Ranger" and build.characterLevel == 12
    and env.weaponSet == 1 and tab.activeItemSet.weaponSet == 1 and equipped == bow and bow.id
    and tab.activeItemSet[slot].selItemId == bow.id and env.enemyLevel == 12
    and not env.enemyDB:Flag(nil, "Condition:Shocked")
    and env.player.mainSkill.activeEffect.grantedEffect.id == "LightningArrowPlayer"
    and env.player.output.TotalDPS > 0 and env.player.output.ManaCost > 0, "DESIGN_READBACK")
  local paid, asc, secondary, sockets, first, second, third = build.spec:CountAllocNodes()
  insist(paid == 0 and asc == 0 and secondary == 0 and sockets == 0
    and first == 0 and second == 0 and third == 0, "DESIGN_PASSIVES")
  local xml = insist(build:SaveDB("Ranger Lightning Arrow"), "SAVE")
  return {xml = xml, sourceSha256 = sha(xml), weaponId = bow.id}
end

assert(loadfile(scriptDir .. "headless-bootstrap.lua"))("0.25.0")
assert(latestTreeVersion == "1_0" and liveTargetVersion == "0_1", "MIGRATION_ENGINE")
local json, sha = require("dkjson"), require("sha2").sha256
local bytes = assert(io.stdin:read(2 * 1024 * 1024 + 1))
assert(#bytes <= 2 * 1024 * 1024)
local request, pos, err = json.decode(bytes)
assert(not err and pos == #bytes + 1 and type(request) == "table")
if request.witch then
  assert(loadfile(scriptDir .. "build-lab-worker.lua"))(request.witch)
  return
end
if request.design and request.profileId == primaryId then request.profileId = nil end
if request.plan then
  local plan = request.plan
  local module = dofile(scriptDir .. "build-experiment-native.lua")
  local function validate(xml, b)
    local root = parse(xml)
    resolveNames(root)
    findAction(root, plan.action.skillId, true)
    b.labZombieReadback = zombieReadback
    local refresh = checkItemModifiers(b.itemsTab.items, true)
    local saved = parse(insist(b:SaveDB("PoB Lab experiment"), "SAVE"))
    if structuralXml(root, true) ~= structuralXml(saved, true) then
      normalizeDefaults(root, saved)
      insist(common.xml.ComposeXML(root) == common.xml.ComposeXML(saved), "LOSSY_IMPORT")
    end
    return refresh and true or nil
  end
  local ok, result = pcall(function()
    local root = parse(plan.input)
    loadBuildFromXML(plan.input, "PoB Lab experiment")
    resolveNames(root)
    plan.xml = plan.phase == 'verify' and plan.input or insist(common.xml.ComposeXML(root), "XML")
    return module.run(scriptDir, plan, validate)
  end)
  local reply
  if ok then reply = {version=1, status="OK", requestSha256=sha(bytes), result=result}
  else
    local reason = tostring(result):match("(EXPERIMENT_[A-Z_]+)$")
      or "EXPERIMENT_" .. (tostring(result):match("^MIGRATION_([A-Z_]+)$") or "ENGINE")
    reply = {version=1, status="REJECTED", reason=reason}
  end
  local encoded = assert(json.encode(reply))
  assert(#encoded < 1024 * 1024 - 128)
  io.write("\nPOB2_EXPERIMENT_WIRE_V1\t", encoded, "\n")
  return
end
local ok, record = pcall(request.design and designRanger or observe, request, json, sha)
local envelope
if ok then envelope = {status = "OK", record = record}
else envelope = {status = "REJECTED", reason = type(record) == "string"
  and record:match("^(MIGRATION_[A-Z_]+)$") or "MIGRATION_ENGINE"} end
local encoded = assert(json.encode(envelope))
assert(#encoded < 1024 * 1024 - 128)
io.write("\nPOB2_MIGRATION_GEM_TRIAL_V1\t", encoded, "\n")
