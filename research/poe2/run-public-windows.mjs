// SPDX-License-Identifier: GPL-3.0-only
// Fixed operator-only Windows qualification, NOT a deployed import service.
import {readFile,lstat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual as same} from 'node:util';
import {PUBLIC_CAMPAIGN_PINS} from '../../src/public-ci-receipt.mjs';
import {CAMPAIGN_KEYS,preparePublicCampaign} from './public-campaign-fixture.mjs';
import {preparePublicEndgame,verifyPublicEndgameRepeat,GEMLING} from './public-endgame-result.mjs';
import {verifyPublicCampaignRepeat} from './public-campaign-result.mjs';
import {verifyPlatformPublicBaselines} from './platform-public-baseline.mjs';
import {verifyNativeFixture} from './native-import-check.mjs';
import {compareSmokeRecords} from './smoke-result.mjs';
import {openWindowsQualificationRuntime} from './windows-qualification-runtime.mjs';
import {verifyCandidateProjection} from './check-import-candidate.mjs';

const [revision,...extra]=process.argv.slice(2);
const synthetic=['r1','r2','r3s','r3w'];
const requireMatch=(ok,code='POB2_WIN_INVARIANCE')=>{if(!ok)throw Error(code);};
async function regularBytes(p,max){
 const s=await lstat(p);requireMatch(s.isFile()&&!s.isSymbolicLink()&&s.nlink===1&&s.size>0&&s.size<=max);
 const bytes=await readFile(p);requireMatch(bytes.length===s.size);return bytes;
}
let stageName='preflight';
try{
 requireMatch(extra.length===0,'POB2_WIN_ENV_INVALID');
 const executor=await openWindowsQualificationRuntime(revision);
 const runtime=executor.runtimeSha256;
 const inspect=async(label,code)=>{
  stageName=label;
  return verifyCandidateProjection(code,(input,format)=>executor.inspect(input,format));
 };
 const fixtureUrl=key=>new URL('./fixtures/public/'+key+'.pob.txt',import.meta.url);
 const baseline=async key=>JSON.parse((await regularBytes(fileURLToPath(new URL('./fixtures/public/'+key+'.baseline.json',import.meta.url)),65536)).toString('utf8'));
 stageName='synthetic-first';const first=await executor.synthetic('1');
 stageName='synthetic-second';const second=await executor.synthetic('2',first.generated);
 const smoke=compareSmokeRecords(first.stdout,second.stdout);
 requireMatch(same(smoke,{version:'0.23.1',tree:'0_5',characterClass:'Ranger',skill:'Chaos Bolt',life:65,dps:9.986666666666666}),'SMOKE_REPEAT_MISMATCH');
 for(const key of synthetic)verifyNativeFixture(first.generated[key],first.stdout,second.stdout,key.toUpperCase());
 const campaign=[];
 for(const key of CAMPAIGN_KEYS){
  const path=fileURLToPath(fixtureUrl(key)),bytes=await regularBytes(path,60000);
  const f=preparePublicCampaign(bytes,key);
  const a=await inspect(key+'-first',f.code);
  const b=await inspect(key+'-second',f.code);
  requireMatch((await regularBytes(path,60000)).equals(bytes));
  campaign.push({...verifyPublicCampaignRepeat(f.fixture,a,b),declaredScenario:f.declaredScenario});
 }
 const path=fileURLToPath(fixtureUrl(GEMLING.key)),bytes=await regularBytes(path,60000);
 const prepared=preparePublicEndgame(bytes);
 const a=await inspect('gemling100-first',prepared.code);
 const b=await inspect('gemling100-second',prepared.code);
 requireMatch((await regularBytes(path,60000)).equals(bytes));
 const cases=verifyPlatformPublicBaselines(campaign,verifyPublicEndgameRepeat(prepared,a,b),
  await baseline('campaign'),await baseline('gemling100'));
 await executor.verify();
 // Separate local receipt: original baseline row fields remain unchanged
 // for comparison. They are NOT Windows flags inside the Linux wire schema.
 console.log(JSON.stringify({result:'POB2_WIN_FIXED_PUBLIC_READONLY_PASS_PARTIAL',revision,
  pins:PUBLIC_CAMPAIGN_PINS,platform:'win32-x64',runtimeSha256:runtime,smoke,
  fixedPublicCases:cases.map(x=>({...x,windows:'PASS_FIXED_READONLY'})),
  gui:'NOT_RUN',live:'NOT_RUN',fullWindowsEngine:'NOT_ESTABLISHED',
  independentReimport:'NOT_RUN',game1_0:'UNVERIFIED'}));
}catch(e){
 const safe=new Set(['POB2_WIN_ENV_INVALID','POB2_WIN_NETWORK_PRESENT','POB2_WIN_SOURCE_MISMATCH',
  'POB2_WIN_ABI_MISMATCH','POB2_WIN_INVARIANCE','POB2_CAMPAIGN_BASELINE_MISMATCH',
  'POB2_PUBLIC_ENDGAME_REPEAT_MISMATCH','POB2_PUBLIC_FIXTURE_MISMATCH','POB2_PUBLIC_REPEAT_MISMATCH',
  'POB2_NATIVE_STRUCTURE_UNSUPPORTED','POB2_IMPORT_STRUCTURE_MISMATCH','SMOKE_REPEAT_MISMATCH',
  'SMOKE_RECORD_INVALID','SMOKE_MARKER_COUNT','INSPECT_ENGINE_FAILED','INSPECT_TIMEOUT',
  'INSPECT_OUTPUT_LIMIT','INSPECT_SPAWN_FAILED','INSPECT_CLOSE_UNCONFIRMED','PRIVATE_ACL_UNSAFE','POB2_IMPORT_FAILED']);
 console.error(JSON.stringify({result:'POB2_WIN_QUALIFICATION_FAILED',stage:stageName,
  reason:safe.has(e?.message)?e.message:'POB2_WIN_CHECK_FAILED',
  phase:['ENGINE_PHASE_BOOTSTRAP','ENGINE_PHASE_IMPORT','ENGINE_PHASE_EVIDENCE'].includes(e?.phase)?e.phase:null,
  component:['TREE','GEM','ITEM','SELECTION','DECLARATION','RECORD'].includes(e?.component)?e.component:null}));
 process.exitCode=1;
}
