// SPDX-License-Identifier: GPL-3.0-only
// One in-memory job, no queue or automatic retry. Remote flock protects concurrent runs.
import {randomUUID} from 'node:crypto';
export const validRevision = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
export const validJobId = value => typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
const pins = {pob:'7d6f530cbdab20389ff8bc6ba97a37ac27f74e41',jit:'2460b3ff93a1c955de3d62cfc825de7d68dc272e',utf:'1bb70d45208d4033dcc75efee968be70534dd3ab'};
const positive = n => typeof n === 'number' && Number.isFinite(n) && n > 0;
export function parseCiReceipt(revision, stdout) {
  if (!validRevision(revision) || typeof stdout !== 'string' || Buffer.byteLength(stdout) > 16384) throw Error('CI_EVIDENCE_INVALID');
  const lines=stdout.trim().split(/\r?\n/);
  const receipt=lines.at(-1).split('\t');
  const [tag,sha,stage,code]=receipt;
  if(receipt.length!==4 || tag!=='POB_CI_RESULT' || sha!==revision || !/^(0|[1-9]\d{0,2})$/.test(code) || Number(code)>255) throw Error('CI_EVIDENCE_INVALID');
  if(stage!=='complete') {
    if(lines.length!==1 || !['busy','fetch','revision','unit','engine','evidence'].includes(stage) || code==='0') throw Error('CI_EVIDENCE_INVALID');
    return {state:stage==='busy'||stage==='evidence'||[124,137].includes(Number(code))?'UNVERIFIED':'FAIL',stage,exitCode:Number(code)};
  }
  if(lines.length!==2 || code!=='0') throw Error('CI_EVIDENCE_INVALID');
  let e; try { e=JSON.parse(lines[0]); } catch { throw Error('CI_EVIDENCE_INVALID'); }
  const o=e?.observed;
  if(e?.result!=='R1_LINUX_SYNTHETIC_REPEAT_PASS'||e.revision!==revision||Object.entries(pins).some(([k,v])=>e[k]!==v)||e.independentReimport!=='NOT_RUN'||e.game1_0!=='UNVERIFIED'||o?.version!=='0.23.1'||!/^0_[1-5]$/.test(o.tree)||typeof o.characterClass!=='string'||! /^[A-Za-z][A-Za-z ]{0,39}$/.test(o.characterClass)||o.skill!=='Chaos Bolt'||!positive(o.life)||!positive(o.dps)) throw Error('CI_EVIDENCE_INVALID');
  return {state:'PASS',stage:'complete',exitCode:0,observed:{version:o.version,tree:o.tree,characterClass:o.characterClass,skill:o.skill,life:o.life,dps:o.dps},windows:'NOT_RUN',independentReimport:'NOT_RUN',game1_0:'UNVERIFIED'};
}
export function createLocalCi(execute) {
  let last=null;
  return {
    submit(revision) {
      if(!validRevision(revision)) throw Error('CI_INVALID_REVISION');
      if(last?.state==='RUNNING') throw Error('CI_BUSY');
      if(last?.state==='UNVERIFIED') throw Error('CI_RECOVERY_REQUIRED');
      const job={jobId:randomUUID(),revision,state:'RUNNING'};
      last=job;
      Promise.resolve().then(()=>execute(revision)).then(stdout=>Object.assign(job,parseCiReceipt(revision,stdout))).catch(()=>Object.assign(job,{state:'UNVERIFIED',stage:'transport_or_evidence'}));
      return {...job};
    },
    status(){return last?{...last,observed:last.observed?{...last.observed}:undefined}:{state:'IDLE'};},
    result(id){if(!validJobId(id))throw Error('CI_INVALID_JOB');if(last?.jobId!==id)throw Error('CI_JOB_NOT_FOUND');return this.status();}
  };
}
