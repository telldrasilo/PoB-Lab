// SPDX-License-Identifier: GPL-3.0-only
// Isolated source candidate, not an operational profile or native admission.
import {decodePob2ImportForIdentity,validateDecodedPob2XmlForIdentity} from './import-build.mjs';

export const MIGRATION_1_0_PROFILE=Object.freeze({
 id:'poe2-pob2-0250-tree-10',game:'poe2',requestedPatch:'1.0',
 gamePatch:'UNVERIFIED',engineVersion:'0.25.0',targetVersion:'0_1',
 treeVersion:'1_0',treeVersions:Object.freeze(['1_0']),
 pins:Object.freeze({
  pob:'9a094f80853e72e5ca4a71530363dd5ea478dcb0',
  jit:'2460b3ff93a1c955de3d62cfc825de7d68dc272e',
  utf:'1bb70d45208d4033dcc75efee968be70534dd3ab'
 }),
 sourceBlobs:Object.freeze({
  manifest:'2aaf66be1702dd48bba21aa508772c88acaf2d96',
  versions:'0faeb83f46a28c6bbc0f22105c830185f39b324e',
  gems:'f2925b484fc0718fc95f4ee1286f0391265cbd26',
  tree:'e017653445be7d95466cef59dd8651340ea35e58'
 }),
 classIds:Object.freeze({Witch:1,Ranger:2,Duelist:3,Shadow:4,Warrior:6,Sorceress:7,
  Huntress:8,Mercenary:9,Monk:10,Druid:11}),
 maxWeaponSets:3,scope:'SOURCE_CANDIDATE',native:'NOT_RUN',gui:'NOT_RUN',live:'NOT_RUN'
});

const slots=Object.freeze(['Weapon 1','Weapon 2','Weapon 1 Swap','Weapon 2 Swap',
 'Weapon 1 Set 3','Weapon 2 Set 3']);
// Only fixed, public reasons may cross the native worker or the MCP boundary.
const nativeReasons=new Set(('ARGUMENT DESIGN DESIGN_CLASS DESIGN_GEM DESIGN_PASSIVES DESIGN_READBACK DESIGN_WEAPON '+
 'ENGINE GEM_IDENTITY GEM_LEVEL GEM_READBACK GEM_REQUIREMENTS IMPORT LOSSY_IMPORT PROFILE META_TRIGGER_UNSUPPORTED MINION_READBACK MINION_UNSUPPORTED '+
 'SUPPORT_UNSUPPORTED SUPPORT_IDENTITY SUPPORT_MISSING SUPPORT_NO_CHANGE SUPPORT_READBACK SUPPORT_BUDGET_UNSUPPORTED SUPPORT_REQUIREMENTS SUPPORT_NOT_APPLIED UNPARSED_ITEM_MOD '+
 'REMOVED_GROUP_UNSUPPORTED SAVE SELECTED_GROUP THIRD_SET_UNSUPPORTED WEAPON_READBACK XML').split(' '));
for(const section of ['BUILD','TREE','SPEC','ITEMS','ITEMSET','SKILLS','SKILLSET','CONFIG','CONFIGSET']){
 nativeReasons.add('MISSING_'+section);
 nativeReasons.add('MULTIPLE_'+section);
}
export const validMigrationNativeReason=code=>typeof code==='string'&&code.startsWith('MIGRATION_')&&
 nativeReasons.has(code.slice('MIGRATION_'.length));
const adapterReasons=new Set(('ARGUMENT ASCENDANCY BASELINE_REPEAT BUSY CONFIG_SET DESIGN_IDENTITY DESIGN_READBACK '+
 'DESIGN_REPLY EXECUTOR EXPORT GEM_IDENTITY IDENTITY INCOMPARABLE ITEM MAIN_SKILL_UNSUPPORTED METRICS MIXED_PROFILE '+
 'QUARANTINED REIMPORT REPLY SELECTION SOURCE_SIZE').split(' '));
export function publicMigrationFailure(code){
 return code==='POB2_0250_DECLARATION_UNSUPPORTED'||(typeof code==='string'&&code.startsWith('POB2_MIGRATION_')&&
  (validMigrationNativeReason(code.slice(5))||adapterReasons.has(code.slice('POB2_MIGRATION_'.length))));
}
const fail=()=>{throw Error('POB2_0250_DECLARATION_UNSUPPORTED');};
const insist=value=>{if(!value)fail();};
function integer(value,min,max){
 insist(typeof value==='string'&&/^(?:0|[1-9]\d*)$/.test(value));
 const n=Number(value);insist(Number.isSafeInteger(n)&&n>=min&&n<=max);return n;
}
const id=value=>integer(value,1,2147483647);
function flag(value){insist(value==='true'||value==='false');return value==='true';}
function weaponSet(attrs){
 insist(attrs.useSecondWeaponSet===undefined);
 return integer(attrs.weaponSet,1,3);
}
function nodeIds(value){
 insist(typeof value==='string');
 const parts=value===''?[]:value.split(',');
 insist(parts.length<=4096);
 const nodes=parts.map(id);insist(new Set(nodes).size===nodes.length);return nodes;
}

// Independent weapon-set declaration projection, NOT complete XML admission,
// effective skill selection, unlock proof, build legality, or calculation.
// Legacy/mixed formats and removed groups are deliberately outside this subset.
export function decodeMigrationDeclarations(input,format,knight=false){
 return projectMigrationDeclarations(visit=>decodePob2ImportForIdentity(input,format,MIGRATION_1_0_PROFILE,visit),knight);
}
// Already decoded XML only, under the separately bounded internal trial wire.
export function decodeMigrationXmlDeclarations(xml,knight=false){
 return projectMigrationDeclarations(visit=>validateDecodedPob2XmlForIdentity(xml,MIGRATION_1_0_PROFILE,visit),knight);
}
function projectMigrationDeclarations(decode,knight){
 let mainGroup=null,activeItemSet=null,activeSkillSet=null,selectedWeaponSet=null;
 let spec=null,itemSet=null,skillSet=null,totalNodes=0,totalGroups=0,totalSlots=0;
 const specs=[],items=new Map(),skills=new Map(),inventory=new Set();
 function visit(stack,name,a){
  const path=stack.join('/');
  if(path==='PathOfBuilding2'){
   if(name==='Build'){
    insist(a.mainSkillIndex===undefined);
    mainGroup=integer(a.mainSocketGroup,1,128);
   }else if(name==='Items'){
    insist(activeItemSet===null);
    activeItemSet=id(a.activeItemSet);selectedWeaponSet=weaponSet(a);
   }else if(name==='Skills'){
    activeSkillSet=id(a.activeSkillSet);
   }
  }else if(path==='PathOfBuilding2/Tree'&&name==='Spec'){
   insist(specs.length<30);
   const nodes=nodeIds(a.nodes);
   totalNodes+=nodes.length;insist(totalNodes<=16384);
   spec={nodes:new Set(nodes),modes:new Map(),sections:new Set()};
   specs.push(spec);
  }else if(path==='PathOfBuilding2/Tree/Spec'&&name.startsWith('WeaponSet')){
   insist(spec&&/^WeaponSet[123]$/.test(name)&&!spec.sections.has(name));
   spec.sections.add(name);
   const mode=Number(name.at(-1));
   for(const n of nodeIds(a.nodes)){
    insist(spec.nodes.has(n)&&!spec.modes.has(n));spec.modes.set(n,mode);
   }
  }else if(path==='PathOfBuilding2/Items'){
   if(name==='Item'){
    const n=id(a.id);insist(inventory.size<4096&&!inventory.has(n));inventory.add(n);
   }else if(name==='ItemSet'){
    const n=id(a.id);insist(items.size<30&&!items.has(n));
    itemSet={id:n,weaponSet:weaponSet(a),slots:new Map(),seen:new Set()};items.set(n,itemSet);
   }else if(name==='Slot')fail();
  }else if(path==='PathOfBuilding2/Items/ItemSet'&&name==='Slot'){
   insist(itemSet&&typeof a.name==='string'&&!itemSet.seen.has(a.name)&&
    itemSet.seen.size<4096&&++totalSlots<=16384);
   itemSet.seen.add(a.name);
   if(slots.includes(a.name))itemSet.slots.set(a.name,integer(a.itemId,0,2147483647));
   else if(/^Weapon \d+(?: Swap| Set \d+)?$/.test(a.name))fail();
  }else if(path==='PathOfBuilding2/Skills'){
   if(name==='Skill')fail();
   if(name==='SkillSet'){
    const n=id(a.id);insist(skills.size<30&&!skills.has(n));
    skillSet={id:n,groups:[]};skills.set(n,skillSet);
   }
  }else if(path==='PathOfBuilding2/Skills/SkillSet'&&name==='Skill'){
   insist(skillSet&&skillSet.groups.length<128&&++totalGroups<=512&&
    a.active===undefined&&a.removed===undefined&&a.removedSource===undefined&&
    a.removedSlot===undefined&&a.removedSkillId===undefined);
   skillSet.groups.push({enabled:flag(a.enabled),sets:[flag(a.set1),flag(a.set2),flag(a.set3)],
    sourceProvided:a.source!==undefined});
  }
 }
 const decoded=decode(visit);
 insist(items.has(activeItemSet)&&items.get(activeItemSet).weaponSet===selectedWeaponSet);
 insist(skills.has(activeSkillSet)&&skills.get(activeSkillSet).groups[mainGroup-1]);
 // ItemsTab.Load preserves stale slot IDs in inactive sets. Never resolve
 // them to a different item or allow activation of a dangling reference.
 let staleInactiveWeapons=false;
 for(const s of items.values())for(const n of s.slots.values()){
  if(n===0||inventory.has(n))continue;
  insist(knight&&s.id!==activeItemSet);
  staleInactiveWeapons=true;
 }
 const itemSets=[...items.values()].map(s=>({id:s.id,weaponSet:s.weaponSet,
  slots:Object.fromEntries(slots.map(slot=>[slot,s.slots.get(slot)??null]))}));
 const treeSpecs=specs.map(s=>({nodeCount:s.nodes.size,
  weaponNodes:[...s.modes].sort((a,b)=>a[0]-b[0])}));
 return {expected:decoded.expected,profileId:MIGRATION_1_0_PROFILE.id,
  scope:'WEAPON_SET_DECLARATIONS_ONLY',native:'NOT_RUN',thirdSetLegality:'NOT_VERIFIED',
  activeItemSet,activeSkillSet,mainGroup,selectedWeaponSet,staleInactiveWeapons,
  itemSets,treeSpecs,skillSets:[...skills.values()]};
}
