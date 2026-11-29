// Exact, fail-closed compatibility adaptation of the pinned upstream bridge.
// Only the temporary copy is modified; no vendor checkout or original XML writes.
import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {join} from 'node:path';
const old='  build.itemsTab.activeItemSet[slotName].active = active\n';
const replacement=old+`  -- PoB 2.68.1 calculations read the live slot, not the saved set.
  local slot = build.itemsTab.slots[slotName]
  if not slot or not slot.selItemId or slot.selItemId == 0 then return nil, 'flask slot empty' end
  slot.active = active
  if slot.controls and slot.controls.activate then
    slot.controls.activate.state = active
  end
`;
const oldRead=`    if set and set[slotName] and set[slotName].active ~= nil then
      entry.active = set[slotName].active and true or false
    end`;
const newRead=`    -- Empty slots have no item whose activation can affect calculations.
    -- NewBuild can leave their saved flags nil; ItemSet Load sets them false.
    -- For occupied activation-capable slots report BOTH flags regardless
    -- of whether the saved flag was absent or explicitly false.
    if selId > 0 and slotCtrl.controls and slotCtrl.controls.activate then
      entry.active = slotCtrl.active and true or false
      entry.savedActive = set and set[slotName] and set[slotName].active and true or false
    end`;
const treeMarker='    secondaryAscendClassId = tonumber(spec.curSecondaryAscendClassId or 0) or 0,';
const treeExtra=treeMarker+'\n    pointUsage = (function() local normal, ascendancy, secondary, sockets = spec:CountAllocNodes() local output = build.calcsTab and build.calcsTab.mainOutput return { normal = normal, ascendancy = ascendancy, secondary = secondary, sockets = sockets, extra = output and (output.ExtraPoints or 0) or nil } end)(),\n    secondaryAscendClassName = tostring(spec.curSecondaryAscendClassName or "None"),\n    primaryAscendClassName = tostring(spec.curAscendClassName or "None"),\n    availableSecondaryAscendancies = (function() local choices = {} for id, asc in pairs((spec.tree and spec.tree.alternate_ascendancies) or {}) do if type(id) == "number" and type(asc) == "table" and type(asc.name) == "string" then table.insert(choices, { id = id, name = asc.name, startNodeId = asc.startNodeId }) end end table.sort(choices, function(a,b) return a.id < b.id end) return choices end)(),';
const deltaMarker='  local classId = params.classId or current.classId or 0';
const deltaReplacement=`  -- The previous secondary start is included in get_tree(). ImportFromNodeList
  -- selects the new ascendancy, then re-allocates every supplied hash, so remove
  -- only the old engine-declared start when changing the secondary selection.
  local requestedSecondary = tonumber(params.secondaryAscendClassId)
  if requestedSecondary and requestedSecondary ~= current.secondaryAscendClassId then
    local catalog = build.spec.tree and build.spec.tree.alternate_ascendancies
    local previous = catalog and catalog[current.secondaryAscendClassId]
    if previous and previous.startNodeId then
      for i = #nodes, 1, -1 do
        if nodes[i] == previous.startNodeId then table.remove(nodes, i) end
      end
    end
  end
`+deltaMarker;
// CalcActiveSkill.lua sets the actual selected part and stage count in the
// calculated MAIN skill. Read these facts, not unvalidated saved gem fields.
const skillMarker='    calcsSkillNumber = build.calcsTab.input and build.calcsTab.input.skill_number or nil,';
const skillExtra=skillMarker+`
    effectiveMainSkill = (function()
      local env = build.calcsTab.mainEnv
      local s = env and env.player and env.player.mainSkill
      if not s then return nil end
      local effect = s.activeEffect and s.activeEffect.grantedEffect
      local function finite(n) if type(n) == "number" and n == n and math.abs(n) < math.huge then return n end end
      return { name = effect and effect.name, part = finite(s.skillPart),
        partName = s.skillPartName, stageCount = finite(s.activeStageCount),
        mineCount = finite(s.activeMineCount) }
    end)(),`;
function exactOnce(s,old,next){
  if(s.split(old).length!==2)throw Error('UPSTREAM_ADAPTER_PATCH_MISMATCH');
  return s.replace(old,next);
}
const batchEquipMarker="    res, err = M.add_item_text({ text = change.item_text, slotName = change.slot })";
const addItemMarker="  build.itemsTab:AddItem(item, params.noAutoEquip == true)";
const checkedAddItem=`  -- Explicit bounded batch target, never auto-equip elsewhere.
  if params.noAutoEquip == true and params.slotName then
    local slot = build.itemsTab.slots[params.slotName]
    if not slot or not slot:IsShown() or not build.itemsTab:IsItemValidForSlot(item, params.slotName) then
      return nil, 'batch item slot incompatible'
    end
  end
`+addItemMarker;
// Pinned ItemsTab:Save calls BuildAndParseRaw on every item during the
// upstream rollback snapshot. Compare the same engine serialization on both
// sides, not stale imported raw text. BuildRaw itself only builds local lines.
const rawItemMarker='        entry.raw = it.raw';
// Dry-run parse and equipped readback use the same pinned Item:BuildRaw.
const parsedItemMarker='    requirements = { level = req.level, str = req.str, dex = req.dex, int = req.int },';
// ConfigTab:BuildModList uses active placeholders and named custom groups,
// neither of which the upstream scalar get_config projection includes.
// Keep the complete active input evidence internal; JS exposes only its hash.
const configMarker='  cfg.enemyLevel = build.configTab.enemyLevel';
const configExtra=configMarker+`
  local tab = build.configTab
  local set = tab.configSets and tab.configSets[tab.activeConfigSetId]
  if not set then return nil, 'config set unavailable' end
  cfg._pobLabConfigSetId = tab.activeConfigSetId
  cfg._pobLabPlaceholders = {}
  for k, v in pairs(set.placeholder or {}) do
    if type(k) == "string" and (type(v) == "number" or type(v) == "string" or type(v) == "boolean") then
      cfg._pobLabPlaceholders[k] = v
    end
  end
  cfg._pobLabCustomGroups = {}
  for _, block in ipairs(set.customModsList or {}) do
    table.insert(cfg._pobLabCustomGroups, {
      title = block.title or "Default", enabled = block.enabled ~= false, text = block.text or ""
    })
  end
`;
// ModStore ItemCondition queries the MAIN player's effective itemList and
// delegates modifier matching to Item:FindModifierSubstring. Observe that
// exact predicate, not Life values, raw lines, or the UI's selected slot.
const masteryMarker='  return { masteries = result }';
const masteryExtra=`  local observed = { status = "UNKNOWN" }
  local env = build.calcsTab and build.calcsTab.mainEnv
  local items = env and env.player and env.player.itemList
  if items then
    local body = items["Body Armour"]
    if body then
      local ok, value = pcall(function() return body:FindModifierSubstring("life", "body armour") end)
      if ok and type(value) == "boolean" then
        observed = { status = "OBSERVED", hasLifeModifier = value }
      end
    else
      observed = { status = "NO_EFFECTIVE_BODY_ARMOUR" }
    end
  end
  return { masteries = result, bodyArmourLifeCondition = observed }`;
export function adaptOps(source){
  const adapted=exactOnce(exactOnce(exactOnce(exactOnce(exactOnce(source.replace(/\r\n/g,'\n'),old,replacement),oldRead,newRead),treeMarker,treeExtra),deltaMarker,deltaReplacement),skillMarker,skillExtra);
  const checked=exactOnce(exactOnce(adapted,batchEquipMarker,batchEquipMarker.replace('slotName = change.slot','slotName = change.slot, noAutoEquip = true')),addItemMarker,checkedAddItem);
  return exactOnce(exactOnce(exactOnce(exactOnce(checked,rawItemMarker,rawItemMarker+'\n        entry.canonicalRaw = it:BuildRaw()'),parsedItemMarker,parsedItemMarker+'\n    canonicalRaw = item:BuildRaw(),'),configMarker,configExtra),masteryMarker,masteryExtra);
}
// The pinned Lua protocol is sequential but has no reply identifier. Add an
// opaque per-request echo only to our disposable adapter. Test-only upstream
// clients without the field remain compatible; production requires the echo.
export function adaptBridge(source){
 const reply="local function reply(value)\n  local ok, encoded = pcall(json.encode, value)";
 const echo="local pobLabRequestId\nlocal function reply(value)\n  if pobLabRequestId then value.pobLabRequestId = pobLabRequestId end\n  local ok, encoded = pcall(json.encode, value)";
 const fallback="      error = 'response could not be serialised: ' .. tostring(encoded),";
 const request="  local request = json.decode(line)";
 const ready="reply({ ok = true, ready = true, version = { adapter = 'vanilla-stdio-v2' } })";
 return exactOnce(exactOnce(exactOnce(exactOnce(source.replace(/\r\n/g,'\n'),reply,echo),
   fallback,fallback+"\n      pobLabRequestId = pobLabRequestId,"),
   request,request+"\n  pobLabRequestId = type(request) == 'table' and type(request.pobLabRequestId) == 'string' and #request.pobLabRequestId == 36 and request.pobLabRequestId or nil"),
   ready,"reply({ ok = true, ready = true, version = { adapter = 'vanilla-stdio-v2', pobLabRequestIdEcho = true } })");
}
export async function prepareAdapter(upstreamRoot,scratchDir){
  const source=join(upstreamRoot,'lua'),dest=join(scratchDir,'pob-lab-adapter');
  await mkdir(dest,{recursive:true});
  await copyFile(join(source,'pob_compat.lua'),join(dest,'pob_compat.lua'));
  const bridge=await readFile(join(source,'vanilla_stdio_bridge.lua'),'utf8');
  await writeFile(join(dest,'vanilla_stdio_bridge.lua'),adaptBridge(bridge),'utf8');
  const ops=await readFile(join(source,'pob_ops.lua'),'utf8');
  await writeFile(join(dest,'pob_ops.lua'),adaptOps(ops),'utf8');
  return join(dest,'vanilla_stdio_bridge.lua');
}
