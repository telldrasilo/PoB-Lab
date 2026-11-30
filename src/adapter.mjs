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
const clusterGraphExtra="\n    clusterGraphs = (function()\n      local graphs = {}\n      for _, g in pairs(spec.subGraphs or {}) do\n        local parent = g.parentSocket\n        local jewel = parent and spec:GetSocketedJewel(parent.id)\n        if jewel and jewel.clusterJewel and jewel.jewelData.clusterJewelValid then\n          local nodes = {}\n          for _, n in ipairs(g.nodes or {}) do\n            local links = {}\n            for _, link in ipairs(n.linked or {}) do table.insert(links, link.id) end\n            table.sort(links)\n            table.insert(nodes, { id = n.id, name = n.name or \"\", type = n.type or \"\", allocated = spec.allocNodes[n.id] ~= nil, stats = n.sd or {}, links = links })\n          end\n          table.sort(nodes, function(a,b) return a.id < b.id end)\n          table.insert(graphs, { socketNodeId = parent.id, baseName = jewel.baseName, size = jewel.clusterJewel.size, nodes = nodes })\n        end\n      end\n      table.sort(graphs, function(a,b) return a.socketNodeId < b.socketNodeId end)\n      return graphs\n    end)(),";
const treeExtra=treeMarker+clusterGraphExtra+'\n    pointUsage = (function() local normal, ascendancy, secondary, sockets = spec:CountAllocNodes() local output = build.calcsTab and build.calcsTab.mainOutput return { normal = normal, ascendancy = ascendancy, secondary = secondary, sockets = sockets, extra = output and (output.ExtraPoints or 0) or nil } end)(),\n    secondaryAscendClassName = tostring(spec.curSecondaryAscendClassName or "None"),\n    primaryAscendClassName = tostring(spec.curAscendClassName or "None"),\n    availableSecondaryAscendancies = (function() local choices = {} for id, asc in pairs((spec.tree and spec.tree.alternate_ascendancies) or {}) do if type(id) == "number" and type(asc) == "table" and type(asc.name) == "string" then table.insert(choices, { id = id, name = asc.name, startNodeId = asc.startNodeId }) end end table.sort(choices, function(a,b) return a.id < b.id end) return choices end)(),';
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
    end)(),
    selectionOptions = (function()
      local result = {}
      for gi,g in ipairs(build.skillsTab.socketGroupList or {}) do
        if gi>32 then break end
        for si,a in ipairs(g.displaySkillList or {}) do
          if si>12 then break end
          local e=a.activeEffect
          local d=e and e.grantedEffect
          if d and type(d.name)=="string" then
            local parts={}
            if d.parts and #d.parts>1 then
              for pi,part in ipairs(d.parts) do
                if pi>32 then break end
                parts[pi]={index=pi,name=part.name}
              end
            end
            local src=e.srcInstance
            table.insert(result,{groupIndex=gi,skillIndex=si,name=d.name,parts=parts,selectable=g.enabled==true and not (g.source or g.sourceItem or g.sourceNode) and src~=nil and src.gemData~=nil and not src.triggered and not (a.skillFlags and a.skillFlags.disable)})
          end
        end
      end
      return result
    end)(),
    effectiveCalcsSkill = (function()
      local env=build.calcsTab.calcsEnv
      local s=env and env.player and env.player.mainSkill
      local g=build.skillsTab.socketGroupList[build.calcsTab.input.skill_number or 1]
      if not s or not s.activeEffect or not g then return nil end
      return {name=s.activeEffect.grantedEffect.name,part=s.skillPart,skillIndex=g.mainActiveSkillCalcs or 1}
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
const replaceTreeMarker='function M.set_tree(params)';
const replaceTreeExtra="function M.set_tree(params)\n  if type(params) == \"table\" and params.pobLabUnequipItem == true then\n    local allowed = {[\"Weapon 1\"]=true, [\"Weapon 2\"]=true, Helmet=true, [\"Body Armour\"]=true, Gloves=true, Boots=true, Amulet=true, [\"Ring 1\"]=true, [\"Ring 2\"]=true, Belt=true}\n    local tab = build and build.itemsTab\n    local name = params.slot\n    local slot = type(name) == \"string\" and allowed[name] and tab and tab.slots[name]\n    if not slot or not slot:IsShown() or slot.nodeId then return nil, \"LAB_UNEQUIP_SLOT_INVALID\" end\n    if not slot.selItemId or slot.selItemId <= 0 or not tab.items[slot.selItemId] then return nil, \"LAB_UNEQUIP_SLOT_EMPTY\" end\n    slot:SetSelItemId(0)\n    tab:PopulateSlots()\n    tab:AddUndoState()\n    build.buildFlag = true\n    if not M.get_main_output() then return nil, \"LAB_UNEQUIP_CALC_FAILED\" end\n    return true\n  end\n  if type(params) == \"table\" and params.pobLabRemoveCluster == true then\n    local spec = build and build.spec\n    if not spec or spec.treeVersion ~= \"3_30\" then return nil, \"LAB_CLUSTER_VERSION_UNSUPPORTED\" end\n    local id = params.socketNodeId\n    if type(id) ~= \"number\" or id < 1 or id > 131071 or id ~= math.floor(id) then return nil, \"LAB_CLUSTER_ALLOCATION_INVALID\" end\n    local graph\n    for _, g in pairs(spec.subGraphs or {}) do\n      if g.parentSocket and g.parentSocket.id == id then\n        if graph then return nil, \"LAB_CLUSTER_ALLOCATION_INVALID\" end\n        graph = g\n      end\n    end\n    local tab = build.itemsTab\n    local slot = tab and tab.sockets[id]\n    local jewel = spec:GetSocketedJewel(id)\n    if not graph or not slot or not spec.allocNodes[id] or not jewel or not jewel.clusterJewel or not jewel.jewelData.clusterJewelValid or slot.selItemId ~= spec.jewels[id] then return nil, \"LAB_CLUSTER_ALLOCATION_INVALID\" end\n    for _, n in ipairs(graph.nodes) do\n      if spec.allocNodes[n.id] or (n.type == \"Socket\" and (spec.jewels[n.id] or 0) > 0) then return nil, \"LAB_CLUSTER_REMOVE_REQUIRES_EMPTY_GRAPH\" end\n    end\n    -- Clear only the socket; keep the jewel in the item's inventory.\n    slot:SetSelItemId(0)\n    tab:PopulateSlots()\n    tab:AddUndoState()\n    build.buildFlag = true\n    if not M.get_main_output() then return nil, \"LAB_TREE_BUDGET_UNKNOWN\" end\n    return true\n  end\n  if type(params) == \"table\" and params.pobLabRefundCluster == true then\n    local spec = build and build.spec\n    if not spec or spec.treeVersion ~= \"3_30\" then return nil, \"LAB_CLUSTER_VERSION_UNSUPPORTED\" end\n    local socketId, ids = params.socketNodeId, params.nodeIds\n    if type(socketId) ~= \"number\" or socketId < 1 or socketId > 131071 or socketId ~= math.floor(socketId) or type(ids) ~= \"table\" or #ids < 1 or #ids > 12 then return nil, \"LAB_CLUSTER_ALLOCATION_INVALID\" end\n    local graph\n    for _, g in pairs(spec.subGraphs or {}) do\n      if g.parentSocket and g.parentSocket.id == socketId then\n        if graph then return nil, \"LAB_CLUSTER_ALLOCATION_INVALID\" end\n        graph = g\n      end\n    end\n    if not graph or not spec.allocNodes[socketId] then return nil, \"LAB_CLUSTER_ALLOCATION_INVALID\" end\n    local members, wanted, previous = {}, {}, {}\n    for _, n in ipairs(graph.nodes) do members[n.id] = n end\n    for id in pairs(spec.allocNodes) do previous[id] = true end\n    for _, id in ipairs(ids) do\n      local n = type(id) == \"number\" and members[id]\n      if not n or id < 1 or id > 131071 or id ~= math.floor(id) or wanted[id] or not previous[id] or (n.type ~= \"Normal\" and n.type ~= \"Notable\" and n.type ~= \"Socket\") or (n.type == \"Socket\" and (spec.jewels[id] or 0) > 0) then return nil, \"LAB_CLUSTER_ALLOCATION_INVALID\" end\n      wanted[id] = true\n    end\n    -- DeallocNode uses the pinned engine dependency list. Only permit an\n    -- operation if every allocated dependent is explicitly requested.\n    for _, id in ipairs(ids) do\n      local n = spec.allocNodes[id]\n      if n then\n        local containsSelf = false\n        for _, d in ipairs(n.depends or {}) do\n          if d.id == id then containsSelf = true end\n          if spec.allocNodes[d.id] and not wanted[d.id] then return nil, \"LAB_CLUSTER_REFUND_DEPENDENCY\" end\n        end\n        if not containsSelf then return nil, \"LAB_CLUSTER_ALLOCATION_READBACK\" end\n        spec:DeallocNode(n)\n      end\n    end\n    for id in pairs(spec.allocNodes) do\n      if not previous[id] or wanted[id] then return nil, \"LAB_CLUSTER_ALLOCATION_READBACK\" end\n    end\n    for id in pairs(previous) do\n      if not wanted[id] and not spec.allocNodes[id] then return nil, \"LAB_CLUSTER_REFUND_DEPENDENCY\" end\n    end\n    build.buildFlag = true\n    if not M.get_main_output() then return nil, \"LAB_TREE_BUDGET_UNKNOWN\" end\n    return true\n  end\n  if type(params) == \"table\" and params.pobLabAllocateCluster == true then\n    local spec = build and build.spec\n    if not spec or spec.treeVersion ~= \"3_30\" then return nil, \"LAB_CLUSTER_VERSION_UNSUPPORTED\" end\n    local socketId, ids = params.socketNodeId, params.nodeIds\n    if type(socketId) ~= \"number\" or socketId < 1 or socketId > 131071 or socketId ~= math.floor(socketId) or type(ids) ~= \"table\" or #ids < 1 or #ids > 12 then return nil, \"LAB_CLUSTER_ALLOCATION_INVALID\" end\n    local function getGraph()\n      local found\n      for _, g in pairs(spec.subGraphs or {}) do\n        if g.parentSocket and g.parentSocket.id == socketId then\n          if found then return nil end\n          found = g\n        end\n      end\n      return found\n    end\n    local graph = getGraph()\n    local jewel = spec:GetSocketedJewel(socketId)\n    if not graph or not spec.allocNodes[socketId] or not jewel or not jewel.clusterJewel or not jewel.jewelData.clusterJewelValid then return nil, \"LAB_CLUSTER_ALLOCATION_INVALID\" end\n    local members, wanted, previous = {}, {}, {}\n    for _, n in ipairs(graph.nodes) do members[n.id] = n end\n    for id in pairs(spec.allocNodes) do previous[id] = true end\n    for _, id in ipairs(ids) do\n      local n = type(id) == \"number\" and members[id]\n      if not n or id < 1 or id > 131071 or id ~= math.floor(id) or wanted[id] or previous[id] or (n.type ~= \"Normal\" and n.type ~= \"Notable\" and n.type ~= \"Socket\") or (n.type == \"Socket\" and (spec.jewels[id] or 0) > 0) then return nil, \"LAB_CLUSTER_ALLOCATION_INVALID\" end\n      wanted[id] = true\n    end\n    -- Allocate only a requested node adjacent to the current connected\n    -- allocation. Never let the engine implicitly buy an unrequested path.\n    local remaining = #ids\n    while remaining > 0 do\n      local progress = false\n      graph = getGraph()\n      if not graph then return nil, \"LAB_CLUSTER_ALLOCATION_INVALID\" end\n      for _, n in ipairs(graph.nodes) do\n        if wanted[n.id] and not spec.allocNodes[n.id] and n.path then\n          for _, link in ipairs(n.linked or {}) do\n            if spec.allocNodes[link.id] and link.connectedToStart then\n              spec:AllocNode(n, {n})\n              if not spec.allocNodes[n.id] then return nil, \"LAB_CLUSTER_ALLOCATION_INVALID\" end\n              remaining, progress = remaining - 1, true\n              break\n            end\n          end\n        end\n        if progress then break end\n      end\n      if not progress then return nil, \"LAB_CLUSTER_DISCONNECTED\" end\n    end\n    for id, n in pairs(spec.allocNodes) do\n      if not previous[id] and not wanted[id] then return nil, \"LAB_CLUSTER_ALLOCATION_READBACK\" end\n      if wanted[id] and not n.connectedToStart then return nil, \"LAB_CLUSTER_DISCONNECTED\" end\n    end\n    for id in pairs(previous) do if not spec.allocNodes[id] then return nil, \"LAB_CLUSTER_ALLOCATION_READBACK\" end end\n    for id in pairs(wanted) do if not spec.allocNodes[id] then return nil, \"LAB_CLUSTER_ALLOCATION_READBACK\" end end\n    build.buildFlag = true\n    if not M.get_main_output() then return nil, \"LAB_TREE_BUDGET_UNKNOWN\" end\n    return true\n  end\n  -- PoB-Lab's intentionally narrow complete base-tree replacement. The\n  -- ordinary upstream set_tree behavior remains unchanged for test clients.\n  if type(params) == \"table\" and params.pobLabReplace == true then\n    local spec = build and build.spec\n    if not spec or spec.treeVersion ~= \"3_30\" or params.treeVersion ~= spec.treeVersion then return nil, \"LAB_TREE_VERSION_MISMATCH\" end\n    if next(spec.hashOverrides or {}) or next(spec.allocExtendedNodes or {}) then return nil, \"LAB_TREE_SPECIAL_UNSUPPORTED\" end\n    for _, itemId in pairs(spec.jewels or {}) do\n      if itemId ~= 0 then return nil, \"LAB_TREE_SPECIAL_UNSUPPORTED\" end\n    end\n    if type(params.nodes) ~= \"table\" or #params.nodes < 1 or #params.nodes > 160 or type(params.masteryEffects) ~= \"table\" then return nil, \"LAB_TREE_INVALID_REQUEST\" end\n    local wanted, selections, effects, nodes = {}, {}, {}, {}\n    for _, id in ipairs(params.nodes) do\n      local n = type(id) == \"number\" and spec.tree.nodes[id]\n      if not n or id < 1 or id > 65535 or id ~= math.floor(id) or n.isProxy or wanted[id] then return nil, \"LAB_TREE_NODE_INVALID\" end\n      wanted[id] = true\n      table.insert(nodes, id)\n      if (n.type == \"ClassStart\" or n.type == \"AscendClassStart\" or n.ascendancyName) and not spec.allocNodes[id] then return nil, \"LAB_TREE_ASCENDANCY_CHANGE\" end\n    end\n    for id, n in pairs(spec.allocNodes) do\n      if (n.type == \"ClassStart\" or n.type == \"AscendClassStart\" or n.ascendancyName) and not wanted[id] then return nil, \"LAB_TREE_ASCENDANCY_CHANGE\" end\n    end\n    local count = 0\n    for key, effect in pairs(params.masteryEffects) do\n      local id = tonumber(key)\n      local n = id and wanted[id] and spec.tree.nodes[id]\n      if not n or n.type ~= \"Mastery\" or type(effect) ~= \"number\" or effect < 1 or effect >= 65536 or effect ~= math.floor(effect) or selections[id] or effects[effect] then return nil, \"LAB_TREE_MASTERY_INVALID\" end\n      local found = false\n      for _, e in ipairs(n.masteryEffects or {}) do if e.effect == effect then found = true; break end end\n      if not found then return nil, \"LAB_TREE_MASTERY_INVALID\" end\n      selections[id], effects[effect] = effect, true\n      count = count + 1\n      if count > 30 then return nil, \"LAB_TREE_MASTERY_INVALID\" end\n    end\n    for _, id in ipairs(nodes) do\n      if spec.tree.nodes[id].type == \"Mastery\" and not selections[id] then return nil, \"LAB_TREE_MASTERY_INVALID\" end\n    end\n    -- Exact pinned 3.30 signature; do not merge stale mastery selections.\n    spec:ImportFromNodeList(nil, spec.curClassId, spec.curAscendClassId, spec.curSecondaryAscendClassId, nodes, {}, selections, spec.treeVersion)\n    for id, n in pairs(spec.allocNodes) do\n      if not wanted[id] then return nil, \"LAB_TREE_NODE_READBACK\" end\n      if n.type ~= \"ClassStart\" and n.type ~= \"AscendClassStart\" and not n.ascendancyName and not n.connectedToStart then return nil, \"LAB_TREE_DISCONNECTED\" end\n    end\n    for _, id in ipairs(nodes) do if not spec.allocNodes[id] then return nil, \"LAB_TREE_DISCONNECTED\" end end\n    for id, effect in pairs(selections) do if spec.masterySelections[id] ~= effect then return nil, \"LAB_TREE_MASTERY_INVALID\" end end\n    for id, effect in pairs(spec.masterySelections) do if selections[id] ~= effect then return nil, \"LAB_TREE_MASTERY_INVALID\" end end\n    local output = M.get_main_output()\n    if not output then return nil, \"LAB_TREE_BUDGET_UNKNOWN\" end\n    local normal, asc, secondary = spec:CountAllocNodes()\n    local level, extra = build.characterLevel, output.ExtraPoints or 0\n    if type(level) ~= \"number\" or level < 1 or level > 100 or type(extra) ~= \"number\" or extra < 0 or extra ~= math.floor(extra) then return nil, \"LAB_TREE_BUDGET_UNKNOWN\" end\n    if normal > level - 1 + 23 + extra or asc > 8 or secondary > 8 then return nil, \"LAB_TREE_OVER_BUDGET\" end\n    return true\n  end";
const treePathMarker='function M.search_nodes(params)';
const treePathExtra="function M.search_nodes(params)\n  if type(params) == \"table\" and params.pobLabClusterGraphs == true then\n    if not build or not build.spec then return nil, \"LAB_CLUSTER_GRAPH_UNAVAILABLE\" end\n    local spec, sockets = build.spec, {}\n    for id in pairs(spec.tree.sockets) do\n      local n = spec.tree.nodes[id]\n      if n and n.expansionJewel and n.expansionJewel.size == 2 then\n        table.insert(sockets, { nodeId = id, allocated = spec.allocNodes[id] ~= nil, occupied = (spec.jewels[id] or 0) > 0 })\n      end\n    end\n    table.sort(sockets, function(a,b) return a.nodeId < b.nodeId end)\n    return { outerSockets = sockets, graphs = M.get_tree().clusterGraphs }\n  end\n  if type(params) == \"table\" and params.pobLabPathIds ~= nil then\n    if not build or not build.spec then return nil, \"LAB_TREE_PATH_UNAVAILABLE\" end\n    local spec, ids = build.spec, params.pobLabPathIds\n    if type(ids) ~= \"table\" or #ids < 1 or #ids > 12 then return nil, \"LAB_TREE_PATH_INVALID\" end\n    local results, seen = {}, {}\n    for _, id in ipairs(ids) do\n      if type(id) ~= \"number\" or id < 1 or id > 65535 or id ~= math.floor(id) or seen[id] then return nil, \"LAB_TREE_PATH_INVALID\" end\n      seen[id] = true\n      local n = spec.nodes[id]\n      local row = { nodeId = id, status = \"UNKNOWN_NODE\" }\n      if n then\n        row.status = \"UNSUPPORTED_NODE\"\n        if spec.tree.nodes[id] and not n.isProxy and n.type ~= \"ClassStart\" and n.type ~= \"AscendClassStart\" and not n.ascendancyName and not n.isBlighted then\n          row.requiresMasterySelection = n.type == \"Mastery\"\n          if spec.allocNodes[id] then\n            row.status = \"ALREADY_ALLOCATED\"\n            row.pathIds, row.requiredIds, row.cost = {}, {}, 0\n          elseif type(n.path) ~= \"table\" or #n.path == 0 then\n            row.status = \"NO_ENGINE_PATH\"\n          else\n            row.status = \"UNSUPPORTED_PATH\"\n            if #n.path <= 160 then\n              local path, required, visited, valid = {}, {}, {}, true\n              for _, p in ipairs(n.path) do\n                local pid = p.id\n                if type(pid) ~= \"number\" or pid < 1 or pid > 65535 or not spec.tree.nodes[pid] or visited[pid] or p.isProxy or p.ascendancyName or p.type == \"ClassStart\" or p.type == \"AscendClassStart\" or p.isBlighted then valid = false; break end\n                visited[pid] = true\n                table.insert(path, pid)\n                if not spec.allocNodes[pid] then table.insert(required, pid) end\n              end\n              if valid and path[1] == id and n.pathDist == #required and #required > 0 then\n                row.status = \"ENGINE_PATH_OBSERVED\"\n                row.pathIds, row.requiredIds, row.cost = path, required, #required\n              end\n            end\n          end\n        end\n      end\n      table.insert(results, row)\n    end\n    return results\n  end";
const gemGroupMarker='function M.set_gem_level(params)';
const gemGroupExtra="function M.set_gem_level(params)\n  if type(params) == \"table\" and params.pobLabSelectMainSkill == true then\n    if not build or not build.skillsTab or not build.calcsTab then return nil, \"LAB_SKILL_SELECTION_INVALID\" end\n    local idx, si, part = params.groupIndex, params.skillIndex, params.skillPart\n    local function int(v,a,b) return type(v)==\"number\" and v==math.floor(v) and v>=a and v<=b end\n    if not int(idx,1,32) or not int(si,1,12) or not int(part,0,32) or type(params.expectedName)~=\"string\" or #params.expectedName>100 then return nil,\"LAB_SKILL_SELECTION_INVALID\" end\n    if not M.get_main_output() then return nil,\"LAB_SKILL_SELECTION_INVALID\" end\n    local g=build.skillsTab.socketGroupList[idx]\n    local a=g and g.displaySkillList and g.displaySkillList[si]\n    local e=a and a.activeEffect\n    local d=e and e.grantedEffect\n    local src=e and e.srcInstance\n    if not g or g.enabled~=true or g.source or g.sourceItem or g.sourceNode or not d or not src or not src.gemData or src.triggered or (a.skillFlags and a.skillFlags.disable) or d.name~=params.expectedName then return nil,\"LAB_SKILL_SELECTION_INVALID\" end\n    if d.parts and #d.parts>1 then\n      if part<1 or not d.parts[part] then return nil,\"LAB_SKILL_PART_INVALID\" end\n      src.skillPart,src.skillPartCalcs=part,part\n    elseif part~=0 then return nil,\"LAB_SKILL_PART_INVALID\" end\n    build.mainSocketGroup,build.calcsTab.input.skill_number=idx,idx\n    g.mainActiveSkill,g.mainActiveSkillCalcs=si,si\n    build.skillsTab:AddUndoState()\n    build.buildFlag=true\n    if not M.get_main_output() then return nil,\"LAB_SKILL_SELECTION_READBACK\" end\n    local main=build.calcsTab.mainEnv and build.calcsTab.mainEnv.player.mainSkill\n    local calcs=build.calcsTab.calcsEnv and build.calcsTab.calcsEnv.player.mainSkill\n    local function matches(s) return s and s.activeEffect and s.activeEffect.grantedEffect.name==params.expectedName and not (s.skillFlags and s.skillFlags.disable) and (s.skillPart or 0)==part end\n    if build.mainSocketGroup~=idx or build.calcsTab.input.skill_number~=idx or g.mainActiveSkill~=si or g.mainActiveSkillCalcs~=si or not matches(main) or not matches(calcs) then return nil,\"LAB_SKILL_SELECTION_READBACK\" end\n    return true\n  end\n  if type(params) == \"table\" and (params.pobLabReplaceGroup == true or params.pobLabAuxGroup == true) then\n    if not build or not build.skillsTab or not build.calcsTab then return nil, \"LAB_GEM_GROUP_INVALID\" end\n    local tab, idx = build.skillsTab, params.groupIndex\n    local auxiliary = params.pobLabAuxGroup == true\n    local mode = auxiliary and params.mode or \"replace\"\n    local list = tab.socketGroupList\n    if type(idx) ~= \"number\" or idx < 1 or idx > 32 or idx ~= math.floor(idx) or not list then return nil, \"LAB_GEM_GROUP_INVALID\" end\n    if auxiliary and (idx == build.mainSocketGroup or idx == build.calcsTab.input.skill_number) then return nil, \"LAB_GEM_AUX_SELECTED\" end\n    local group = list[idx]\n    if mode == \"create\" then\n      local allowed = {[\"Weapon 1\"]=true, [\"Weapon 2\"]=true, Helmet=true, [\"Body Armour\"]=true, Gloves=true, Boots=true}\n      local slot = type(params.slot) == \"string\" and allowed[params.slot] and build.itemsTab.slots[params.slot]\n      if idx ~= #list+1 or group or not slot or not slot:IsShown() then return nil, \"LAB_GEM_GROUP_INVALID\" end\n      group = {label=\"\", slot=params.slot, enabled=true, includeInFullDPS=false, gemList={}, mainActiveSkill=1, mainActiveSkillCalcs=1}\n    elseif mode == \"replace\" or mode == \"remove\" then\n      if not group or group.enabled == false or group.source or group.sourceItem or group.sourceNode or group.imbuedSupport then return nil, \"LAB_GEM_GROUP_INVALID\" end\n    else return nil, \"LAB_GEM_GROUP_INVALID\" end\n    for _, old in ipairs(group.gemList or {}) do\n      if not old.gemData or not old.gemId or old.triggered then return nil, \"LAB_GEM_GROUP_INVALID\" end\n    end\n    if mode == \"remove\" then\n      if not auxiliary or idx ~= #list then return nil, \"LAB_GEM_GROUP_INVALID\" end\n      table.remove(list, idx)\n      if tab.displayGroup == group then tab:SetDisplayGroup(nil) end\n      tab:AddUndoState()\n      build.buildFlag = true\n      if not M.get_main_output() then return nil, \"LAB_GEM_READBACK_MISMATCH\" end\n      return true\n    end\n    if type(params.gems) ~= \"table\" or #params.gems < 1 or #params.gems > 6 then return nil, \"LAB_GEM_GROUP_INVALID\" end\n    local gems, seen = {}, {}\n    for i, request in ipairs(params.gems) do\n      if type(request) ~= \"table\" or type(request.name) ~= \"string\" or #request.name > 100 or type(request.level) ~= \"number\" or request.level < 1 or request.level > 40 or request.level ~= math.floor(request.level) or type(request.quality) ~= \"number\" or request.quality < 0 or request.quality > 23 or request.quality ~= math.floor(request.quality) or type(request.enabled) ~= \"boolean\" or seen[request.name] then return nil, \"LAB_GEM_GROUP_INVALID\" end\n      local gemId, gemData\n      for id, d in pairs(build.data.gems) do\n        if d.name == request.name then\n          if gemId then return nil, \"LAB_GEM_NAME_AMBIGUOUS\" end\n          gemId, gemData = id, d\n        end\n      end\n      local effect = gemData and gemData.grantedEffect\n      if not effect or effect.unsupported or not effect.levels or not effect.levels[request.level] then return nil, \"LAB_GEM_NOT_AVAILABLE\" end\n      if (i == 1 and (effect.support or not request.enabled)) or (i > 1 and not effect.support) then return nil, \"LAB_GEM_GROUP_INVALID\" end\n      seen[request.name] = true\n      gems[i] = {gemId=gemId, nameSpec=gemData.name, level=request.level, quality=request.quality, qualityId=\"Default\", enabled=request.enabled, enableGlobal1=true, enableGlobal2=false, count=1}\n    end\n    group.gemList = gems\n    group.mainActiveSkill, group.mainActiveSkillCalcs = 1, 1\n    if mode == \"create\" then table.insert(list, group) end\n    tab:ProcessSocketGroup(group)\n    for i, gem in ipairs(group.gemList) do\n      local req = params.gems[i]\n      if not gem.gemData or gem.errMsg or gem.nameSpec ~= req.name or gem.level ~= req.level or gem.quality ~= req.quality or gem.enabled ~= req.enabled then return nil, \"LAB_GEM_READBACK_MISMATCH\" end\n    end\n    if not auxiliary then\n      build.mainSocketGroup = idx\n      build.calcsTab.input.skill_number = idx\n    end\n    tab:AddUndoState()\n    build.buildFlag = true\n    local output = M.get_main_output()\n    local skills = M.get_skills()\n    local observed = skills and skills.effectiveMainSkill\n    local actualGroup = skills and skills.groups[idx]\n    local firstEffect = group.gemList[1].gemData.grantedEffect\n    if not output or not observed or not actualGroup or #actualGroup.skills ~= 1 or actualGroup.skills[1] ~= firstEffect.name then return nil, \"LAB_GEM_READBACK_MISMATCH\" end\n    if not auxiliary and observed.name ~= firstEffect.name then return nil, \"LAB_GEM_MAIN_SKILL_MISMATCH\" end\n    return true\n  end";
const enemyAilmentMarker='  return { ailments = result }';
const enemyAilmentExtra=`  -- Query the same MAIN enemy DB used for actual combat conditions.
  local mainEnv = build.calcsTab and build.calcsTab.mainEnv
  local enemyDB = mainEnv and mainEnv.enemyDB
  local rows = {}
  local definitions = {
    {"Ignite","Ignited","conditionEnemyIgnited"},
    {"Chill","Chilled","conditionEnemyChilled","conditionEnemyChilledEffect"},
    {"Freeze","Frozen","conditionEnemyFrozen"},
    {"Shock","Shocked","conditionEnemyShocked","conditionShockEffect"},
    {"Scorch","Scorched","conditionEnemyScorched","conditionScorchedEffect"},
    {"Brittle","Brittle","conditionEnemyBrittle","conditionBrittleEffect"},
    {"Sap","Sapped","conditionEnemySapped","conditionSapEffect"}
  }
  for _, d in ipairs(definitions) do
    local row = {name=d[1]}
    local configured = configInput[d[3]]
    if type(configured)=="boolean" then row.configured=configured end
    if d[4] and type(configInput[d[4]])=="number" then row.configuredMagnitude=configInput[d[4]] end
    if enemyDB and enemyDB.Flag then
      local ok, value = pcall(function() return enemyDB:Flag(nil, "Condition:"..d[2]) end)
      -- Pinned FlagInternal returns true or nil (no matching flag).
      if ok and (value==true or value==false or value==nil) then row.effective=value==true end
    end
    if d[4] and type(output["Current"..d[1]])=="number" then row.appliedMagnitude=output["Current"..d[1]] end
    table.insert(rows,row)
  end
  -- CalcOffence writes attack chances into the active hand output tables.
  -- Do not convert absence to zero or collapse the two hands into a guess.
  local application
  local mainSkill = mainEnv and mainEnv.player and mainEnv.player.mainSkill
  local flags = mainSkill and mainSkill.skillFlags
  if type(flags) == "table" then
    local function chancePass(pass)
      local function chance(n)
        if type(n) == "number" and n == n and n >= 0 and n <= 100 then return n end
      end
      local present=type(pass)=="table"
      return {outputPresent=present,chanceOnHit=chance(present and pass.IgniteChanceOnHit),chanceOnCrit=chance(present and pass.IgniteChanceOnCrit)}
    end
    if flags.attack then
      application={scope="attack",mainHandActive=not not flags.weapon1Attack,offHandActive=not not flags.weapon2Attack}
      if application.mainHandActive then application.mainHand=chancePass(output.MainHand) end
      if application.offHandActive then application.offHand=chancePass(output.OffHand) end
    else
      application={scope="skill",skill=chancePass(output)}
    end
  end
  return { ailments = result, enemyAilmentState = rows, igniteApplication = application }`;
const igniteExportMarker="  local xml = build:SaveDB('api-export')\n  if not xml then return nil, 'failed to compose xml' end\n  return xml\nend";
const igniteExportExtra=`  local xml = build:SaveDB('api-export')
  if not xml then return nil, 'failed to compose xml' end
  -- ConfigTab:Save omits inputs equal to their default (false for this
  -- checkbox). Preserve the single explicit Ignite-off input in the exported
  -- disposable XML, not in the original build or the pinned engine source.
  local tab = build.configTab
  if tab and tab.input and tab.input.conditionEnemyIgnited == false then
    local function invalid() return nil, 'LAB_IGNITE_EXPORT_STRUCTURE' end
    local set = tab.configSets and tab.configSets[tab.activeConfigSetId]
    if not set or set.input ~= tab.input then return invalid() end
    local doc, err = common.xml.ParseXML(xml)
    local root = type(doc) == "table" and doc[1]
    if err or type(root) ~= "table" or root.elem ~= "PathOfBuilding" or #doc ~= 1 then return invalid() end
    local config, target
    for _, node in ipairs(root) do
      if type(node) == "table" and node.elem == "Config" then
        if config then return invalid() end
        config = node
      end
    end
    local active = tostring(tab.activeConfigSetId)
    if not config or not config.attrib or config.attrib.activeConfigSet ~= active then return invalid() end
    for _, node in ipairs(config) do
      if type(node) == "table" and node.elem == "ConfigSet" and node.attrib and node.attrib.id == active then
        if target then return invalid() end
        target = node
      end
    end
    if not target then return invalid() end
    local found = false
    for _, node in ipairs(target) do
      if type(node) == "table" and node.elem == "Input" and node.attrib and node.attrib.name == "conditionEnemyIgnited" then
        if found or node.attrib.boolean ~= "false" or node.attrib.string ~= nil or node.attrib.number ~= nil then return invalid() end
        found = true
      end
    end
    if not found then
      table.insert(target, { elem = "Input", attrib = { name = "conditionEnemyIgnited", boolean = "false" } })
      local composed, composeError = common.xml.ComposeXML(root)
      if not composed or composeError then return invalid() end
      xml = composed
    end
  end
  return xml
end`;
export function adaptOps(source){
  const adapted=exactOnce(exactOnce(exactOnce(exactOnce(exactOnce(source.replace(/\r\n/g,'\n'),old,replacement),oldRead,newRead),treeMarker,treeExtra),deltaMarker,deltaReplacement),skillMarker,skillExtra);
  const checked=exactOnce(exactOnce(adapted,batchEquipMarker,batchEquipMarker.replace('slotName = change.slot','slotName = change.slot, noAutoEquip = true')),addItemMarker,checkedAddItem);
  return exactOnce(exactOnce(exactOnce(exactOnce(exactOnce(exactOnce(exactOnce(exactOnce(exactOnce(checked,rawItemMarker,rawItemMarker+'\n        entry.canonicalRaw = it:BuildRaw()'),parsedItemMarker,parsedItemMarker+'\n    canonicalRaw = item:BuildRaw(),'),configMarker,configExtra),masteryMarker,masteryExtra),replaceTreeMarker,replaceTreeExtra),treePathMarker,treePathExtra),gemGroupMarker,gemGroupExtra),enemyAilmentMarker,enemyAilmentExtra),igniteExportMarker,igniteExportExtra);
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
