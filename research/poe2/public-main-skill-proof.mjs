// SPDX-License-Identifier: GPL-3.0-only
// Internal proof and accepted public receipt regression, not a new MCP field.
import {isDeepStrictEqual as same} from 'node:util';
import {GEMLING,validatePublicEndgameCase} from '../../src/public-endgame-ci-receipt.mjs';
const marker='POB2_FIXED_MAIN_SKILL_V1';
const supportIds=['SupportSalvoPlayer','SupportProjectileAccelerationPlayerThree',
 'SupportElementalArmamentPlayerTwo','SupportGarukhansResolvePlayer','SupportRakiatasFlowPlayer'];
const fail=component=>{throw Object.assign(Error('POB2_PUBLIC_ENDGAME_REPEAT_MISMATCH'),{component});};
const bounded=n=>typeof n==='number'&&Number.isFinite(n)&&Math.abs(n)<=1000;
const level=n=>bounded(n)&&Number.isInteger(n)&&n>=1;
export function readFixedMainSkillProof(stdout){
 if(typeof stdout!=='string'||Buffer.byteLength(stdout)>1024*1024)fail('GEM');
 const rows=stdout.split(/\r?\n/).filter(x=>x.startsWith(marker));
 if(rows.length!==1||!rows[0].startsWith(marker+'\t')||Buffer.byteLength(rows[0])>2048)fail('GEM');
 let proof;try{proof=JSON.parse(rows[0].slice(marker.length+1));}catch{fail('GEM');}
 if(!Array.isArray(proof)||proof.length!==10||proof[0]!==20||proof[1]!==1||proof[2]!==20||
  !level(proof[3])||!proof.slice(4,9).every(bounded)||
  proof[3]!==21+proof[5]+proof[6]||Math.abs(proof[4]-20-proof[7]-proof[8])>=1e-9||
  !Array.isArray(proof[9])||proof[9].length!==5||proof[9].some((r,i)=>
   !Array.isArray(r)||r.length!==3||r[0]!==supportIds[i]||!level(r[1])||!bounded(r[2])))fail('GEM');
 return proof;
}
export function verifyAcceptedEndgameBaseline(row,baseline){
 if(!baseline||!same(Object.keys(baseline).sort(),['case','jobId','revision'])||
  baseline.revision!=='4f3fee64038a18ae1f547dbd634059fcf86432e5'||baseline.jobId!=='3739c019-58bd-460e-a98e-f628d58ece9a'||
  baseline.case?.sourceSha256!==GEMLING.xmlSha256||
  baseline.case?.result!=='VERIFIED_PUBLIC_ENDGAME_REPEAT_PARTIAL')fail('RECORD');
 try{validatePublicEndgameCase(baseline.case);validatePublicEndgameCase(row);}catch{fail('RECORD');}
 if(!same(row,baseline.case))fail('RECORD');
 return row;
}
