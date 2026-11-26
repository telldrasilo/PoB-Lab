// Complexity preflight for the pinned runtime/lua/xml.lua parser.
// Not a general XML validator; PoB remains responsible for syntax and semantics.
export const XML_MAX_DEPTH=64;
export const XML_MAX_MARKUP=100000;
export const XML_MAX_TAG_BYTES=65536;
const entity=/&(?:amp|lt|gt|apos|quot|#[0-9]{1,8}|#x[0-9a-fA-F]{1,8});/y;

export function assertXmlBudget(xml,errorCode){
  const fail=()=>{throw Error(errorCode);};
  // Bound raw markup too, including comments and CDATA, before allocating parts.
  let markup=0;
  for(let i=xml.indexOf('<');i!==-1;i=xml.indexOf('<',i+1)){
    if(++markup>XML_MAX_MARKUP)fail();
  }
  // The pinned parser removes comments globally, even inside CDATA/attributes.
  // Reproduce that lexical step for the budget only, not for the actual import.
  const parts=[];
  let pos=0;
  for(let start=xml.indexOf('<!--');start!==-1;start=xml.indexOf('<!--',pos)){
    const end=xml.indexOf('-->',start+4);
    if(end===-1)fail();
    parts.push(xml.slice(pos,start));pos=end+3;
  }
  parts.push(xml.slice(pos));
  const input=parts.join('');
  if(/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(input)||/http:\/\/www\.w3\.org\/2001\/XInclude/i.test(input))fail();
  function checkEntities(start,end){
    const segment=input.slice(start,end);
    for(let amp=segment.indexOf('&');amp!==-1;amp=segment.indexOf('&',entity.lastIndex)){
      entity.lastIndex=amp;
      if(!entity.test(segment))fail();
    }
  }
  let depth=0;
  pos=0;
  while(pos<input.length){
    const start=input.indexOf('<',pos);
    if(start===-1){checkEntities(pos,input.length);break;}
    checkEntities(pos,start);
    if(input.startsWith('<![CDATA[',start)){
      const end=input.indexOf(']]>',start+9);
      if(end===-1)fail();
      pos=end+3;continue;
    }
    // Lua's tag pattern ends at the first >, not a quote-aware XML parser.
    const end=input.indexOf('>',start+1);
    if(end===-1||end-start+1>XML_MAX_TAG_BYTES||
       Buffer.byteLength(input.slice(start,end+1),'utf8')>XML_MAX_TAG_BYTES)fail();
    checkEntities(start,end+1);
    const first=input[start+1],last=input[end-1];
    if(first==='?'||last==='?'){}
    else if(last==='/'){if(depth+1>XML_MAX_DEPTH)fail();}
    else if(first==='/'){depth=Math.max(0,depth-1);}
    else if(++depth>XML_MAX_DEPTH)fail();
    pos=end+1;
  }
}
