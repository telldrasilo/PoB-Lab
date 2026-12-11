// SPDX-License-Identifier: GPL-3.0-only
// Internal request admission accounting. Never takes commands or user paths.
export function createRequestDrain({admissionOpen=()=>true,maxActive=8}={}){
 if(typeof admissionOpen!=='function'||!Number.isSafeInteger(maxActive)||maxActive<1)throw Error('INVALID_RPC_LIMITS');
 let active=0;
 const open=()=>{try{return admissionOpen()===true;}catch{return false;}};
 return {
  enter(){
   if(!open())return {error:'MCP_DRAINING'};
   if(active>=maxActive)return {error:'RPC_BUSY'};
   active++;
   let released=false;
   return {release(){if(!released){released=true;active--;}}};
  },
  status(){return {admission:open()?'OPEN':'CLOSED',activeRpc:active};}
 };
}
