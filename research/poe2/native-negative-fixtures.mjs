// SPDX-License-Identifier: GPL-3.0-only
// Only fixed native R2 synthetic fixtures. Never transform a caller build.
import {deflateSync} from 'node:zlib';
import {isDeepStrictEqual} from 'node:util';
import {decodeNativeDeclarations} from './native-declarations.mjs';
const UNKNOWN=2147483647;
const VARIANT='PoBLabMissingSparkVariant';
const fail=()=>{throw Error('R2_UNEXPECTED_FIXTURE');};
const declarations=xml=>decodeNativeDeclarations(deflateSync(xml).toString('base64url'),'code').declarations;
function once(xml,pattern,replace){
 const matches=[...xml.matchAll(pattern)];
 if(matches.length!==1)fail();
 return xml.replace(pattern,replace);
}
export function makeNativeNegative(xml,kind){
 const before=declarations(xml),expected=structuredClone(before);
 let altered,component;
 if(kind==='bad-node'){
  if(before.nodes.some(([id])=>id===UNKNOWN))fail();
  altered=once(xml,/<Spec\b[^>]*>/g,tag=>once(tag,/\bnodes="([^"]*)"/g,(_,nodes)=>'nodes="'+nodes+(nodes?',':'')+UNKNOWN+'"'));
  expected.nodes.push([UNKNOWN,0]);component='TREE';
 }else if(kind==='bad-variant'){
  const gems=expected.groups.flatMap(g=>g.gems).filter(g=>g.effectId==='SparkPlayer'&&g.variantId==='Spark');
  if(gems.length!==1)fail();
  altered=once(xml,/\bvariantId="Spark"/g,'variantId="'+VARIANT+'"');
  gems[0].variantId=VARIANT;component='GEM';
 }else if(kind==='bad-item'){
  if(before.inventory.includes(UNKNOWN))fail();
  altered=once(xml,/<Items\b[^>]*>/g,tag=>tag+'\n<Item id="'+UNKNOWN+'">\nRarity: NORMAL\nPoBLabMissingItemBase\n</Item>\n');
  expected.inventory.push(UNKNOWN);component='ITEM';
 }else fail();
 // Prove the intended declaration alone changed, not the underlying fixture.
 if(!isDeepStrictEqual(declarations(altered),expected))fail();
 return {xml:altered,component};
}
