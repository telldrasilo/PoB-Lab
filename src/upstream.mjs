import {spawn} from 'node:child_process';
import {TextDecoder} from 'node:util';
import {isolatedUpstreamEnvironment} from './child-env.mjs';

// Legacy JSON-lines subprocess. No arbitrary tool is exposed through the gateway.
// Bound the entire session, including ignored diagnostics and unterminated lines.
export const MAX_UPSTREAM_LINE_BYTES=16*1024*1024;
export const MAX_UPSTREAM_OUTPUT_BYTES=64*1024*1024;
const CLOSE_TIMEOUT_MS=5000;
const fail=code=>Error(code);

export class UpstreamClient {
  constructor({entry, env={}, timeoutMs=45000}) {
    if (!entry) throw fail('UPSTREAM_NOT_CONFIGURED');
    this.entry=entry; this.env=env; this.timeoutMs=timeoutMs;
    this.seq=0; this.pending=new Map();
    this.parts=[]; this.lineBytes=0; this.outputBytes=0;
    this.failure=null; this.closed=false;
  }
  async connect() {
    if(this.child||this.closed)throw fail('UPSTREAM_UNAVAILABLE');
    const child=this.child=spawn(process.execPath,[this.entry],{
      env:isolatedUpstreamEnvironment(this.env),shell:false,windowsHide:true,stdio:['pipe','pipe','pipe']
    });
    this.exitPromise=new Promise(resolve=>child.once('close',()=>{this.closed=true;resolve();}));
    child.stdout.on('data',chunk=>this.onOutput(chunk,true));
    child.stderr.on('data',chunk=>this.onOutput(chunk,false)); // never echo raw diagnostics
    child.stdin.on('error',()=>this.terminate('UPSTREAM_WRITE_FAILED'));
    child.on('error',()=>this.terminate('UPSTREAM_SPAWN_ERROR'));
    child.on('exit',()=>this.rejectAll('UPSTREAM_EXITED'));
    child.on('close',()=>this.rejectAll('UPSTREAM_EXITED'));
    try{
      await this.request('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'pob-lab-gateway',version:'0.1.0'}});
      if(this.failure||this.closed)throw fail(this.failure||'UPSTREAM_UNAVAILABLE');
      child.stdin.write(JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})+'\n');
    }catch(e){
      await this.close();
      throw e;
    }
  }
  onOutput(chunk,stdout){
    if(this.failure||this.closed)return;
    this.outputBytes+=chunk.length;
    if(this.outputBytes>MAX_UPSTREAM_OUTPUT_BYTES)return this.terminate('UPSTREAM_OUTPUT_LIMIT');
    if(!stdout)return;
    let offset=0;
    while(offset<chunk.length&&!this.failure){
      const newline=chunk.indexOf(10,offset);
      const end=newline===-1?chunk.length:newline;
      const part=chunk.subarray(offset,end);
      this.lineBytes+=part.length;
      if(this.lineBytes>MAX_UPSTREAM_LINE_BYTES)return this.terminate('UPSTREAM_LINE_LIMIT');
      if(part.length)this.parts.push(part);
      if(newline===-1)break;
      const line=Buffer.concat(this.parts,this.lineBytes);
      this.parts=[];this.lineBytes=0;
      this.onLine(line);
      offset=end+1;
    }
  }
  onLine(line){
    let msg;
    try{msg=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(line));}catch{return;}
    if(!msg||msg.jsonrpc!=='2.0'||typeof msg.id!=='number')return;
    const pending=this.pending.get(msg.id);
    if(!pending)return;
    if(!Object.hasOwn(msg,'result')&&!Object.hasOwn(msg,'error'))return this.terminate('UPSTREAM_INVALID_RESPONSE');
    this.pending.delete(msg.id);clearTimeout(pending.timer);
    msg.error?pending.reject(fail('UPSTREAM_RPC_ERROR')):pending.resolve(msg.result);
  }
  rejectAll(message){
    for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(fail(message));}
    this.pending.clear();
  }
  terminate(message){
    if(!this.failure)this.failure=message;
    this.rejectAll(this.failure);
    this.parts=[];this.lineBytes=0;
    // Direct child only. Do not claim descendant/process-tree termination.
    if(this.child&&!this.closed)try{this.child.kill('SIGKILL');}catch{}
  }
  request(method,params={}){
    if(!this.child||this.failure||this.closed||this.child.exitCode!==null||!this.child.stdin.writable)
      return Promise.reject(fail('UPSTREAM_UNAVAILABLE'));
    if(this.pending.size)return Promise.reject(fail('UPSTREAM_BUSY'));
    const id=++this.seq;
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>this.terminate('UPSTREAM_TIMEOUT'),this.timeoutMs);
      this.pending.set(id,{resolve,reject,timer});
      try{
        this.child.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n',e=>{
          if(e)this.terminate('UPSTREAM_WRITE_FAILED');
        });
      }catch{this.terminate('UPSTREAM_WRITE_FAILED');}
    });
  }
  async tool(name,args={}){
    const result=await this.request('tools/call',{name,arguments:args});
    if(result?.isError)throw fail('UPSTREAM_TOOL_FAILED');
    return result;
  }
  async close(){
    if(!this.child||this.closed)return;
    this.terminate('UPSTREAM_CLOSED');
    let timer;
    try{
      await Promise.race([this.exitPromise,new Promise((_,reject)=>{
        timer=setTimeout(()=>reject(fail('UPSTREAM_CLOSE_TIMEOUT')),CLOSE_TIMEOUT_MS);
      })]);
    }finally{clearTimeout(timer);}
  }
}
