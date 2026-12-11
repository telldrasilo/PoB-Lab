// SPDX-License-Identifier: GPL-3.0-only
// Test-only: exercise the actual MCP handler and native adapter without
// opening a listener inside the externally isolated qualification runtime.
// Retain the original native receipt and full baseline assertions.
import {createReadonlyWorker,createReadonlyWorkerClient} from './readonly-worker.mjs';
import {createHandler} from '../../src/server.mjs';
import {Readable} from 'node:stream';
import {isDeepStrictEqual as same} from 'node:util';
const token='synthetic-native-gateway-qualification';
export const importThroughHandler=(handler,args)=>callThroughHandler(handler,'pob_import_build',args);
export async function callThroughHandler(handler,name,args){
 const body=Buffer.from(JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',
  params:{name,arguments:args}}));
 const req=Object.assign(Readable.from([body]),{method:'POST',url:'/mcp',
  headers:{authorization:'Bearer '+token,'content-length':String(body.length)},complete:true,aborted:false});
 let status,reply;
 const res={destroyed:false,writableEnded:false,headersSent:false,
  writeHead(code){status=code;this.headersSent=true;},
  end(text){reply=JSON.parse(text);this.writableEnded=true;}};
 await handler(req,res);
 if(status!==200||reply?.id!==1||!reply.result||reply.result.isError||
    reply.result.content?.length!==1||reply.result.content[0].type!=='text')
  throw Error('POB2_IMPORT_FAILED');
 return JSON.parse(reply.result.content[0].text);
}
export async function verifyCandidateProjection(input,inspect){
 let native,error,calls=0,legacyCalls=0;
 const worker=createReadonlyWorker({inspect:async(code,format)=>{
  calls++;
  try{return native=await inspect(code,format);}
  catch(e){error=e;throw e;}
 }});
 const adapter=createReadonlyWorkerClient({exchange:worker});
 const handler=createHandler({token,importsEnabled:true,poe2Import:adapter,
  lab:{importBuild(){legacyCalls++;throw Error('WRONG_ENGINE');}}});
 let projected;
 try{projected=await importThroughHandler(handler,{game:'poe2',input,format:'code'});}
 catch(e){throw error??e;}
 if(calls!==1||legacyCalls!==0||projected.game!=='poe2'||
    projected.sourceSha256!==native.sourceSha256||!same(projected.observation,native.observation)||
    !same(projected.structure,native.structure)||!same(projected.treeJewels,native.treeJewels)||projected.structuralVerification!=='PARTIAL'||
    projected.game1_0!=='UNVERIFIED')throw Error('POB2_IMPORT_FAILED');
 return native;
}
