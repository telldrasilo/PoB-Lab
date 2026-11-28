// Offline PoB share-code decoder. No network, paths, persistence or logging.
import {inflateSync} from 'node:zlib';
import {TextDecoder} from 'node:util';
import {assertPobXml,MAX_XML_BYTES} from './guards.mjs';
export const MAX_IMPORT_INPUT_BYTES=60000;
const fail=()=>{throw Error('INVALID_POB_IMPORT');};

// Strict structural check on the already budgeted XML. Only a direct Build
// element with explicit class/level qualifies; a default empty PoB does not.
// XML semantics remain the pinned engine's responsibility.
function identity(xml){
 const tags=/<(?:!--[\s\S]*?-->|!\[CDATA\[[\s\S]*?\]\]>|\?xml\s+[^?]*\?>|\/?[A-Za-z_][\w.:-]*(?:\s+[A-Za-z_][\w.:-]*\s*=\s*(?:"[^"<]*"|'[^'<]*'))*\s*\/?>)/gy;
 const attr=/\s+([A-Za-z_][\w.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
 const stack=[];let pos=0,root=false,build=null,tree=false,skills=false;
 while(pos<xml.length){
  const next=xml.indexOf('<',pos),end=next<0?xml.length:next;
  if(!stack.length&&xml.slice(pos,end).trim())fail();
  if(next<0)break;
  tags.lastIndex=next;const token=tags.exec(xml)?.[0];if(!token)fail();
  pos=tags.lastIndex;
  if(token.startsWith('<!--'))continue;
  if(token.startsWith('<?')){if(root||stack.length)fail();continue;}
  if(token.startsWith('<!')){if(!stack.length)fail();continue;}
  const closing=token.startsWith('</'),name=token.match(/^<\/?([A-Za-z_][\w.:-]*)/)[1];
  if(closing){if(!/^<\/[A-Za-z_][\w.:-]*\s*>$/.test(token)||stack.pop()!==name)fail();continue;}
  const attrs=Object.create(null);
  for(const m of token.matchAll(attr)){if(Object.hasOwn(attrs,m[1]))fail();attrs[m[1]]=m[2]??m[3];}
  if(!stack.length){if(root||name!=='PathOfBuilding')fail();root=true;}
  if(stack.length===1){
   if(name==='Build'){
    if(build||!/^(?:[1-9]|[1-9][0-9]|100)$/.test(attrs.level??'')||!/^[A-Za-z]{2,30}$/.test(attrs.className??''))fail();
    build={level:Number(attrs.level),className:attrs.className};
   }
   if(name==='Tree'){if(tree)fail();tree=true;}
   if(name==='Skills'){if(skills)fail();skills=true;}
  }
  if(!token.endsWith('/>'))stack.push(name);
 }
 if(stack.length||!root||!build||!tree||!skills)fail();
 return build;
}
export function decodeBuildImport(input,format){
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
 assertPobXml(xml,'INVALID_POB_IMPORT');
 return {xml,expected:identity(xml)};
}
export function assertImportedIdentity(expected,info){
 if(expected&&(info?.level!==expected.level||info?.className!==expected.className))throw Error('IMPORT_IDENTITY_MISMATCH');
}
