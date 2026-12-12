// SPDX-License-Identifier: GPL-3.0-only
// One ordinary global passive only. Existing native legality checks decide
// connectivity, level-earned budget and refund dependencies. No compound path.
import {isDeepStrictEqual} from 'node:util';
import {finishExperiment} from './experiment-result.mjs';
const invalid=()=>{throw Error('POB2_EXPERIMENT_INVALID');};
const mismatch=()=>{throw Error('POB2_EXPERIMENT_MISMATCH');};
export function preparePassiveExperiment(declarations,operation){
 const keys=['type','nodeId'];
 if(!operation||typeof operation!=='object'||Array.isArray(operation)||
  Object.keys(operation).length!==keys.length||keys.some(k=>!Object.hasOwn(operation,k))||
  !['allocate_passive','refund_passive'].includes(operation.type)||
  !Number.isInteger(operation.nodeId)||operation.nodeId<1||operation.nodeId>65535||
  declarations.masteries.length!==0||declarations.nodes.some(([,mode])=>mode!==0))invalid();
 const {type,nodeId}=operation;
 const exists=declarations.nodes.some(([id])=>id===nodeId);
 if(exists!==(type==='refund_passive'))invalid();
 const expected=structuredClone(declarations);
 if(type==='allocate_passive'){
  expected.nodes.push([nodeId,0]);
  expected.nodes.sort((a,b)=>a[0]-b[0]);
 }else expected.nodes=expected.nodes.filter(([id])=>id!==nodeId);
 return {operation:{type,nodeId},wire:[type,nodeId],expected};
}
export function verifyPassiveExperiment(plan,before,after,outcome){
 const {type,nodeId}=plan.operation;
 const tree=before.structure.tree;
 const node=tree.allocatedNodes.find(n=>n.nodeId===nodeId);
 if(Boolean(node)!==(type==='refund_passive'))mismatch();
 return finishExperiment(plan,before,after,outcome,()=>{
  const expected=structuredClone(before.structure),t=expected.tree;
  const ordinary={nodeId,mode:0,type:'Normal',free:false,granted:false};
  if(type==='allocate_passive'){
   t.allocatedNodes.push(ordinary);
   t.allocatedNodes.sort((a,b)=>a.nodeId-b.nodeId);
   t.counts.ordinary++;
  }else{
   if(!isDeepStrictEqual(node,ordinary))mismatch();
   t.allocatedNodes=t.allocatedNodes.filter(n=>n.nodeId!==nodeId);
   t.counts.ordinary--;
  }
  if(t.counts.ordinary<0||!isDeepStrictEqual(expected,after.structure))mismatch();
 });
}
