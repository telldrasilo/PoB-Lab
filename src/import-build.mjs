// Offline PoB share-code decoder. No network, paths, persistence or logging.
import {inflateSync} from 'node:zlib';
import {TextDecoder} from 'node:util';
import {assertPobXml,MAX_XML_BYTES} from './guards.mjs';
export const MAX_IMPORT_INPUT_BYTES=60000;
const fail=()=>{throw Error('INVALID_POB_IMPORT');};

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
const classes=new Set(['Scion','Marauder','Ranger','Witch','Duelist','Templar','Shadow']);
function checkText(value){
 for(let i=value.indexOf('&');i!==-1;i=value.indexOf('&',entity.lastIndex)){
  entity.lastIndex=i;if(!entity.test(value))fail();
 }
}
function identity(xml){
 const stack=[];let pos=0,root=false,build=null,tree=false,skills=false,declared=false;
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
  if(!stack.length){if(root||name!=='PathOfBuilding')fail();root=true;}
  if(stack.length===1){
   if(name==='Build'){
    if(build||!/^(?:[1-9]|[1-9][0-9]|100)$/.test(attrs.level??'')||!classes.has(attrs.className))fail();
    build={level:Number(attrs.level),className:attrs.className};
   }
   if(name==='Tree'){if(tree)fail();tree=true;}
   if(name==='Skills'){if(skills)fail();skills=true;}
  }
  if(!empty)stack.push(name);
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
