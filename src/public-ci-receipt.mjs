// SPDX-License-Identifier: GPL-3.0-only
// Fixed public campaign evidence only. No payload, path, shell or RPC forwarding.
export const PUBLIC_CAMPAIGN_RECIPE='linux-poe2-public-campaign';
export const PUBLIC_CAMPAIGN_MARKER='POB2_PUBLIC_CAMPAIGN_RECEIPT_V1';
export const PUBLIC_CAMPAIGN_PINS=Object.freeze({
 pob:'7d6f530cbdab20389ff8bc6ba97a37ac27f74e41',
 jit:'2460b3ff93a1c955de3d62cfc825de7d68dc272e',
 utf:'1bb70d45208d4033dcc75efee968be70534dd3ab'
});
export const PUBLIC_CAMPAIGN_FIXTURES=Object.freeze([
 Object.freeze({fixture:'oracle25',sourceSha256:'d168c9b2ea1ce80df3eb3e4ab6c9382727c3602531997680685ee2396e9a2d8f',className:'Druid',level:25,primaryAscendancy:'Druid1',skill:'Bonestorm'}),
 Object.freeze({fixture:'mercenary41',sourceSha256:'ee756d171ead41fdbf26a5e80806c3a6e10e490827b2f026932df9e0b8d38894',className:'Mercenary',level:41,primaryAscendancy:'NONE',skill:'Twister'})
]);
const fail=()=>{throw Error('CI_EVIDENCE_INVALID');};
const exact=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&
 Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const integer=(lo,hi)=>x=>Number.isInteger(x)&&x>=lo&&x<=hi;
const oneOf=values=>x=>values.includes(x);
const boolean=x=>typeof x==='boolean';
const unavailable=new Set(['MISSING','INVALID_TYPE','NONFINITE']);
const field=(x,valid)=>exact(x,['status','value'])&&(x.status==='OBSERVED'?valid(x.value):unavailable.has(x.status)&&x.value===null);
const observed=(x,v)=>x?.status==='OBSERVED'&&x.value===v;
const positive=x=>x?.status==='OBSERVED'&&finite(x.value)&&x.value>0;
const contexts={configSet:integer(1,1),weaponSet:integer(1,2),skillPart:integer(0,1024),
 enemyLevel:integer(1,100),boss:oneOf(['None','Boss','Pinnacle','Uber']),effective:boolean,buffs:boolean,combat:boolean};
const stats=['Life','EnergyShield','Mana','Spirit','TotalDPS','AverageDamage'];
const flagKeys=['conditionBeenHitRecently','conditionCritRecently','conditionEnemyBleeding',
 'conditionEnemyChilled','conditionEnemyIgnited','conditionEnemyCriticalWeakness','bannerPlanted','buffLifetap'];
const failureReasons=new Set([
 'POB2_PUBLIC_FIXTURE_MISMATCH','POB2_PUBLIC_REPEAT_MISMATCH','POB2_NATIVE_STRUCTURE_UNSUPPORTED',
 'POB2_IMPORT_STRUCTURE_MISMATCH','INVALID_POB2_IMPORT','SMOKE_RECORD_INVALID','SMOKE_MARKER_COUNT',
 'SMOKE_REPEAT_MISMATCH','SMOKE_OUTPUT_LIMIT','R2_ITEM_READBACK','INSPECT_ISOLATION_REQUIRED',
 'INSPECT_SOURCE_UNSAFE','INSPECT_SOURCE_CHANGED','INSPECT_ENGINE_FAILED','INSPECT_SPAWN_FAILED',
 'INSPECT_TIMEOUT','INSPECT_OUTPUT_LIMIT','INSPECT_CLOSE_UNCONFIRMED','INSPECT_INVALID_UTF8',
 'INSPECT_STREAM_FAILED','POB2_PUBLIC_CHECK_FAILED'
]);
const success='VERIFIED_PUBLIC_CAMPAIGN_REPEAT_PARTIAL';
export function validatePublicCampaignCase(row,fixture){
 const fixed=PUBLIC_CAMPAIGN_FIXTURES.find(f=>f.fixture===fixture);
 if(!fixed||row?.fixture!==fixture)fail();
 if(row.result==='FAIL'){
  if(!exact(row,['fixture','result','reason','component','phase'])||!failureReasons.has(row.reason)||
   ![null,'TREE','GEM','ITEM','SELECTION','DECLARATION','RECORD'].includes(row.component)||
   ![null,'ENGINE_PHASE_BOOTSTRAP','ENGINE_PHASE_IMPORT','ENGINE_PHASE_EVIDENCE'].includes(row.phase))fail();
  return row;
 }
 if(!exact(row,['fixture','sourceSha256','result','version','tree','className','level','primaryAscendancy','skill','context','stats','windows','gui','live','independentReimport','game1_0','declaredScenario'])||
  row.result!==success||row.version!=='0.23.1'||row.tree!=='0_5'||
  Object.entries(fixed).some(([k,v])=>row[k]!==v)||
  ['windows','gui','live','independentReimport'].some(k=>row[k]!=='NOT_RUN')||row.game1_0!=='UNVERIFIED'||
  !exact(row.context,Object.keys(contexts))||!Object.entries(contexts).every(([k,v])=>field(row.context[k],v))||
  !observed(row.context.configSet,1)||!observed(row.context.effective,true)||row.context.weaponSet.status!=='OBSERVED'||
  !exact(row.stats,stats)||!stats.every(k=>field(row.stats[k],finite))||
  !positive(row.stats.Life)||!(positive(row.stats.TotalDPS)||positive(row.stats.AverageDamage)))fail();
 const scenario=row.declaredScenario;
 if(!exact(scenario,['flags','enemyLevelInput','enemyLevelPlaceholder','effectiveParity'])||
  scenario.enemyLevelInput!==null||scenario.enemyLevelPlaceholder!==82||scenario.effectiveParity!=='NOT_ESTABLISHED'||
  !exact(scenario.flags,flagKeys)||flagKeys.slice(0,5).some(k=>scenario.flags[k]!==true)||
  scenario.flags.conditionEnemyCriticalWeakness!==(fixture==='mercenary41'?true:null)||
  scenario.flags.bannerPlanted!==(fixture==='mercenary41'?true:null)||
  scenario.flags.buffLifetap!==(fixture==='oracle25'?true:null))fail();
 return row;
}
export function createPublicCampaignEnvelope(revision,cases){
 if(typeof revision!=='string'||!(/^[a-f0-9]{40}$/).test(revision)||!Array.isArray(cases)||cases.length!==2)fail();
 return {result:PUBLIC_CAMPAIGN_MARKER,revision,...PUBLIC_CAMPAIGN_PINS,
  cases:PUBLIC_CAMPAIGN_FIXTURES.map((f,i)=>validatePublicCampaignCase(cases[i],f.fixture))};
}
export function parsePublicCiReceipt(revision,stdout){
 if(typeof stdout!=='string'||Buffer.byteLength(stdout)>16384)fail();
 const lines=stdout.trim().split(/\r?\n/);
 if(lines.length!==2)fail();
 const tail=lines[1].split('\t');
 if(tail.length!==4||tail[0]!=='POB_CI_RESULT'||tail[1]!==revision||tail[2]!=='public-complete'||!['0','1'].includes(tail[3]))fail();
 let envelope;
 try{envelope=JSON.parse(lines[0]);}catch{fail();}
 if(!exact(envelope,['result','revision','pob','jit','utf','cases'])||
  envelope.result!==PUBLIC_CAMPAIGN_MARKER||envelope.revision!==revision||
  Object.entries(PUBLIC_CAMPAIGN_PINS).some(([k,v])=>envelope[k]!==v)||
  JSON.stringify(envelope)!==lines[0])fail();
 const verified=createPublicCampaignEnvelope(revision,envelope.cases);
 const allPassed=verified.cases.every(c=>c.result===success);
 if(allPassed!==(tail[3]==='0'))fail();
 const uncertain=verified.cases.some(c=>c.result==='FAIL'&&['INSPECT_CLOSE_UNCONFIRMED','INSPECT_TIMEOUT'].includes(c.reason));
 return {state:allPassed?'PASS':uncertain?'UNVERIFIED':'FAIL',stage:'public-complete',exitCode:Number(tail[3]),
  publicCampaign:verified.cases,coverage:'FIXED_PUBLIC_CAMPAIGN_REPEAT_PARTIAL',windows:'NOT_RUN',gui:'NOT_RUN',
  independentReimport:'NOT_RUN',game1_0:'UNVERIFIED'};
}
