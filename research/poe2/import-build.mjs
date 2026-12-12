// SPDX-License-Identifier: GPL-3.0-only
// PoE2 research-only offline import preflight. Adapted from this project's
// accepted PoE1 decoder; never route PoE1 to PoE2 or change the PoE1 contract.
import {inflateSync} from 'node:zlib';
import {TextDecoder} from 'node:util';
import {assertXmlBudget} from '../../src/xml-budget.mjs';
import {POE2_PROFILE} from './engine-profile.mjs';
const MAX_XML_BYTES=5*1024*1024;
export const MAX_IMPORT_INPUT_BYTES=60000;
const fail=()=>{throw Error('INVALID_POB2_IMPORT');};

// The pinned runtime/lua/xml.lua is NOT a general XML parser: it strips
// comments globally, closes tags at the first >, parses %w+=quoted attributes
// and decodes only the five named XML entities. Accept a conservative native
// PoB XML subset so valid-looking but lossy constructs fail before loading.
// Single forward scan over already budgeted input, without nested backtracking.
const asciiWhitespace=/^[\t\r\n ]*$/;
const entity=/&(?:amp|lt|gt|apos|quot);/y;
const tagName=/[A-Za-z][A-Za-z0-9]*/y;
const spaces=/[\t\r\n ]+/y;
const attribute=/([A-Za-z][A-Za-z0-9]*)=(["'])/y;
const legacyIdentity=Object.freeze({
 targetVersion:POE2_PROFILE.targetVersion,treeVersions:POE2_PROFILE.treeVersions,
 classIds:Object.freeze({Ranger:2,Huntress:8,Warrior:6,Mercenary:9,Druid:11,Witch:1,Sorceress:7,Monk:10})
});
function checkText(value){
 for(let i=value.indexOf('&');i!==-1;i=value.indexOf('&',entity.lastIndex)){
  entity.lastIndex=i;if(!entity.test(value))fail();
 }
}
function identity(xml,visit,{targetVersion,treeVersions,classIds},leave){
 const stack=[];let pos=0,root=false,build=null,tree=false,skills=false,declared=false,activeSpec=0;
 const specs=[];
 while(pos<xml.length){
  const next=xml.indexOf('<',pos),end=next<0?xml.length:next;
  const content=xml.slice(pos,end);
  if(!stack.length&&!asciiWhitespace.test(content))fail();
  checkText(content);
  if(next<0)break;
  if(xml.startsWith('<!--',next)){
   const close=xml.indexOf('-->',next+4);
   if(close<0||xml.slice(next+4,close).includes('--'))fail();
   pos=close+3;continue;
  }
  if(xml.startsWith('<![CDATA[',next)){
   const close=xml.indexOf(']]>',next+9);
   if(!stack.length||close<0||xml.slice(next+9,close).includes('<!--'))fail();
   pos=close+3;continue;
  }
  const close=xml.indexOf('>',next+1);
  if(close<0)fail();
  const token=xml.slice(next,close+1);
  pos=close+1;
  if(token.startsWith('<?')){
   // Pinned composer emits precisely this declaration. Optional declaration
   // allows share codes without one; never accept arbitrary processing instructions.
   if(declared||root||stack.length||!/^<\?xml version=(["'])1\.0\1(?: encoding=(["'])[Uu][Tt][Ff]-8\2)?\?>$/.test(token))fail();
   declared=true;continue;
  }
  const closing=token.startsWith('</');
  tagName.lastIndex=closing?2:1;
  const name=tagName.exec(token)?.[0];
  if(!name)fail();
  let cursor=tagName.lastIndex;
  if(closing){
   if(!asciiWhitespace.test(token.slice(cursor,-1))||stack.pop()!==name)fail();
   if(leave)leave(stack,name,pos);
   continue;
  }
  const empty=token.endsWith('/>'),limit=token.length-(empty?2:1);
  const attrs=Object.create(null);
  while(cursor<limit){
   spaces.lastIndex=cursor;
   if(!spaces.exec(token))fail();
   cursor=spaces.lastIndex;
   if(cursor===limit)break;
   attribute.lastIndex=cursor;
   const m=attribute.exec(token);if(!m||Object.hasOwn(attrs,m[1]))fail();
   const stop=token.indexOf(m[2],attribute.lastIndex);
   if(stop<0||stop>=limit)fail();
   const value=token.slice(attribute.lastIndex,stop);
   if(value.includes('<'))fail();
   checkText(value);attrs[m[1]]=value;
   cursor=stop+1;
  }
  if(cursor!==limit)fail();
  if(!stack.length){if(root||name!=='PathOfBuilding2')fail();root=true;}
  if(stack.length===1){
   if(name==='Build'){
    if(build||!/^(?:[1-9]|[1-9][0-9]|100)$/.test(attrs.level??'')||!Object.hasOwn(classIds,attrs.className))fail();
    if(attrs.targetVersion!==targetVersion||!['true','false'].includes(attrs.characterLevelAutoMode))fail();
    build={game:'poe2',level:Number(attrs.level),className:attrs.className,targetVersion:attrs.targetVersion,autoLevel:attrs.characterLevelAutoMode==='true'};
   }
   if(name==='Tree'){if(tree||!/^(?:[1-9]|[12][0-9]|30)$/.test(attrs.activeSpec??''))fail();tree=true;activeSpec=Number(attrs.activeSpec);}
   if(name==='Skills'){if(skills)fail();skills=true;}
  }
  if(stack.length===2&&stack[1]==='Tree'&&name==='Spec'){
   if(specs.length>=30||!treeVersions.includes(attrs.treeVersion)||!/^[1-9][0-9]?$/.test(attrs.classInternalId??''))fail();
   const classId=Number(attrs.classInternalId);
   if(!Object.values(classIds).includes(classId))fail();
   specs.push({treeVersion:attrs.treeVersion,classId});
  }
  if(visit)visit(stack,name,attrs,next,pos);
  if(!empty)stack.push(name);
 }
 if(stack.length||!root||!build||!tree||!skills||!specs[activeSpec-1])fail();
 const selected=specs[activeSpec-1];
 if(selected.classId!==classIds[build.className])fail();
 return {...build,activeSpec,treeVersion:selected.treeVersion};
}
// Internal research helper: trusted modules select the policy, not MCP callers.
export function decodePob2ImportForIdentity(input,format,policy,visit,leave){
 if(typeof input!=='string'||Buffer.byteLength(input,'utf8')>MAX_IMPORT_INPUT_BYTES||!input.length)fail();
 let xml;
 if(format==='xml'){
  // JSON escapes can introduce lone surrogates; reject lossy conversion.
  if(Buffer.from(input,'utf8').toString('utf8')!==input)fail();
  xml=input;
 }else if(format==='code'){
  const code=input.trim();
  if(!/^[A-Za-z0-9_-]+={0,2}$/.test(code))fail();
  const bare=code.replace(/=+$/,'');
  const bytes=Buffer.from(bare,'base64url');
  if(bytes.toString('base64url')!==bare||!bytes.length)fail();
  const padding=(4-bare.length%4)%4;
  if(code!==bare&&code!==bare+'='.repeat(padding))fail();
  try{
   const decoded=inflateSync(bytes,{maxOutputLength:MAX_XML_BYTES,info:true});
   // Reject garbage or a second compressed stream after the native zlib stream.
   if(decoded.engine.bytesWritten!==bytes.length)fail();
   xml=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(decoded.buffer);
  }catch{fail();}
 }else fail();
 return validateDecodedPob2XmlForIdentity(xml,policy,visit,leave);
}
// Only for a trusted internal decoded-worker boundary. The public decoder
// above still enforces the original compressed/pasted input byte limit.
export function validateDecodedPob2XmlForIdentity(xml,policy,visit,leave){
 if(typeof xml!=='string'||!xml.length||Buffer.byteLength(xml,'utf8')>MAX_XML_BYTES||
    Buffer.from(xml,'utf8').toString('utf8')!==xml||
    /[\x00-\x08\x0b\x0c\x0e-\x1f\ufffd]/u.test(xml)||
    /<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xml)||
    /http:\/\/www\.w3\.org\/2001\/XInclude/i.test(xml))fail();
 assertXmlBudget(xml,'INVALID_POB2_IMPORT');
 return {xml,expected:identity(xml,visit,policy,leave)};
}
export function decodePob2Import(input,format,visit){
 return decodePob2ImportForIdentity(input,format,legacyIdentity,visit);
}
export function assertPob2Identity(expected,info){
 const keys=['game','level','className','targetVersion','autoLevel','activeSpec','treeVersion'];
 if(!expected||expected.game!=='poe2'||keys.some(k=>!Object.hasOwn(expected,k)||info?.[k]!==expected[k]))throw Error('POB2_IMPORT_IDENTITY_MISMATCH');
}
