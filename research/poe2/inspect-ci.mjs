// SPDX-License-Identifier: GPL-3.0-only
// Fixed synthetic CI entrypoint, no owner data or arbitrary user path.
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {join} from 'node:path';
import {deflateSync} from 'node:zlib';
import {inspectManaged,experimentManaged,sequenceManaged,captureSequenceManaged,inspectCandidateManaged} from './managed-inspect.mjs';
import {verifyCandidateReimport} from './candidate-fidelity.mjs';
import {readInspectionRecord,verifySyntheticObservation} from './inspection-result.mjs';
import {readStructureRecord,verifySyntheticStructureValue} from './structure-result.mjs';
import {makeNativeNegative} from './native-negative-fixtures.mjs';
import {decodeNativeDeclarations,readNativeIdentityRecord} from './native-declarations.mjs';
const [work,parentNamespace,outerUidArg,fixture="r2",...extra]=process.argv.slice(2);
const outerUid=Number(outerUidArg);
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
async function recordCandidate(captured){
 const {result,candidate}=captured;
 if(result.status!=='APPLIED'||!candidate||candidate.sha256!==sha256(candidate.bytes))
  throw Error('R2_MUTATION_RELOAD_MISMATCH');
 // Fixed synthetic supervisor names, exclusive temporary artifacts. The
 // second independent engine starts only after this process has exited.
 await writeFile(join(work,'candidate-'+fixture+'.xml'),candidate.bytes,{flag:'wx',mode:0o600});
 await writeFile(join(work,'candidate-'+fixture+'-expected.json'),JSON.stringify({
  result,candidateSha256:candidate.sha256,evidenceSha256:candidate.evidenceSha256
 }),{flag:'wx',mode:0o600});
}

const safeCodes=new Set(['POB2_CANDIDATE_INVALID','POB2_CANDIDATE_REIMPORT_MISMATCH','R2_ITEM_FIXTURE','R2_ITEM_MOD_PARSE','R2_ITEM_IDENTITY','R2_ITEM_BASE_DELTA','R2_ITEM_SLOT','R2_ITEM_CALC_SLOT','R2_ITEM_POOL_CONTEXT','R2_ITEM_REQUIREMENT','R2_ITEM_REQUIREMENT_UNKNOWN','R2_SCRIPT_PATH','R2_GEM_IDENTITY','POB2_EXPERIMENT_INVALID','POB2_EXPERIMENT_MISMATCH','R2_UNEXPECTED_FIXTURE','POB2_NATIVE_STRUCTURE_UNSUPPORTED','POB2_IMPORT_STRUCTURE_MISMATCH','R2_GEM_READBACK','R2_ITEM_READBACK','R2_MUTATION_RELOAD_MISMATCH','R2_EXPECTED_REJECTION','INVALID_POB2_IMPORT','INSPECT_ISOLATION_REQUIRED','INSPECT_SOURCE_UNSAFE','INSPECT_SOURCE_CHANGED',
 'INSPECT_ENGINE_FAILED','INSPECT_SPAWN_FAILED','INSPECT_TIMEOUT','INSPECT_OUTPUT_LIMIT','INSPECT_CLOSE_UNCONFIRMED',
 'INSPECT_INVALID_UTF8','INSPECT_STREAM_FAILED','SMOKE_RECORD_INVALID','SMOKE_MARKER_COUNT','SMOKE_OUTPUT_LIMIT',
 'SMOKE_REPEAT_MISMATCH','INVALID_SYNTHETIC_XML']);
try{
 if(!work||!parentNamespace||!/^\d+$/.test(outerUidArg??'')||!Number.isSafeInteger(outerUid)||outerUid<1||extra.length||
  !['r2','weak','strong','bad-node','bad-variant','bad-item','gem-level','gem-illegal','passive-allocate','passive-refund','passive-refuse','equipment-replace','equipment-illegal','new-weapon','new-weapon-roll','new-weapon-requirement','rare-weapon','rare-weapon-roll','rare-weapon-ilvl','sequence-apply','sequence-refuse','sequence-restore','sequence-weapon','sequence-rare','reimport-sequence-apply','reimport-sequence-weapon','reimport-sequence-rare','reimport-divergent','ascendancy','ascendancy-unknown','ascendancy-cross','multi-set','attribute-str','attribute-dex','attribute-int','attribute-invalid','jewel-magic','jewel-rare','jewel-non-socket','jewel-heart','jewel-heart-duplicate','jewel-heart-bad-roll','jewel-heart-bad-limit','jewel-radius','jewel-radius-bad-roll','jewel-radius-bad-upgrade','jewel-mixed','jewel-mixed-bad-heart'].includes(fixture))throw Error('INSPECT_ISOLATION_REQUIRED');
 if(fixture.startsWith('jewel-')){
  const encode=bytes=>deflateSync(bytes).toString('base64url');
  if(fixture==='jewel-mixed-bad-heart'){
   const original=await readFile(join(work,'jewel-mixed.xml'));
   const declaration=decodeNativeDeclarations(encode(original),'code').declarations;
   const xml=original.toString('utf8'),from='Gain 14% of Damage as Extra Fire Damage';
   if(declaration.treeJewels.length!==3||xml.split(from).length!==2)throw Error('R2_ITEM_FIXTURE');
   const bytes=Buffer.from(xml.replace(from,'Gain 16% of Damage as Extra Fire Damage'),'utf8');
   if(!isDeepStrictEqual(decodeNativeDeclarations(encode(bytes),'code').declarations,declaration))throw Error('R2_ITEM_FIXTURE');
   await writeFile(join(work,fixture+'.xml'),bytes,{flag:'wx',mode:0o600});
   let e;try{await inspectManaged(encode(bytes),'code',{work,parentNamespace,outerUid});}catch(error){e=error;}
   if(!e||e.message!=='INSPECT_ENGINE_FAILED'||e.phase!=='ENGINE_PHASE_EVIDENCE'||e.diagnostic!=='R2_ITEM_MOD_PARSE'){
    if(e)throw e;throw Error('R2_EXPECTED_REJECTION');
   }
  }else if(['jewel-radius-bad-roll','jewel-radius-bad-upgrade'].includes(fixture)){
   const original=await readFile(join(work,'jewel-radius.xml'));
   const declaration=decodeNativeDeclarations(encode(original),'code').declarations;
   const [from,to,diagnostic]=fixture==='jewel-radius-bad-roll'?
    ['Notable Passive Skills in Radius also grant 7% increased Critical Hit Chance for Attacks',
     'Notable Passive Skills in Radius also grant 8% increased Critical Hit Chance for Attacks','R2_ITEM_MOD_PARSE']:
    ['Upgrades Radius to Very Large','Upgrades Radius to Large','R2_ITEM_IDENTITY'];
   const xml=original.toString('utf8');
   if(declaration.treeJewels.length!==1||xml.split(from).length!==2)throw Error('R2_ITEM_FIXTURE');
   const bytes=Buffer.from(xml.replace(from,to),'utf8');
   if(!isDeepStrictEqual(decodeNativeDeclarations(encode(bytes),'code').declarations,declaration))throw Error('R2_ITEM_FIXTURE');
   await writeFile(join(work,fixture+'.xml'),bytes,{flag:'wx',mode:0o600});
   let e;try{await inspectManaged(encode(bytes),'code',{work,parentNamespace,outerUid});}catch(error){e=error;}
   if(!e||e.message!=='INSPECT_ENGINE_FAILED'||e.phase!=='ENGINE_PHASE_EVIDENCE'||e.diagnostic!==diagnostic){
    if(e)throw e;throw Error('R2_EXPECTED_REJECTION');
   }
  }else if(['jewel-heart-duplicate','jewel-heart-bad-roll','jewel-heart-bad-limit'].includes(fixture)){
   const original=await readFile(join(work,fixture==='jewel-heart-duplicate'?fixture+'.xml':'jewel-heart.xml'));
   let bytes=original,diagnostic='R2_ITEM_IDENTITY';
   const declaration=decodeNativeDeclarations(encode(original),'code').declarations;
   if(fixture==='jewel-heart-duplicate'){
    if(declaration.treeJewels.length!==2)throw Error('R2_ITEM_FIXTURE');
   }else{
    const [from,to,code]=fixture==='jewel-heart-bad-roll'?
     ['Gain 14% of Damage as Extra Fire Damage','Gain 16% of Damage as Extra Fire Damage','R2_ITEM_MOD_PARSE']:
     ['Limited to: 1','Limited to: 2','R2_ITEM_IDENTITY'];
    const xml=original.toString('utf8');
    if(declaration.treeJewels.length!==1||xml.split(from).length!==2)throw Error('R2_ITEM_FIXTURE');
    bytes=Buffer.from(xml.replace(from,to),'utf8');diagnostic=code;
    if(!isDeepStrictEqual(decodeNativeDeclarations(encode(bytes),'code').declarations,declaration))throw Error('R2_ITEM_FIXTURE');
    await writeFile(join(work,fixture+'.xml'),bytes,{flag:'wx',mode:0o600});
   }
   let e;try{await inspectManaged(encode(bytes),'code',{work,parentNamespace,outerUid});}catch(error){e=error;}
   if(!e||e.message!=='INSPECT_ENGINE_FAILED'||e.phase!=='ENGINE_PHASE_EVIDENCE'||e.diagnostic!==diagnostic){
    if(e)throw e;throw Error('R2_EXPECTED_REJECTION');
   }
  }else if(fixture==='jewel-non-socket'){
   const original=await readFile(join(work,'jewel-magic.xml'));
   const declaration=decodeNativeDeclarations(encode(original),'code').declarations;
   const [[nodeId,itemId]]=declaration.treeJewels;
   const tags=[...original.toString('utf8').matchAll(/<Socket\b[^>]*>/g)].map(x=>x[0])
    .filter(tag=>tag.includes('nodeId="'+nodeId+'"')&&tag.includes('itemId="'+itemId+'"'));
   if(tags.length!==1||!declaration.nodes.some(([n,m])=>n===4739&&m===0)||nodeId===4739)throw Error('R2_ITEM_FIXTURE');
   const bytes=Buffer.from(original.toString('utf8').replace(tags[0],tags[0].replace('nodeId="'+nodeId+'"','nodeId="4739"')),'utf8');
   const changed=decodeNativeDeclarations(encode(bytes),'code').declarations;
   if(!isDeepStrictEqual(changed,{...declaration,treeJewels:[[4739,itemId]]}))throw Error('R2_ITEM_FIXTURE');
   await writeFile(join(work,fixture+'.xml'),bytes,{flag:'wx',mode:0o600});
   let e;try{await inspectManaged(encode(bytes),'code',{work,parentNamespace,outerUid});}catch(error){e=error;}
   if(!e||!((e.message==='POB2_IMPORT_STRUCTURE_MISMATCH'&&e.component==='TREE')||
    (e.message==='INSPECT_ENGINE_FAILED'&&e.phase==='ENGINE_PHASE_EVIDENCE'&&e.diagnostic==='R2_ITEM_SLOT'))){
    if(e)throw e;throw Error('R2_EXPECTED_REJECTION');
   }
  }else{
   const bytes=await readFile(join(work,fixture+'.xml'));
   const expected=await readFile(join(work,fixture+'-expected.txt'),'utf8');
   const prepared=decodeNativeDeclarations(encode(bytes),'code');
   const declared=prepared.declarations;
   // The native generator must actually have serialized a TREE view,
   // not accidentally refreshed the Items tab during the fresh load.
   const buildTags=[...prepared.xml.matchAll(/<Build\b[^>]*>/g)];
   if(buildTags.length!==1||!buildTags[0][0].includes('viewMode="TREE"'))throw Error('R2_ITEM_FIXTURE');
   const result=await inspectManaged(encode(bytes),'code',{work,parentNamespace,outerUid});
   const verified=verifySyntheticObservation(bytes,readInspectionRecord(expected,'expected'),result.observation);
   const native=readNativeIdentityRecord(expected,'expected');
   if(result.sourceSha256!==verified.sourceSha256||
    !isDeepStrictEqual(readStructureRecord(expected,'expected'),result.structure)||
    result.declaredActiveStructure!=='VERIFIED_NATIVE_ACTIVE_SUBSET')throw Error('R2_MUTATION_RELOAD_MISMATCH');
   const mixed=fixture==='jewel-mixed';
   if(!isDeepStrictEqual(result.treeJewels,native.treeJewels)||result.treeJewels?.length!==(mixed?3:1)||
    !isDeepStrictEqual(result.treeJewels.map(x=>x.slice(0,2)),declared.treeJewels))throw Error('R2_ITEM_SLOT');
   const heart=fixture==='jewel-heart',radius=fixture==='jewel-radius';
   if(mixed){
    const [ordinary,unique,rad]=result.treeJewels;
    if(ordinary[0]!==2491||!isDeepStrictEqual(ordinary.slice(2),['Emerald','RARE'])||
     unique[0]!==46882||!isDeepStrictEqual(unique.slice(2),['Diamond','UNIQUE','HEART_OF_THE_WELL'])||
     rad[0]!==54127||!isDeepStrictEqual(rad.slice(2),['Time-Lost Emerald','RARE','TIME_LOST_EMERALD_VERY_LARGE',[17340],[7,2,10,8]])||
     result.treeJewelVerification!=='SINGLE_TIME_LOST_EMERALD_NUMERIC')throw Error('R2_ITEM_IDENTITY');
   }else if(radius){
    const row=result.treeJewels[0];
    if(!isDeepStrictEqual(row.slice(2,5),['Time-Lost Emerald','RARE','TIME_LOST_EMERALD_VERY_LARGE'])||
     !isDeepStrictEqual(row[6],[7,2,10,8])||row[5].length<1||
     result.treeJewelVerification!=='SINGLE_TIME_LOST_EMERALD_NUMERIC')throw Error('R2_ITEM_IDENTITY');
   }else{
    const profile=heart?['Diamond','UNIQUE','HEART_OF_THE_WELL']:['Sapphire',fixture==='jewel-magic'?'MAGIC':'RARE'];
    if(!isDeepStrictEqual(result.treeJewels[0].slice(2),profile)||
     result.treeJewelVerification!==(heart?'ORDINARY_NUMERIC_AND_HEART_OF_THE_WELL':'ORDINARY_NUMERIC_ONLY'))throw Error('R2_ITEM_IDENTITY');
   }
  }
  console.log((fixture.startsWith('jewel-mixed')?'POB2_MIXED_JEWEL_INSPECTION_PASS ':fixture.startsWith('jewel-radius')?'POB2_RADIUS_JEWEL_INSPECTION_PASS ':fixture.startsWith('jewel-heart')?'POB2_HEART_JEWEL_INSPECTION_PASS ':'POB2_ORDINARY_JEWEL_INSPECTION_PASS ')+fixture);
 }else if(fixture.startsWith('attribute-')){
  const encode=bytes=>deflateSync(bytes).toString('base64url');
  if(fixture==='attribute-invalid'){
   const original=await readFile(join(work,'r2-synthetic.xml'));
   const xml=original.toString('utf8');
   if(xml.split('strNodes=""').length!==2)throw Error('R2_UNEXPECTED_FIXTURE');
   const bytes=Buffer.from(xml.replace('strNodes=""','strNodes="4739"'),'utf8');
   const base=decodeNativeDeclarations(encode(original),'code').declarations;
   if(!isDeepStrictEqual(decodeNativeDeclarations(encode(bytes),'code').declarations,
    {...base,attributeChoices:[[4739,'Strength']]}))throw Error('R2_UNEXPECTED_FIXTURE');
   await writeFile(join(work,fixture+'.xml'),bytes,{flag:'wx',mode:0o600});
   let error;
   try{await inspectManaged(encode(bytes),'code',{work,parentNamespace,outerUid});}
   catch(e){error=e;}
   // Pinned SwitchAttributeNode ignores non-attribute nodes. The declaration
   // must not be accepted merely because the rest of the build loads.
   if(error?.message!=='POB2_IMPORT_STRUCTURE_MISMATCH'||error.component!=='TREE'){
    if(error)throw error;
    throw Error('R2_EXPECTED_REJECTION');
   }
  }else{
   const choice={ 'attribute-str':'Strength','attribute-dex':'Dexterity','attribute-int':'Intelligence'}[fixture];
   const bytes=await readFile(join(work,fixture+'.xml'));
   const expected=await readFile(join(work,fixture+'-expected.txt'),'utf8');
   const declared=decodeNativeDeclarations(encode(bytes),'code').declarations;
   const result=await inspectManaged(encode(bytes),'code',{work,parentNamespace,outerUid});
   const verified=verifySyntheticObservation(bytes,readInspectionRecord(expected,'expected'),result.observation);
   if(result.sourceSha256!==verified.sourceSha256||
    !isDeepStrictEqual(readStructureRecord(expected,'expected'),result.structure)||
    result.attributeChoices.length!==1||result.attributeChoices[0][1]!==choice||
    !isDeepStrictEqual(result.attributeChoices,declared.attributeChoices)||
    result.declaredActiveStructure!=='VERIFIED_NATIVE_ACTIVE_SUBSET')throw Error('R2_MUTATION_RELOAD_MISMATCH');
  }
  console.log('POB2_ATTRIBUTE_INSPECTION_PASS '+fixture);
 }else if(fixture==='multi-set'){
  const original=await readFile(join(work,'r2-synthetic.xml'));
  const candidate=await readFile(join(work,'candidate-sequence-apply.xml'));
  const receipt=JSON.parse(await readFile(join(work,'candidate-sequence-apply-expected.json'),'utf8'));
  const encode=bytes=>deflateSync(bytes).toString('base64url');
  const first=decodeNativeDeclarations(encode(original),'code'),second=decodeNativeDeclarations(encode(candidate),'code');
  const single={specCount:1,skillSetIds:[1],itemSetIds:[1]};
  if(sha256(original)!==receipt.result.baseline.sourceSha256||sha256(candidate)!==receipt.candidateSha256||
   !isDeepStrictEqual(first.declarations.setCatalog,single)||!isDeepStrictEqual(second.declarations.setCatalog,single)||
   first.expected.activeSpec!==1||second.expected.activeSpec!==1||
   first.declarations.skillSet!==1||second.declarations.skillSet!==1||
   first.declarations.itemSet!==1||second.declarations.itemSet!==1||
   !first.declarations.equipped.Amulet||first.declarations.equipped.Amulet!==second.declarations.equipped.Amulet)
   throw Error('R2_UNEXPECTED_FIXTURE');
  // These are only fixed native engine-generated synthetic fixtures, never
  // a generic XML editing utility. Verify each unique substitution.
  function unique(xml,pattern){
   const rows=[...xml.matchAll(pattern)];
   if(rows.length!==1)throw Error('R2_UNEXPECTED_FIXTURE');
   return rows[0][0];
  }
  function section(xml,name){return unique(xml,new RegExp('<'+name+'\\b[^>]*>[\\s\\S]*?<\\/'+name+'>','g'));}
  function change(text,from,to){
   if(text.split(from).length!==2)throw Error('R2_UNEXPECTED_FIXTURE');
   return text.replace(from,to);
  }
  function retag(set,name,id){
   const tag=unique(set,new RegExp('<'+name+'\\b[^>]*>','g'));
   return change(set,tag,change(tag,'id="1"','id="'+id+'"'));
  }
  const spec1=section(first.xml,'Spec'),spec2=section(second.xml,'Spec');
  const skill1=section(first.xml,'SkillSet'),skill2=section(second.xml,'SkillSet');
  const item1=section(first.xml,'ItemSet'),item2=section(second.xml,'ItemSet');
  const amulet=[...item1.matchAll(/<Slot\b[^>]*>/g)].filter(m=>m[0].includes('name="Amulet"'));
  if(amulet.length!==1)throw Error('R2_UNEXPECTED_FIXTURE');
  const inactiveItem=change(item1,amulet[0][0],change(amulet[0][0],
   'itemId="'+first.declarations.equipped.Amulet+'"','itemId="0"'));
  let xml=change(second.xml,spec2,spec1+spec2);
  xml=change(xml,skill2,skill1+retag(skill2,'SkillSet',7));
  xml=change(xml,item2,inactiveItem+retag(item2,'ItemSet',9));
  xml=change(xml,'activeSpec="1"','activeSpec="2"');
  xml=change(xml,'activeSkillSet="1"','activeSkillSet="7"');
  xml=change(xml,'activeItemSet="1"','activeItemSet="9"');
  const bytes=Buffer.from(xml,'utf8'),expanded=decodeNativeDeclarations(encode(bytes),'code');
  const catalog={specCount:2,skillSetIds:[1,7],itemSetIds:[1,9]};
  if(!isDeepStrictEqual(expanded.expected,{...second.expected,activeSpec:2})||
   !isDeepStrictEqual(expanded.declarations,{...second.declarations,skillSet:7,itemSet:9,setCatalog:catalog}))
   throw Error('R2_UNEXPECTED_FIXTURE');
  await writeFile(join(work,'multi-set.xml'),bytes,{flag:'wx',mode:0o600});
  const result=await inspectManaged(encode(bytes),'code',{work,parentNamespace,outerUid});
  const expected=structuredClone(receipt.result.after);
  expected.sourceSha256=sha256(bytes);
  expected.observation.context.activeSpec.value=2;
  expected.observation.context.itemSet.value=9;
  expected.structure.activeSkillSet=7;
  expected.setCatalog=catalog;
  if(!isDeepStrictEqual(result,expected)||
   !(result.observation.stats.TotalDPS.value>receipt.result.baseline.observation.stats.TotalDPS.value))
   throw Error('R2_MUTATION_RELOAD_MISMATCH');
  console.log('POB2_MULTI_SET_ACTIVE_INSPECTION_PASS');
 }else if(fixture.startsWith('ascendancy')){
  const original=await readFile(join(work,'primary-ascendancy.xml'));
  const encode=bytes=>deflateSync(bytes).toString('base64url');
  const expected=await readFile(join(work,'primary-ascendancy-expected.txt'),'utf8');
  const baseline=decodeNativeDeclarations(encode(original),'code').declarations;
  if(baseline.primaryAscendancy!=='Witch1')throw Error('R2_UNEXPECTED_FIXTURE');
  let bytes=original;
  if(fixture!=='ascendancy'){
   // Keep the valid legacy numeric attribute, but declare a contradictory
   // modern ID. Both unknown and other-class IDs must be rejected even
   // when PoB's native fallback loads an otherwise valid build.
   const xml=original.toString('utf8'),attribute='ascendancyInternalId="Witch1"';
   if(xml.split(attribute).length!==2)throw Error('R2_UNEXPECTED_FIXTURE');
   const id=fixture==='ascendancy-cross'?'Ranger1':'UnknownAscendancy';
   bytes=Buffer.from(xml.replace(attribute,'ascendancyInternalId="'+id+'"'),'utf8');
   if(!isDeepStrictEqual(decodeNativeDeclarations(encode(bytes),'code').declarations,
    {...baseline,primaryAscendancy:id}))throw Error('R2_UNEXPECTED_FIXTURE');
   await writeFile(join(work,fixture+'.xml'),bytes,{flag:'wx',mode:0o600});
  }
  if(fixture==='ascendancy'){
   const result=await inspectManaged(encode(bytes),'code',{work,parentNamespace,outerUid});
   const verified=verifySyntheticObservation(bytes,readInspectionRecord(expected,'expected'),result.observation);
   verifySyntheticStructureValue(readStructureRecord(expected,'expected'),result.structure);
   if(result.sourceSha256!==verified.sourceSha256||result.observation.context.primaryAscendancy.value!=='Witch1'||
    result.structure.tree.counts.ascendancy!==1||result.structure.tree.counts.secondaryAscendancy!==0||
    result.declaredActiveStructure!=='VERIFIED_NATIVE_ACTIVE_SUBSET')throw Error('R2_UNEXPECTED_FIXTURE');
  }else{
   let error;
   try{await inspectManaged(encode(bytes),'code',{work,parentNamespace,outerUid});}
   catch(e){error=e;}
   if(error?.message!=='POB2_IMPORT_STRUCTURE_MISMATCH'||error.component!=='TREE'){
    if(error)throw error;
    throw Error('R2_EXPECTED_REJECTION');
   }
  }
  console.log('POB2_PRIMARY_ASCENDANCY_PASS '+fixture);
 }else if(fixture.startsWith('reimport-')){
  const divergent=fixture==='reimport-divergent';
  const base=divergent?'sequence-rare':fixture.slice('reimport-'.length);
  const bytes=await readFile(join(work,'candidate-'+base+'.xml'));
  const receipt=JSON.parse(await readFile(join(work,'candidate-'+base+'-expected.json'),'utf8'));
  if(sha256(bytes)!==receipt.candidateSha256)throw Error('R2_MUTATION_RELOAD_MISMATCH');
  let loadedBytes=bytes;
  if(divergent){
   // Same core item identity and combat projection, changed native implicit.
   // It must be rejected even when the candidate SHA matches those bytes.
   const xml=bytes.toString('utf8'),line='Causes 30% increased Stun Buildup';
   if(xml.split(line).length!==2)throw Error('R2_UNEXPECTED_FIXTURE');
   loadedBytes=Buffer.from(xml.replace(line,'Causes 31% increased Stun Buildup'),'utf8');
   await writeFile(join(work,'candidate-divergent.xml'),loadedBytes,{flag:'wx',mode:0o600});
  }
  const reloaded=await inspectCandidateManaged(deflateSync(loadedBytes).toString('base64url'),'code',
   {work,parentNamespace,outerUid});
  if(divergent){
   const {sourceSha256:beforeSha,...expected}=receipt.result.after;
   const {sourceSha256:loadedSha,...observed}=reloaded.result;
   if(beforeSha===loadedSha||loadedSha!==sha256(loadedBytes)||!isDeepStrictEqual(expected,observed)||
    receipt.evidenceSha256===reloaded.evidenceSha256)throw Error('R2_MUTATION_RELOAD_MISMATCH');
   let refused=false;
   try{verifyCandidateReimport({...receipt,candidateSha256:loadedSha},reloaded.result,reloaded.evidenceSha256);}
   catch(e){refused=e.message==='POB2_CANDIDATE_REIMPORT_MISMATCH';}
   if(!refused)throw Error('R2_EXPECTED_REJECTION');
  }else{
   const proof=verifyCandidateReimport(receipt,reloaded.result,reloaded.evidenceSha256);
   if(proof.independentReimport!=='VERIFIED_SYNTHETIC_LINUX_SUBSET'||
    proof.candidatePersistence!=='NOT_PERFORMED')throw Error('R2_MUTATION_RELOAD_MISMATCH');
  }
  console.log('POB2_SYNTHETIC_CANDIDATE_REIMPORT_PASS '+fixture);
 }else if(fixture==='sequence-weapon'||fixture==='sequence-rare'){
  const rare=fixture==='sequence-rare';
  const baseline=JSON.parse(await readFile(join(work,'compare-weak-result.json'),'utf8'));
  const strong=JSON.parse(await readFile(join(work,'compare-strong-result.json'),'utf8'));
  const bytes=await readFile(join(work,'compare-weak.xml'));
  const old=baseline.structure.equipped.find(e=>e.slot==='Weapon 1');
  const group=baseline.structure.skillGroups.find(g=>g.index===baseline.observation.context.mainGroup.value);
  const gem=group?.gems.find(g=>g.effectId==='LeapSlamPlayer'&&g.level===1&&g.enabled===true&&g.origin==='GEM');
  if(old?.base!=='Felled Greatclub'||baseline.inventory.length!==1||!gem)
   throw Error('R2_UNEXPECTED_FIXTURE');
  const normal={type:'add_equip_weapon',slot:'Weapon 1',expectedItemId:old.itemId,
    baseName:'Oak Greathammer',quality:20,implicitRoll:30};
  const weaponOp=rare?{...normal,type:'add_equip_rare_weapon',itemLevel:20,
   prefix:{modId:'LocalIncreasedPhysicalDamagePercent2',value:57},
   suffix:{modId:'LocalIncreasedAttackSpeed2',value:9}}:normal;
  const operations=[weaponOp,
   {type:'set_gem_level',groupIndex:group.index,gemIndex:gem.index,effectId:gem.effectId,expectedLevel:1,level:2}];
  const captured=await captureSequenceManaged(deflateSync(bytes).toString('base64url'),'code',
   {work,parentNamespace,outerUid},operations);
  const {result}=captured;
  if(result.status!=='APPLIED'||!isDeepStrictEqual(result.baseline,baseline)||
   !isDeepStrictEqual(result.steps.map(s=>s.operation),operations)||
   result.candidatePersistence!=='NOT_PERFORMED'||result.steps.length!==2||
   result.comparison.context.status!=='OBSERVED_CONTEXT_MATCH_PARTIAL')
   throw Error('R2_MUTATION_RELOAD_MISMATCH');
  const weapon=result.steps[0].comparison,skill=result.steps[1].comparison;
  if(weapon.context.status!=='OBSERVED_CONTEXT_MATCH_PARTIAL'||
   skill.context.status!=='OBSERVED_CONTEXT_MATCH_PARTIAL'||
   (!rare&&!isDeepStrictEqual(Object.fromEntries(Object.entries(weapon.stats).map(([k,v])=>[k,v.after])),strong.observation.stats))||
   !(weapon.stats.TotalDPS.absolute>0)||!(skill.stats.TotalDPS.absolute>0)||!(skill.stats.ManaCost.absolute>0)||
   (!rare&&(!isDeepStrictEqual(result.after.inventory,strong.inventory)||
   !isDeepStrictEqual(result.after.structure.equipped,strong.structure.equipped)))||
   result.comparison.stats.Life.absolute!==0||result.comparison.structure.nodes.length!==0||
   result.comparison.structure.skillGroups.length!==1||result.comparison.structure.equipment.length!==1)
   throw Error('R2_ITEM_READBACK');
  if(rare){
   const proof=result.steps[0].weaponAffixes;
   const item=result.after.structure.equipped.find(e=>e.slot==='Weapon 1');
   if(!proof||proof.requiredLevel!==8||proof.physicalMin!==30||proof.physicalMax!==57||proof.attackRate!==1.09||
    item?.itemId!==proof.itemId||item.rarity!=='RARE'||
    !(weapon.stats.TotalDPS.after.value>strong.observation.stats.TotalDPS.value)||
    result.steps[1].weaponAffixes!==undefined)
    throw Error('R2_ITEM_READBACK');
  }
  await recordCandidate(captured);
  console.log('POB2_MANAGED_SEQUENCE_PASS '+fixture);
 }else if(fixture.startsWith('sequence-')){
  const bytes=await readFile(join(work,'r2-synthetic.xml'));
  const code=deflateSync(bytes).toString('base64url');
  const expected=await readFile(join(work,'out1'),'utf8');
  const allocate={type:'allocate_passive',nodeId:18845};
  const refund={type:'refund_passive',nodeId:18845};
  const gem={type:'set_gem_level',groupIndex:1,gemIndex:1,effectId:'SparkPlayer',expectedLevel:2,level:3};
  const operations=fixture==='sequence-refuse'?[allocate,{...gem,level:20},refund]:
   fixture==='sequence-restore'?[allocate,gem,refund,{...gem,expectedLevel:3,level:2}]:[allocate,gem];
  const captured=fixture==='sequence-restore'?null:
   await captureSequenceManaged(code,'code',{work,parentNamespace,outerUid},operations);
  const result=captured?captured.result:await sequenceManaged(code,'code',{work,parentNamespace,outerUid},operations);
  const verified=verifySyntheticObservation(bytes,readInspectionRecord(expected,'expected'),result.baseline.observation);
  verifySyntheticStructureValue(readStructureRecord(expected,'expected'),result.baseline.structure);
  if(result.baseline.sourceSha256!==verified.sourceSha256||result.candidatePersistence!=='NOT_PERFORMED')
   throw Error('R2_MUTATION_RELOAD_MISMATCH');
  if(fixture==='sequence-refuse'){
   if(result.status!=='REJECTED'||result.failedStep!==2||result.reason!=='R2_GEM_REQUIREMENT'||
    result.appliedStepsBeforeRefusal!==1||result.steps.length!==0||result.after!==null||result.comparison!==null||
    captured?.candidate!==null)
    throw Error('R2_EXPECTED_REJECTION');
  }else{
   if(result.status!=='APPLIED'||result.steps.length!==operations.length||
    result.comparison.context.status!=='OBSERVED_CONTEXT_MATCH_PARTIAL'||
    !isDeepStrictEqual(result.steps.map(s=>s.operation),operations)||
    !(result.steps[0].comparison.stats.TotalDPS.absolute>0)||
    !(result.steps[1].comparison.stats.TotalDPS.absolute>0)||
    !(result.steps[1].comparison.stats.ManaCost.absolute>0))
    throw Error('R2_MUTATION_RELOAD_MISMATCH');
   if(fixture==='sequence-restore'){
    if(!isDeepStrictEqual(result.baseline,result.after)||
     !(result.steps[2].comparison.stats.TotalDPS.absolute<0)||
     !(result.steps[3].comparison.stats.TotalDPS.absolute<0))throw Error('R2_MUTATION_RELOAD_MISMATCH');
   }else if(!(result.comparison.stats.TotalDPS.absolute>0)||result.comparison.stats.Life.absolute!==0||
    result.comparison.structure.nodes.length!==1||result.comparison.structure.nodes[0].key!==18845||
    result.comparison.structure.skillGroups.length!==1||result.comparison.structure.equipment.length!==0)
    throw Error('R2_MUTATION_RELOAD_MISMATCH');
  }
  if(fixture==='sequence-apply')await recordCandidate(captured);
  console.log('POB2_MANAGED_SEQUENCE_PASS '+fixture);
 }else if(fixture.startsWith('rare-weapon')){
  const baseline=JSON.parse(await readFile(join(work,'compare-weak-result.json'),'utf8'));
  const strong=JSON.parse(await readFile(join(work,'compare-strong-result.json'),'utf8'));
  const bytes=await readFile(join(work,'compare-weak.xml'));
  const old=baseline.structure.equipped.find(e=>e.slot==='Weapon 1');
  if(old?.base!=='Felled Greatclub'||baseline.inventory.length!==1)throw Error('R2_UNEXPECTED_FIXTURE');
  const operation={type:'add_equip_rare_weapon',slot:'Weapon 1',expectedItemId:old.itemId,
   baseName:'Oak Greathammer',quality:20,implicitRoll:30,itemLevel:fixture==='rare-weapon-ilvl'?7:20,
   prefix:{modId:'LocalIncreasedPhysicalDamagePercent2',value:fixture==='rare-weapon-roll'?65:57},
   suffix:{modId:'LocalIncreasedAttackSpeed2',value:9}};
  const result=await experimentManaged(deflateSync(bytes).toString('base64url'),'code',
   {work,parentNamespace,outerUid},operation);
  if(!isDeepStrictEqual(result.before,baseline)||result.candidatePersistence!=='NOT_PERFORMED')
   throw Error('R2_MUTATION_RELOAD_MISMATCH');
  if(fixture==='rare-weapon'){
   const c=result.comparison,proof=result.weaponAffixes;
   const val=(observation,name)=>observation.stats[name].status==='OBSERVED'?observation.stats[name].value:null;
   if(result.status!=='APPLIED'||result.reason!==null||c.context.status!=='OBSERVED_CONTEXT_MATCH_PARTIAL'||
    !proof||proof.requiredLevel!==8||proof.physicalMin!==30||proof.physicalMax!==57||proof.attackRate!==1.09||
    !(c.stats.TotalDPS.absolute>0)||!(c.stats.AverageDamage.absolute>0)||
    !(val(result.after.observation,'TotalDPS')>val(strong.observation,'TotalDPS'))||
    !(val(result.after.observation,'AverageDamage')>val(strong.observation,'AverageDamage'))||
    !(val(result.after.observation,'Speed')>val(strong.observation,'Speed'))||
    c.stats.Life.absolute!==0||c.stats.ManaCost.absolute!==0||
    c.structure.nodes.length!==0||c.structure.skillGroups.length!==0||
    c.structure.equipment.length!==1||c.structure.equipment[0].key!=='Weapon 1'||
    c.structure.equipment[0].after?.rarity!=='RARE')throw Error('R2_ITEM_READBACK');
  }else if(result.status!=='REJECTED'||result.reason!=='R2_ITEM_AFFIX'||
    result.weaponAffixes!==null||!isDeepStrictEqual(result.before,result.after))throw Error('R2_EXPECTED_REJECTION');
  console.log('POB2_MANAGED_RARE_WEAPON_PASS '+fixture);
 }else if(fixture.startsWith('new-weapon')){
  const baseline=JSON.parse(await readFile(join(work,'compare-weak-result.json'),'utf8'));
  const strong=JSON.parse(await readFile(join(work,'compare-strong-result.json'),'utf8'));
  const bytes=await readFile(join(work,'compare-weak.xml'));
  const old=baseline.structure.equipped.find(e=>e.slot==='Weapon 1');
  if(old?.base!=='Felled Greatclub'||baseline.inventory.length!==1)throw Error('R2_UNEXPECTED_FIXTURE');
  const operation={type:'add_equip_weapon',slot:'Weapon 1',expectedItemId:old.itemId,
   baseName:fixture==='new-weapon-requirement'?'Temple Maul':'Oak Greathammer',
   quality:20,implicitRoll:fixture==='new-weapon-requirement'?null:fixture==='new-weapon-roll'?41:30};
  const result=await experimentManaged(deflateSync(bytes).toString('base64url'),'code',
   {work,parentNamespace,outerUid},operation);
  if(!isDeepStrictEqual(result.before,baseline)||result.candidatePersistence!=='NOT_PERFORMED')
   throw Error('R2_MUTATION_RELOAD_MISMATCH');
  if(fixture==='new-weapon'){
   const c=result.comparison;
   if(result.status!=='APPLIED'||result.reason!==null||c.context.status!=='OBSERVED_CONTEXT_MATCH_PARTIAL'||
    !isDeepStrictEqual(result.after.observation,strong.observation)||
    !isDeepStrictEqual(result.after.structure,strong.structure)||
    !isDeepStrictEqual(result.after.inventory,strong.inventory)||
    !(c.stats.TotalDPS.absolute>0)||!(c.stats.AverageDamage.absolute>0)||
    c.stats.Life.absolute!==0||c.stats.ManaCost.absolute!==0||
    c.structure.nodes.length!==0||c.structure.skillGroups.length!==0||
    c.structure.equipment.length!==1||c.structure.equipment[0].key!=='Weapon 1')
    throw Error('R2_ITEM_READBACK');
  }else if(result.status!=='REJECTED'||result.reason!==(fixture==='new-weapon-roll'?'R2_ITEM_IMPLICIT':'R2_ITEM_REQUIREMENT')||
    !isDeepStrictEqual(result.before,result.after))throw Error('R2_EXPECTED_REJECTION');
  console.log('POB2_MANAGED_NEW_WEAPON_PASS '+fixture);
 }else if(fixture.startsWith('equipment-')){
  const baseline=JSON.parse(await readFile(join(work,'compare-strong-result.json'),'utf8'));
  const weak=JSON.parse(await readFile(join(work,'compare-weak-result.json'),'utf8'));
  const source=await readFile(join(work,'compare-strong.xml'),'utf8');
  const encode=x=>deflateSync(x).toString('base64url');
  const original=decodeNativeDeclarations(encode(source),'code').declarations;
  const old=baseline.structure.equipped.find(e=>e.slot==='Weapon 1');
  const weaker=baseline.inventory.find(e=>e.base==='Felled Greatclub');
  if(old?.base!=='Oak Greathammer'||!weaker||old.itemId===weaker.itemId)
   throw Error('R2_UNEXPECTED_FIXTURE');
  let xml=source,itemId=weaker.itemId;
  if(fixture==='equipment-illegal'){
   itemId=2147483647;
   if(original.inventory.includes(itemId)||[...source.matchAll(/<Items\b[^>]*>/g)].length!==1)
    throw Error('R2_UNEXPECTED_FIXTURE');
   xml=source.replace(/<Items\b[^>]*>/,tag=>tag+'\n<Item id="'+itemId+'">\nRarity: NORMAL\nTemple Maul\nQuality: 20\nLevelReq: 28\nImplicits: 0\n</Item>\n');
   const expected=structuredClone(original);expected.inventory.push(itemId);
   if(!isDeepStrictEqual(decodeNativeDeclarations(encode(xml),'code').declarations,expected))
    throw Error('R2_UNEXPECTED_FIXTURE');
   await writeFile(join(work,'equipment-illegal.xml'),xml,{flag:'wx',mode:0o600});
  }
  const operation={type:'equip_inventory_item',slot:'Weapon 1',expectedItemId:old.itemId,itemId};
  const result=await experimentManaged(encode(xml),'code',{work,parentNamespace,outerUid},operation);
  if(!isDeepStrictEqual(result.before.observation,baseline.observation)||
   !isDeepStrictEqual(result.before.structure,baseline.structure)||result.candidatePersistence!=='NOT_PERFORMED')
   throw Error('R2_MUTATION_RELOAD_MISMATCH');
  if(fixture==='equipment-illegal'){
   if(result.status!=='REJECTED'||result.reason!=='R2_ITEM_REQUIREMENT'||
    !isDeepStrictEqual(result.before,result.after)||
    result.before.inventory.find(e=>e.itemId===itemId)?.base!=='Temple Maul')
    throw Error('R2_EXPECTED_REJECTION');
  }else{
   const c=result.comparison;
   if(result.status!=='APPLIED'||c.context.status!=='OBSERVED_CONTEXT_MATCH_PARTIAL'||
    !isDeepStrictEqual(result.before,baseline)||
    !isDeepStrictEqual(result.after.observation,weak.observation)||
    !(c.stats.TotalDPS.absolute<0)||!(c.stats.AverageDamage.absolute<0)||
    c.structure.nodes.length!==0||c.structure.skillGroups.length!==0||
    c.structure.equipment.length!==1||c.structure.equipment[0].key!=='Weapon 1'||
    c.structure.equipment[0].after?.base!=='Felled Greatclub')throw Error('R2_ITEM_READBACK');
  }
  console.log('POB2_MANAGED_EQUIPMENT_EXPERIMENT_PASS '+fixture);
 }else if(fixture.startsWith('passive-')){
  const bytes=await readFile(join(work,'r2-synthetic.xml'));
  const code=deflateSync(bytes).toString('base64url');
  const expected=await readFile(join(work,'out1'),'utf8');
  const allocate=fixture==='passive-allocate';
  const refused=fixture==='passive-refuse';
  const operation={type:allocate?'allocate_passive':'refund_passive',nodeId:allocate?18845:refused?54447:4739};
  const result=await experimentManaged(code,'code',{work,parentNamespace,outerUid},operation);
  const verified=verifySyntheticObservation(bytes,readInspectionRecord(expected,'expected'),result.before.observation);
  verifySyntheticStructureValue(readStructureRecord(expected,'expected'),result.before.structure);
  if(result.before.sourceSha256!==verified.sourceSha256||result.candidatePersistence!=='NOT_PERFORMED')
   throw Error('R2_MUTATION_RELOAD_MISMATCH');
  if(refused){
   if(result.status!=='REJECTED'||result.reason!=='R2_PASSIVE_DEPENDENTS'||
    !isDeepStrictEqual(result.before,result.after))throw Error('R2_EXPECTED_REJECTION');
  }else{
   const c=result.comparison;
   if(result.status!=='APPLIED'||result.reason!==null||c.context.status!=='OBSERVED_CONTEXT_MATCH_PARTIAL'||
    !(allocate?c.stats.TotalDPS.absolute>0:c.stats.TotalDPS.absolute<0)||
    c.stats.Life.absolute!==0||c.stats.ManaCost.absolute!==0||
    c.structure.nodes.length!==1||c.structure.nodes[0].key!==operation.nodeId||
    c.structure.skillGroups.length!==0||c.structure.equipment.length!==0)
    throw Error('SMOKE_REPEAT_MISMATCH');
  }
  console.log('POB2_MANAGED_PASSIVE_EXPERIMENT_PASS '+fixture);
 }else if(fixture.startsWith('gem-')){
  const bytes=await readFile(join(work,'r2-synthetic.xml'));
  const code=deflateSync(bytes).toString('base64url');
  const expected=await readFile(join(work,'out1'),'utf8');
  const operation={type:'set_gem_level',groupIndex:1,gemIndex:1,effectId:'SparkPlayer',
   expectedLevel:2,level:fixture==='gem-level'?3:20};
  const result=await experimentManaged(code,'code',{work,parentNamespace,outerUid},operation);
  const verified=verifySyntheticObservation(bytes,readInspectionRecord(expected,'expected'),result.before.observation);
  verifySyntheticStructureValue(readStructureRecord(expected,'expected'),result.before.structure);
  if(result.before.sourceSha256!==verified.sourceSha256||result.candidatePersistence!=='NOT_PERFORMED')
   throw Error('R2_MUTATION_RELOAD_MISMATCH');
  if(fixture==='gem-level'){
   const c=result.comparison;
   if(result.status!=='APPLIED'||result.reason!==null||c.context.status!=='OBSERVED_CONTEXT_MATCH_PARTIAL'||
    !(c.stats.TotalDPS.absolute>0)||!(c.stats.ManaCost.absolute>0)||
    c.stats.Life.absolute!==0||c.structure.nodes.length!==0||c.structure.equipment.length!==0||
    c.structure.skillGroups.length!==1)throw Error('R2_GEM_READBACK');
  }else if(result.status!=='REJECTED'||result.reason!=='R2_GEM_REQUIREMENT'||
    !isDeepStrictEqual(result.before,result.after))throw Error('R2_EXPECTED_REJECTION');
  console.log('POB2_MANAGED_GEM_EXPERIMENT_PASS '+fixture);
 }else if(fixture.startsWith('bad-')){
  const original=await readFile(join(work,'r2-synthetic.xml'),'utf8');
  const negative=makeNativeNegative(original,fixture);
  await writeFile(join(work,fixture+'-synthetic.xml'),negative.xml,{flag:'wx',mode:0o600});
  let error;
  try{await inspectManaged(deflateSync(negative.xml).toString('base64url'),'code',{work,parentNamespace,outerUid});}
  catch(e){error=e;}
  // A preflight refusal, loader crash, timeout or unrelated mismatch is not
  // evidence that the actual post-load declaration check caught the change.
  if(error?.message!=='POB2_IMPORT_STRUCTURE_MISMATCH'||error.component!==negative.component){
   if(error)throw error;
   throw Error('R2_EXPECTED_REJECTION');
  }
  console.log('POB2_NATIVE_NEGATIVE_PASS '+fixture);
 }else{
 const bytes=await readFile(join(work,fixture==='r2'?'r2-synthetic.xml':'compare-'+fixture+'.xml'));
 const expected=await readFile(join(work,fixture==='r2'?'out1':'compare-'+fixture+'-expected.txt'),'utf8');
 const code=deflateSync(bytes).toString('base64url');
 const result=await inspectManaged(code,'code',{work,parentNamespace,outerUid});
 let verified;
 try{verified=verifySyntheticObservation(bytes,readInspectionRecord(expected,'expected'),result.observation);}
 catch(e){if(e?.message==='SMOKE_REPEAT_MISMATCH')throw Error('R2_MUTATION_RELOAD_MISMATCH');throw e;}
 if(result.sourceSha256!==verified.sourceSha256||result.declaredActiveStructure!=='VERIFIED_NATIVE_ACTIVE_SUBSET')
  throw Error('SMOKE_REPEAT_MISMATCH');
 const expectedStructure=readStructureRecord(expected,'expected');
 if(fixture==='r2')verifySyntheticStructureValue(expectedStructure,result.structure);
 else{
  if(!isDeepStrictEqual(expectedStructure.skillGroups,result.structure.skillGroups))throw Error('R2_GEM_READBACK');
  if(!isDeepStrictEqual(expectedStructure.equipped,result.structure.equipped))throw Error('R2_ITEM_READBACK');
  if(!isDeepStrictEqual(expectedStructure,result.structure))throw Error('SMOKE_REPEAT_MISMATCH');
  const slot=result.structure.equipped.find(e=>e.slot==='Weapon 1');
  if(slot?.base!==(fixture==='weak'?'Felled Greatclub':'Oak Greathammer'))throw Error('R2_ITEM_READBACK');
  if(!result.structure.skillGroups.some(g=>g.gems.some(x=>x.name==='Leap Slam'&&x.level===1&&x.enabled===true)))
   throw Error('R2_GEM_READBACK');
 }
 // A repeated invocation cannot overwrite the already staged input.
 let refused=false;
 try{await inspectManaged(code,'code',{work,parentNamespace,outerUid});}
 catch(e){refused=e.message==='INSPECT_SOURCE_UNSAFE';}
 if(!refused)throw Error('R2_EXPECTED_REJECTION');
 if(fixture!=='r2')await writeFile(join(work,'compare-'+fixture+'-result.json'),JSON.stringify(result),{flag:'wx',mode:0o600});
 console.log('POB2_MANAGED_INSPECTION_PASS');
 }
}catch(e){
 // Never emit raw child output, paths, exception stack or supplied XML.
 if(['ENGINE_PHASE_BOOTSTRAP','ENGINE_PHASE_IMPORT','ENGINE_PHASE_EVIDENCE'].includes(e?.phase))
  console.error('POB_CI_PHASE '+e.phase);
 // Existing dispatcher recognizes exact R2 assertion tokens with ': ' prefix.
 const componentCode={TREE:'R2_UNEXPECTED_FIXTURE',GEM:'R2_GEM_READBACK',ITEM:'R2_ITEM_READBACK',SELECTION:'R2_MUTATION_RELOAD_MISMATCH'};
 const code=['POB2_CANDIDATE_INVALID','POB2_CANDIDATE_REIMPORT_MISMATCH'].includes(e?.message)?
  'R2_MUTATION_RELOAD_MISMATCH':e?.message==='INSPECT_ENGINE_FAILED'&&safeCodes.has(e?.diagnostic)?e.diagnostic:
  ['POB2_NATIVE_STRUCTURE_UNSUPPORTED','POB2_IMPORT_STRUCTURE_MISMATCH'].includes(e?.message)?
  (Object.hasOwn(componentCode,e.component)?componentCode[e.component]:'R2_MUTATION_RELOAD_MISMATCH'):
  safeCodes.has(e?.message)?e.message:'BUILD_NOT_READY: INSPECT_FAILED';
 console.error('CI assertion: '+code);
 process.exitCode=1;
}
