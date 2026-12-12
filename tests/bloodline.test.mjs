import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptOps} from '../src/adapter.mjs';
import {adapterFixture} from './adapter-fixture.mjs';
test('secondary ascendancy metadata patch is exact and fail-closed',()=>{
 const base='  build.itemsTab.activeItemSet[slotName].active = active\n    if set and set[slotName] and set[slotName].active ~= nil then\n      entry.active = set[slotName].active and true or false\n    end\n';
 const s=adaptOps(adapterFixture);
 assert.match(s,/secondaryAscendClassName = tostring\(spec.curSecondaryAscendClassName/);
 assert.match(s,/primaryAscendClassName = tostring\(spec.curAscendClassName/);
 assert.match(s,/availableSecondaryAscendancies =/);
 assert.match(s,/previous\.startNodeId/);
 assert.match(s,/table\.remove\(nodes, i\)/);
 assert.throws(()=>adaptOps(adapterFixture.replace('  local classId = params.classId or current.classId or 0','')),/UPSTREAM_ADAPTER_PATCH_MISMATCH/);
 assert.throws(()=>adaptOps(base),/UPSTREAM_ADAPTER_PATCH_MISMATCH/);
});
