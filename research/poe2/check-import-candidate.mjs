// SPDX-License-Identifier: GPL-3.0-only
// Test-only helper: verify the new adapter against the same actual native result,
// while retaining the entire original receipt and baseline verification.
import {createPoe2ImportAdapter} from './import-adapter.mjs';
import {isDeepStrictEqual as same} from 'node:util';
export async function verifyCandidateProjection(input,inspect){
 let native,error;
 const adapter=createPoe2ImportAdapter({inspect:async(code,format)=>{
  try{return native=await inspect(code,format);}
  catch(e){error=e;throw e;}
 }});
 let projected;
 try{projected=await adapter(input,'code');}catch(e){throw error??e;}
 if(projected.sourceSha256!==native.sourceSha256||!same(projected.observation,native.observation)||
    !same(projected.structure,native.structure))throw Error('POB2_IMPORT_FAILED');
 return native;
}
