// SPDX-License-Identifier: GPL-3.0-only
// Fixed one-case endgame wire contract. No process, file or network I/O.
import {isDeepStrictEqual as same} from 'node:util';
import {PUBLIC_CAMPAIGN_PINS} from './public-ci-receipt.mjs';
export const PUBLIC_ENDGAME_RECIPE='linux-poe2-public-endgame';
export const PUBLIC_ENDGAME_MARKER='POB2_PUBLIC_ENDGAME_RECEIPT_V1';
export const GEMLING=Object.freeze({
 key:'gemling100',blob:'639c15f38f18ea42d1b3bb19aba6ea654388ec64',
 codeSha256:'77f1487428bf7c74a399bd87eee07654d70e95d3bc66ba8751144f7f40f7405d',
 xmlSha256:'38c5338bf478cc44f587726b59a8c39f5e0d462deeb55ac1ebabef6c8eb397c0',
 xmlBytes:49830
});
// Pinned native tree.lua geometry, not the differently positioned tree.json.
// Radius index 4: 1500 * PassiveTreeJewelDistanceMultiplier 1.2.
// These exact source-reviewed node/mode pairs still require native evidence.
export const GEMLING_RADIUS_MODES=Object.freeze([[7847,0],[13407,0],[38342,2],[38537,0],[39369,0],[47514,2],[51707,0]].map(Object.freeze));
const fail=()=>{throw Error('CI_EVIDENCE_INVALID');};
const jewelRows=[
 [32763,3,'Time-Lost Emerald','RARE','TIME_LOST_EMERALD_VERY_LARGE',GEMLING_RADIUS_MODES.map(([id])=>id),[7,2,10,8]],
 [60735,1,'Diamond','UNIQUE','HEART_OF_THE_WELL'],
 [61834,2,'Emerald','RARE']
];
const selectedActive=['Charm 1','Charm 2','Charm 3','Flask 1','Flask 2'];
const scenarioKeys=['DisableEHPGainOnBlock','conditionBeenHitRecently','conditionCritRecently',
 'conditionEnemyBleeding','conditionEnemyBlinded','conditionEnemyChilled','conditionEnemyIgnited',
 'conditionMoving','useEnduranceCharges','useFrenzyCharges','usePowerCharges'];
const observed=f=>f?.status==='OBSERVED'?f.value:undefined;
const exact=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&
 Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const positive=f=>finite(observed(f))&&observed(f)>0;
const unavailable=new Set(['MISSING','INVALID_TYPE','NONFINITE']);
const field=(x,valid)=>exact(x,['status','value'])&&(x.status==='OBSERVED'?valid(x.value):unavailable.has(x.status)&&x.value===null);
const integer=(lo,hi)=>x=>Number.isInteger(x)&&x>=lo&&x<=hi;
const bool=x=>typeof x==='boolean';
const contextFields={configSet:integer(1,1),weaponSet:integer(2,2),skillPart:integer(0,1024),
 enemyLevel:integer(1,100),boss:x=>['None','Boss','Pinnacle','Uber'].includes(x),effective:bool,buffs:bool,combat:bool};
const stats=['Life','EnergyShield','Mana','Spirit','TotalDPS','AverageDamage','TotalEHP','PhysicalMaximumHitTaken',
 'FireMaximumHitTaken','ColdMaximumHitTaken','LightningMaximumHitTaken','ChaosMaximumHitTaken'];
const safeFailures=new Set(['POB2_PUBLIC_ENDGAME_FIXTURE_MISMATCH','POB2_PUBLIC_ENDGAME_REPEAT_MISMATCH',
 'POB2_NATIVE_STRUCTURE_UNSUPPORTED','POB2_IMPORT_STRUCTURE_MISMATCH','INVALID_POB2_IMPORT',
 'SMOKE_RECORD_INVALID','SMOKE_MARKER_COUNT','SMOKE_REPEAT_MISMATCH','SMOKE_OUTPUT_LIMIT',
 'R2_ITEM_READBACK','INSPECT_ISOLATION_REQUIRED','INSPECT_SOURCE_UNSAFE','INSPECT_SOURCE_CHANGED',
 'INSPECT_ENGINE_FAILED','INSPECT_SPAWN_FAILED','INSPECT_TIMEOUT','INSPECT_OUTPUT_LIMIT',
 'INSPECT_CLOSE_UNCONFIRMED','INSPECT_INVALID_UTF8','INSPECT_STREAM_FAILED','POB2_PUBLIC_ENDGAME_CHECK_FAILED']);
export function validatePublicEndgameCase(row){
 if(row?.fixture!==GEMLING.key)fail();
 if(row.result==='FAIL'){
  if(!exact(row,['fixture','result','reason','component','phase','diagnostic'])||!safeFailures.has(row.reason)||
   ![null,'TREE','GEM','ITEM','SELECTION','DECLARATION','RECORD'].includes(row.component)||
   ![null,'ENGINE_PHASE_BOOTSTRAP','ENGINE_PHASE_IMPORT','ENGINE_PHASE_EVIDENCE'].includes(row.phase)||
   ![null,'R2_ITEM_READBACK','R2_ITEM_SLOT','R2_ITEM_CALC_SLOT','R2_ITEM_IDENTITY','R2_ITEM_MOD_PARSE'].includes(row.diagnostic))fail();
  return row;
 }
 const fixed={fixture:GEMLING.key,sourceSha256:GEMLING.xmlSha256,result:'VERIFIED_PUBLIC_ENDGAME_REPEAT_PARTIAL',
  version:'0.23.1',tree:'0_5',className:'Mercenary',level:100,primaryAscendancy:'Mercenary3',skill:'Twister',
  effectiveEquipmentParity:'NOT_ESTABLISHED',effectiveGemSupportParity:'NOT_ESTABLISHED',
  windows:'NOT_RUN',gui:'NOT_RUN',live:'NOT_RUN',independentReimport:'NOT_RUN',game1_0:'UNVERIFIED'};
 const declared={flags:Object.fromEntries(scenarioKeys.map(k=>[k,true])),explicitInputs:21,questChoices:8,
  activeConsumableSlots:selectedActive,enemyLevelInput:null,enemyLevelPlaceholder:82,
  twisterBaseLevel:20,twisterCorruptLevel:1,effectiveParity:'NOT_ESTABLISHED'};
 if(!exact(row,[...Object.keys(fixed),'context','stats','treeJewels','declaredScenario'])||
  Object.entries(fixed).some(([k,v])=>row[k]!==v)||!same(row.treeJewels,jewelRows)||
  !same(row.declaredScenario,declared)||!exact(row.context,Object.keys(contextFields))||
  !Object.entries(contextFields).every(([k,v])=>field(row.context[k],v))||
  observed(row.context.configSet)!==1||observed(row.context.weaponSet)!==2||observed(row.context.effective)!==true||
  !Number.isInteger(observed(row.context.enemyLevel))||!exact(row.stats,stats)||
  !stats.every(k=>field(row.stats[k],finite))||!positive(row.stats.Life)||
  !(positive(row.stats.TotalDPS)||positive(row.stats.AverageDamage)))fail();
 return row;
}

const validRevision=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
export function createPublicEndgameEnvelope(revision,row){
 if(!validRevision(revision))fail();
 return {result:PUBLIC_ENDGAME_MARKER,revision,...PUBLIC_CAMPAIGN_PINS,case:validatePublicEndgameCase(row)};
}
export function parsePublicEndgameCiReceipt(revision,stdout){
 if(!validRevision(revision)||typeof stdout!=='string'||Buffer.byteLength(stdout)>16384)fail();
 const lines=stdout.trim().split(/\r?\n/);
 if(lines.length!==2)fail();
 const tail=lines[1].split('\t');
 if(tail.length!==4||tail[0]!=='POB_CI_RESULT'||tail[1]!==revision||
    tail[2]!=='endgame-complete'||!['0','1'].includes(tail[3]))fail();
 let e;try{e=JSON.parse(lines[0]);}catch{fail();}
 if(!exact(e,['result','revision','pob','jit','utf','case'])||
    e.result!==PUBLIC_ENDGAME_MARKER||e.revision!==revision||
    Object.entries(PUBLIC_CAMPAIGN_PINS).some(([k,v])=>e[k]!==v)||JSON.stringify(e)!==lines[0])fail();
 const row=createPublicEndgameEnvelope(revision,e.case).case;
 const passed=row.result==='VERIFIED_PUBLIC_ENDGAME_REPEAT_PARTIAL';
 if(passed!==(tail[3]==='0'))fail();
 const uncertain=!passed&&['INSPECT_CLOSE_UNCONFIRMED','INSPECT_TIMEOUT'].includes(row.reason);
 return {state:passed?'PASS':uncertain?'UNVERIFIED':'FAIL',stage:'endgame-complete',exitCode:Number(tail[3]),
   publicEndgame:row,coverage:'FIXED_PUBLIC_ENDGAME_REPEAT_PARTIAL',windows:'NOT_RUN',gui:'NOT_RUN',
   independentReimport:'NOT_RUN',game1_0:'UNVERIFIED'};
}
