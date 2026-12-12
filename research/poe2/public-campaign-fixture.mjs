// SPDX-License-Identifier: GPL-3.0-only
// Exact fixed public campaign fixture preflight, shared by Linux and Windows.
import {createHash} from 'node:crypto';
import {decodePob2Import} from './import-build.mjs';
import {decodeNativeDeclarations} from './native-declarations.mjs';
const cases=[
 {key:'oracle25',blob:'1ddb2a47e86cd81f07fcabba8175210c93e1eb3e',codeSha:'e34be7180aee1292d686288c8c231c087b48a91342283eb22439b61458a266b8',level:25,className:'Druid',ascendancy:'Druid1',skill:'Bonestorm',mainGroup:2,nodes:35,attrs:8,groups:8,gems:20,items:13},
 {key:'mercenary41',blob:'02eae24559e1fb8c79783d61baaa20115943efba',codeSha:'71cbd46192f56a6d17fd1cb4eb816d6d63edc498580317310e07f51203c8c107',level:41,className:'Mercenary',ascendancy:'NONE',skill:'Twister',mainGroup:8,nodes:58,attrs:17,groups:16,gems:31,items:14}
];
export const CAMPAIGN_KEYS=Object.freeze(cases.map(x=>x.key));
const sha256=x=>createHash('sha256').update(x).digest('hex');
const requireFixture=ok=>{if(!ok)throw Error('POB2_PUBLIC_FIXTURE_MISMATCH');};
export function preparePublicCampaign(bytes,key){
 const fixture=cases.find(x=>x.key===key);
 requireFixture(fixture&&Buffer.isBuffer(bytes));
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

 return {code,xml,fixture:{...fixture,sourceSha256:sha256(Buffer.from(xml,'utf8'))},
  declaredScenario:{flags,enemyLevelInput,enemyLevelPlaceholder,effectiveParity:'NOT_ESTABLISHED'}};
}
