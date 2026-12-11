// SPDX-License-Identifier: GPL-3.0-only
// Internal child lifecycle only. All executable/argv/env inputs belong to a
// trusted local adapter, never an RPC or a supplied build. No shell invocation.
import {spawn} from 'node:child_process';
import {TextDecoder} from 'node:util';
const MAX=1024*1024;
const CLOSE_MS=5000;
const phasePattern=/^POB_CI_PHASE (ENGINE_PHASE_BOOTSTRAP|ENGINE_PHASE_IMPORT|ENGINE_PHASE_EVIDENCE)$/;
const assertPattern=/^POB2_ENGINE_ASSERT_V1\t(R2_ITEM_FIXTURE|R2_ITEM_MOD_PARSE|R2_ITEM_IDENTITY|R2_ITEM_BASE_DELTA|R2_ITEM_READBACK|R2_ITEM_SLOT|R2_ITEM_CALC_SLOT|R2_ITEM_REQUIREMENT|R2_ITEM_REQUIREMENT_UNKNOWN|R2_EXPECTED_REJECTION|R2_SCRIPT_PATH|R2_UNEXPECTED_FIXTURE|R2_GEM_READBACK|R2_GEM_IDENTITY|R2_MUTATION_RELOAD_MISMATCH)$/;
const componentPattern=/^POB2_ENGINE_COMPONENT_V1\t(TREE|GEM|ITEM|SELECTION|DECLARATION|RECORD)$/;
const error=(code,phase,diagnostic,component)=>Object.assign(Error(code),
 {phase:phase??null,diagnostic:diagnostic??null},component?{component}:{});
export function runInspectionChild(executable,args,{cwd,env,timeoutMs=90000,outputLimit=MAX,input=null,inputLimit=65536,buildLabDiagnostics=false}){
 if(!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>90000||
  !Number.isSafeInteger(outputLimit)||outputLimit<1||outputLimit>MAX||
  !Number.isSafeInteger(inputLimit)||inputLimit<1||inputLimit>2*MAX||
  (input!==null&&(!Buffer.isBuffer(input)||input.length>inputLimit)))
  throw error('INSPECT_INVALID_LIMIT');
 return new Promise((resolve,reject)=>{
  let child;
  try{child=spawn(executable,args,{cwd,env,shell:false,stdio:[input===null?'ignore':'pipe','pipe','pipe']});}
  catch{reject(error('INSPECT_SPAWN_FAILED'));return;}
  let total=0,stdout=[],stderr=[],fault=null,closed=false,settled=false,closeTimer;
  const phase=()=>{
   const lines=Buffer.concat(stderr).toString('utf8').split(/\r?\n/);
   return lines.map(x=>phasePattern.exec(x)?.[1]).filter(Boolean).at(-1)??null;
  };
  const finish=(err,value)=>{
   if(settled)return;
   settled=true;clearTimeout(timer);clearTimeout(closeTimer);
   stdout=[];stderr=[];
   if(err)reject(err);else resolve(value);
  };
  const stop=code=>{
   if(closed||fault)return;
   fault=code;
   try{child.kill('SIGKILL');}catch{}
   // Do not claim termination or successful cleanup if close is unconfirmed.
   closeTimer=setTimeout(()=>finish(error('INSPECT_CLOSE_UNCONFIRMED',phase())),CLOSE_MS);
  };
  const timer=setTimeout(()=>stop('INSPECT_TIMEOUT'),timeoutMs);
  const collect=(chunk,parts)=>{
   if(fault||closed)return;
   total+=chunk.length;
   if(total>outputLimit){stop('INSPECT_OUTPUT_LIMIT');return;}
   parts.push(chunk);
  };
  child.stdout.on('data',c=>collect(c,stdout));
  child.stderr.on('data',c=>collect(c,stderr));
  child.stdout.on('error',()=>stop('INSPECT_STREAM_FAILED'));
  child.stderr.on('error',()=>stop('INSPECT_STREAM_FAILED'));
  child.on('error',()=>stop('INSPECT_SPAWN_FAILED'));
  if(input!==null){
   child.stdin.on('error',()=>stop('INSPECT_STREAM_FAILED'));
   child.stdin.end(input);
  }
  child.once('close',(code,signal)=>{
   closed=true;
   if(fault){finish(error(fault,phase()));return;}
   if(code!==0||signal){
    const lines=Buffer.concat(stderr).toString('utf8').split(/\r?\n/);
    const diagnostics=lines.map(line=>assertPattern.exec(line)?.[1]).filter(Boolean);
    const buildLab=buildLabDiagnostics?lines.map(line=>/^POE2_BUILD_LAB_ASSERT_V1\t(BUILD_LAB_[A-Z0-9_]{1,42})$/.exec(line)?.[1]).filter(Boolean):[];
    const components=lines.map(line=>componentPattern.exec(line)?.[1]).filter(Boolean);
    const p=phase(),component=['ENGINE_PHASE_IMPORT','ENGINE_PHASE_EVIDENCE'].includes(p)&&
     components.length===1?components[0]:null;
    finish(error('INSPECT_ENGINE_FAILED',p,buildLab.length===1?buildLab[0]:diagnostics.length===1?diagnostics[0]:null,component));return;
   }
   let result;
   try{result=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(Buffer.concat(stdout));}
   catch{finish(error('INSPECT_INVALID_UTF8',phase()));return;}
   finish(null,result);
  });
 });
}
