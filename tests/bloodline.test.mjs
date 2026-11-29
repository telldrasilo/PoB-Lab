import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptOps} from '../src/adapter.mjs';
test('secondary ascendancy metadata patch is exact and fail-closed',()=>{
 const source='    secondaryAscendClassId = tonumber(spec.curSecondaryAscendClassId or 0) or 0,\n  local classId = params.classId or current.classId or 0\n    calcsSkillNumber = build.calcsTab.input and build.calcsTab.input.skill_number or nil,\n    res, err = M.add_item_text({ text = change.item_text, slotName = change.slot })\n  build.itemsTab:AddItem(item, params.noAutoEquip == true)\n        entry.raw = it.raw\n    requirements = { level = req.level, str = req.str, dex = req.dex, int = req.int },\n  cfg.enemyLevel = build.configTab.enemyLevel\n  return { masteries = result }\nfunction M.set_tree(params)\nfunction M.search_nodes(params)\nfunction M.set_gem_level(params)';
 const base='  build.itemsTab.activeItemSet[slotName].active = active\n    if set and set[slotName] and set[slotName].active ~= nil then\n      entry.active = set[slotName].active and true or false\n    end\n';
 const s=adaptOps(base+source);
 assert.match(s,/secondaryAscendClassName = tostring\(spec.curSecondaryAscendClassName/);
 assert.match(s,/primaryAscendClassName = tostring\(spec.curAscendClassName/);
 assert.match(s,/availableSecondaryAscendancies =/);
 assert.match(s,/previous\.startNodeId/);
 assert.match(s,/table\.remove\(nodes, i\)/);
 assert.throws(()=>adaptOps(base+source.replace('  local classId = params.classId or current.classId or 0','')),/UPSTREAM_ADAPTER_PATCH_MISMATCH/);
 assert.throws(()=>adaptOps(base),/UPSTREAM_ADAPTER_PATCH_MISMATCH/);
});
