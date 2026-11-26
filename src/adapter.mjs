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
const treeExtra=treeMarker+'\n    secondaryAscendClassName = tostring(spec.curSecondaryAscendClassName or "None"),\n    primaryAscendClassName = tostring(spec.curAscendClassName or "None"),\n    availableSecondaryAscendancies = (function() local choices = {} for id, asc in pairs((spec.tree and spec.tree.alternate_ascendancies) or {}) do if type(id) == "number" and type(asc) == "table" and type(asc.name) == "string" then table.insert(choices, { id = id, name = asc.name, startNodeId = asc.startNodeId }) end end table.sort(choices, function(a,b) return a.id < b.id end) return choices end)(),';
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
export function adaptOps(source){
  return exactOnce(exactOnce(exactOnce(exactOnce(exactOnce(source.replace(/\r\n/g,'\n'),old,replacement),oldRead,newRead),treeMarker,treeExtra),deltaMarker,deltaReplacement),skillMarker,skillExtra);
}
export async function prepareAdapter(upstreamRoot,scratchDir){
  const source=join(upstreamRoot,'lua'),dest=join(scratchDir,'pob-lab-adapter');
  await mkdir(dest,{recursive:true});
  for(const name of ['pob_compat.lua','vanilla_stdio_bridge.lua'])await copyFile(join(source,name),join(dest,name));
  const ops=await readFile(join(source,'pob_ops.lua'),'utf8');
  await writeFile(join(dest,'pob_ops.lua'),adaptOps(ops),'utf8');
  return join(dest,'vanilla_stdio_bridge.lua');
}
