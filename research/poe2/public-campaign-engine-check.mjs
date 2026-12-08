// SPDX-License-Identifier: GPL-3.0-only
// Operator-only fixed public campaign qualification. Not an enrolled CI
// recipe, MCP tool, arbitrary-input endpoint, or owner-build reader.
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {isAbsolute,join} from 'node:path';
import {decodePob2Import} from './import-build.mjs';
import {decodeNativeDeclarations} from './native-declarations.mjs';
import {inspectManaged} from './managed-inspect.mjs';
import {verifyPublicCampaignRepeat} from './public-campaign-result.mjs';
const cases=[
 {key:'oracle25',blob:'1ddb2a47e86cd81f07fcabba8175210c93e1eb3e',codeSha:'e34be7180aee1292d686288c8c231c087b48a91342283eb22439b61458a266b8',level:25,className:'Druid',ascendancy:'Druid1',skill:'Bonestorm',mainGroup:2,nodes:35,attrs:8,groups:8,gems:20,items:13},
 {key:'mercenary41',blob:'02eae24559e1fb8c79783d61baaa20115943efba',codeSha:'71cbd46192f56a6d17fd1cb4eb816d6d63edc498580317310e07f51203c8c107',level:41,className:'Mercenary',ascendancy:'NONE',skill:'Twister',mainGroup:8,nodes:58,attrs:17,groups:16,gems:31,items:14}
];
const [work,parentNamespace,outerUidArg,key,...extra]=process.argv.slice(2);
const outerUid=Number(outerUidArg),fixture=cases.find(x=>x.key===key);
const sha256=x=>createHash('sha256').update(x).digest('hex');
const requireFixture=ok=>{if(!ok)throw Error('POB2_PUBLIC_FIXTURE_MISMATCH');};
const safeErrors=new Set(['POB2_PUBLIC_FIXTURE_MISMATCH','POB2_PUBLIC_REPEAT_MISMATCH',
 'POB2_NATIVE_STRUCTURE_UNSUPPORTED','POB2_IMPORT_STRUCTURE_MISMATCH','INVALID_POB2_IMPORT',
 'SMOKE_RECORD_INVALID','SMOKE_MARKER_COUNT','SMOKE_REPEAT_MISMATCH','SMOKE_OUTPUT_LIMIT',
 'R2_ITEM_READBACK','INSPECT_ISOLATION_REQUIRED','INSPECT_SOURCE_UNSAFE','INSPECT_SOURCE_CHANGED',
 'INSPECT_ENGINE_FAILED','INSPECT_SPAWN_FAILED','INSPECT_TIMEOUT','INSPECT_OUTPUT_LIMIT',
 'INSPECT_CLOSE_UNCONFIRMED','INSPECT_INVALID_UTF8','INSPECT_STREAM_FAILED']);
try{
 if(!work||!isAbsolute(work)||!/^net:\[\d+\]$/.test(parentNamespace??'')||
  !/^\d+$/.test(outerUidArg??'')||!Number.isSafeInteger(outerUid)||outerUid<1||extra.length||!fixture)
  throw Error('INSPECT_ISOLATION_REQUIRED');
 // Fixed tracked filenames, not caller paths. Check the original encyclopedia
 // Git blob and manifest SHA before giving a payload to the native engine.
 const path=new URL('./fixtures/public/'+fixture.key+'.pob.txt',import.meta.url);
 const bytes=await readFile(path);
 const code=bytes.toString('utf8');
 requireFixture(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex')===fixture.blob&&
  sha256(code.trim())===fixture.codeSha);
 const {expected,declarations:d,xml}=decodeNativeDeclarations(code,'code');
 requireFixture(expected.level===fixture.level&&expected.className===fixture.className&&
  expected.activeSpec===1&&expected.autoLevel===false&&expected.treeVersion==='0_5'&&
  d.primaryAscendancy===fixture.ascendancy&&d.mainGroup===fixture.mainGroup&&
  d.nodes.length===fixture.nodes&&d.attributeChoices.length===fixture.attrs&&
  d.groups.length===fixture.groups&&d.groups.reduce((n,g)=>n+g.gems.length,0)===fixture.gems&&
  d.inventory.length===fixture.items&&Object.keys(d.equipped).length===fixture.items);
 // ConfigTab can silently fall back to the first set. The two fixed samples
 // must explicitly declare one selected config, and its actual ID must match.
 let configCount=0,activeConfig;
 const configIds=[];
 const scenarioKeys=['conditionBeenHitRecently','conditionCritRecently','conditionEnemyBleeding',
  'conditionEnemyChilled','conditionEnemyIgnited','conditionEnemyCriticalWeakness','bannerPlanted','buffLifetap'];
 const flags=Object.fromEntries(scenarioKeys.map(k=>[k,null]));
 let enemyLevelInput=null,enemyLevelPlaceholder=null;
 decodePob2Import(code,'code',(stack,name,a)=>{
  if(stack.length===1&&stack[0]==='PathOfBuilding2'&&name==='Config'){
   configCount++;activeConfig=a.activeConfigSet;
  }
  if(stack.length===2&&stack[1]==='Config'&&name==='ConfigSet')configIds.push(a.id);
  if(stack.length===3&&stack[1]==='Config'&&stack[2]==='ConfigSet'){
   if(name==='Input'&&scenarioKeys.includes(a.name)){
    requireFixture(flags[a.name]===null&&['true','false'].includes(a.boolean));flags[a.name]=a.boolean==='true';
   }
   if((name==='Input'||name==='Placeholder')&&a.name==='enemyLevel'){
    requireFixture(/^(?:[1-9]|[1-9][0-9]|100)$/.test(a.number??''));
    if(name==='Input'){requireFixture(enemyLevelInput===null);enemyLevelInput=Number(a.number);}
    else{requireFixture(enemyLevelPlaceholder===null);enemyLevelPlaceholder=Number(a.number);}
   }
  }
 });
 requireFixture(configCount===1&&activeConfig==='1'&&configIds.length===1&&configIds[0]==='1'&&
  scenarioKeys.slice(0,5).every(k=>flags[k]===true)&&enemyLevelInput===null&&enemyLevelPlaceholder===82);
 const environment=trial=>({work:join(work,fixture.key+'-'+trial),parentNamespace,outerUid});
 const first=await inspectManaged(code,'code',environment('first'));
 const second=await inspectManaged(code,'code',environment('second'));
 const expectedBytes=Buffer.from(xml,'utf8');
 for(const trial of ['first','second']){
  requireFixture((await readFile(join(environment(trial).work,'inspect','src','pob2-inspect.xml'))).equals(expectedBytes));
 }
 requireFixture((await readFile(path)).equals(bytes));
 const result=verifyPublicCampaignRepeat({...fixture,sourceSha256:sha256(expectedBytes)},first,second);
 // These are serialized inputs, not evidence that the conditions apply in
 // combat, and a placeholder is not an explicit enemy-level override.
 console.log(JSON.stringify({...result,declaredScenario:{flags,enemyLevelInput,enemyLevelPlaceholder,effectiveParity:'NOT_ESTABLISHED'}}));
}catch(e){
 const component=['TREE','GEM','ITEM','SELECTION','DECLARATION','RECORD'].includes(e?.component)?e.component:null;
 const phase=['ENGINE_PHASE_BOOTSTRAP','ENGINE_PHASE_IMPORT','ENGINE_PHASE_EVIDENCE'].includes(e?.phase)?e.phase:null;
 console.error(JSON.stringify({fixture:fixture?.key??null,result:'FAIL',
  reason:safeErrors.has(e?.message)?e.message:'POB2_PUBLIC_CHECK_FAILED',component,phase}));
 process.exitCode=1;
}
