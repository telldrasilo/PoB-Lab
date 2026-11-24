import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptOps} from '../src/adapter.mjs';
test('secondary ascendancy metadata patch is exact and fail-closed',()=>{
 const source='    secondaryAscendClassId = tonumber(spec.curSecondaryAscendClassId or 0) or 0,';
 const base='  build.itemsTab.activeItemSet[slotName].active = active\n      entry.active = set[slotName].active and true or false\n';
 const s=adaptOps(base+source);
 assert.match(s,/secondaryAscendClassName = tostring\(spec.curSecondaryAscendClassName/);
 assert.match(s,/primaryAscendClassName = tostring\(spec.curAscendClassName/);
 assert.match(s,/availableSecondaryAscendancies =/);
 assert.throws(()=>adaptOps(base),/UPSTREAM_ADAPTER_PATCH_MISMATCH/);
});
