// SPDX-License-Identifier: GPL-3.0-only
// Fixed synthetic fixture evidence, not a caller-controlled file/engine API.
import {deflateSync} from 'node:zlib';
import {TextDecoder} from 'node:util';
import {decodePob2Import,assertPob2Identity} from './import-build.mjs';
const maxBytes=1024*1024;
const marker=phase=>{
 if(!['R1','R2','R3S','R3W'].includes(phase))throw Error('INVALID_SYNTHETIC_XML');
 return 'POB2_NATIVE_IDENTITY_'+phase;
};
export function prepareNativeFixture(bytes){
 if(!Buffer.isBuffer(bytes)||bytes.length<1||bytes.length>maxBytes)throw Error('INVALID_SYNTHETIC_XML');
 try{
  const xml=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
  const code=deflateSync(bytes).toString('base64url');
  const decoded=decodePob2Import(code,'code');
  if(decoded.xml!==xml||!Buffer.from(decoded.xml,'utf8').equals(bytes))throw Error('MISMATCH');
  return {xml:decoded.xml,expected:decoded.expected};
 }catch{throw Error('INVALID_SYNTHETIC_XML');}
}
export function readNativeIdentity(stdout,phase){
 if(typeof stdout!=='string'||Buffer.byteLength(stdout)>maxBytes)throw Error('SMOKE_OUTPUT_LIMIT');
 const prefix=marker(phase),rows=stdout.split(/\r?\n/).filter(s=>s.startsWith(prefix));
 if(rows.length!==1)throw Error('SMOKE_MARKER_COUNT');
 const f=rows[0].split('\t');
 const [tag,game,level,className,targetVersion,autoLevel,activeSpec,treeVersion]=f;
 if(f.length!==8||tag!==prefix||game!=='poe2'||!/^(?:[1-9]|[1-9][0-9]|100)$/.test(level)||
 !/^[A-Za-z]{1,30}$/.test(className)||targetVersion!=='0_1'||!['true','false'].includes(autoLevel)||
 !/^(?:[1-9]|[12][0-9]|30)$/.test(activeSpec)||!/^0_[1-5]$/.test(treeVersion))
  throw Error('SMOKE_RECORD_INVALID');
 return {game,level:Number(level),className,targetVersion,autoLevel:autoLevel==='true',activeSpec:Number(activeSpec),treeVersion};
}
export function verifyNativeFixture(bytes,first,second,phase){
 const {expected}=prepareNativeFixture(bytes);
 try{
  assertPob2Identity(expected,readNativeIdentity(first,phase));
  assertPob2Identity(expected,readNativeIdentity(second,phase));
 }catch{throw Error('SMOKE_REPEAT_MISMATCH');}
 return expected;
}
