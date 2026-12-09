// SPDX-License-Identifier: GPL-3.0-only
// Project-scoped synthetic CI. A durable single-slot queue, not a remote shell.
import {randomUUID} from 'node:crypto';
import {parseCiReceipt,validRevision,validJobId,CiNotDispatched,preflightDiagnostic} from './local-ci.mjs';
import {PUBLIC_CAMPAIGN_RECIPE,parsePublicCiReceipt} from './public-ci-receipt.mjs';
import {PUBLIC_ENDGAME_RECIPE,parsePublicEndgameCiReceipt} from './public-endgame-ci-receipt.mjs';
export const CI_RECIPES=Object.freeze(['linux-offline','linux-poe2-engine','windows-targeted',PUBLIC_CAMPAIGN_RECIPE,PUBLIC_ENDGAME_RECIPE]);
const refused=reason=>({status:'REFUSED',reason});
const exact=(v,keys)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys;
export function parseJobReceipt(recipe,revision,stdout){
  if(recipe==='linux-poe2-engine')return parseCiReceipt(revision,stdout);
  if(recipe===PUBLIC_CAMPAIGN_RECIPE){
    // Public evidence has a separate receipt; never accept synthetic PASS.
    if(typeof stdout==='string'&&stdout.startsWith('{"result":"POB2_PUBLIC_CAMPAIGN_RECEIPT_V1",'))
      return parsePublicCiReceipt(revision,stdout);
    const failed=parseCiReceipt(revision,stdout);
    if(failed.state==='PASS')throw Error('CI_EVIDENCE_INVALID');
    return failed;
  }
  if(recipe===PUBLIC_ENDGAME_RECIPE){
    if(typeof stdout==='string'&&stdout.startsWith('{"result":"POB2_PUBLIC_ENDGAME_RECEIPT_V1",'))
      return parsePublicEndgameCiReceipt(revision,stdout);
    const failed=parseCiReceipt(revision,stdout);
    if(failed.state==='PASS')throw Error('CI_EVIDENCE_INVALID');
    return failed;
  }
  if(recipe!=='linux-offline'||!validRevision(revision)||typeof stdout!=='string'||Buffer.byteLength(stdout)>16384)throw Error('CI_EVIDENCE_INVALID');
  if(stdout.trim()===`POB_CI_RESULT\t${revision}\tunit-complete\t0`)return {state:'PASS',stage:'unit-complete',exitCode:0};
  const r=parseCiReceipt(revision,stdout);
  if(r.state==='PASS'||r.stage==='engine')throw Error('CI_EVIDENCE_INVALID');
  return r;
}
export function createCiService({db,adapters,now=Date.now,admissionOpen=()=>true}){
  const isOpen=()=>{try{return admissionOpen()===true;}catch{return false;}};
  db.exec(`PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS pob_ci_jobs(
      id TEXT PRIMARY KEY, recipe TEXT NOT NULL, revision TEXT NOT NULL,
      state TEXT NOT NULL CHECK(state IN ('QUEUED','CLAIMED','PASS','FAIL','UNVERIFIED')),
      submitted INTEGER NOT NULL, claimed INTEGER, finished INTEGER, reason TEXT, evidence TEXT,
      UNIQUE(recipe,revision));
    CREATE UNIQUE INDEX IF NOT EXISTS pob_ci_single_slot ON pob_ci_jobs((1)) WHERE state IN ('QUEUED','CLAIMED','UNVERIFIED');`);
  const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}};
  const byId=id=>db.prepare('SELECT * FROM pob_ci_jobs WHERE id=?').get(id);
  const busy=()=>db.prepare("SELECT * FROM pob_ci_jobs WHERE state IN ('QUEUED','CLAIMED','UNVERIFIED')").get();
  const project=r=>({job_id:r.id,recipe:r.recipe,revision:r.revision,state:r.state,reason:r.reason,submitted_utc_ms:r.submitted,claimed_utc_ms:r.claimed,finished_utc_ms:r.finished,...(r.evidence?{evidence:JSON.parse(r.evidence)}:{}),live:'NOT_RUN'});
  let running=null;
  function kick(){
    if(running)return;
    const job=tx(()=>{
      if(!isOpen())return null;
      const r=busy();if(r?.state!=='QUEUED'||typeof adapters[r.recipe]!=='function')return null;
      db.prepare("UPDATE pob_ci_jobs SET state='CLAIMED',claimed=? WHERE id=? AND state='QUEUED'").run(now(),r.id);
      return byId(r.id);
    });
    if(!job)return;
    running=Promise.resolve().then(()=>adapters[job.recipe](job.revision)).then(stdout=>parseJobReceipt(job.recipe,job.revision,stdout)).catch(error=>error instanceof CiNotDispatched?{state:'FAIL',stage:'preflight',dispatched:false,diagnostic:preflightDiagnostic(error)}:{state:'UNVERIFIED',stage:'transport_or_evidence'}).then(e=>{
      const reason=e.state==='PASS'?'VERIFIED_STAGES':e.state==='FAIL'?(e.dispatched===false?'NOT_DISPATCHED':'PROCESS_FAILED'):'EVIDENCE_UNVERIFIED';
      db.prepare("UPDATE pob_ci_jobs SET state=?,reason=?,finished=?,evidence=? WHERE id=? AND state='CLAIMED'").run(e.state,reason,now(),JSON.stringify(e),job.id);
    }).catch(()=>{/* A durable CLAIMED row blocks recovery until independently reconciled. */}).finally(()=>{running=null;});
  }
  // Only an unclaimed QUEUED record can resume after a restart.
  kick();
  return {
    submit(args){
      if(!exact(args,'recipe,revision')||!CI_RECIPES.includes(args.recipe)||!validRevision(args.revision))return refused('REQUEST_SCHEMA');
      const result=tx(()=>{
        if(!isOpen())return refused('ADMISSION_CLOSED');
        const old=db.prepare('SELECT * FROM pob_ci_jobs WHERE recipe=? AND revision=?').get(args.recipe,args.revision);
        if(old&&!(old.state==='FAIL'&&old.reason==='NOT_DISPATCHED'))return {status:'EXISTS',job:project(old)};
        if(typeof adapters[args.recipe]!=='function')return refused('RECIPE_NOT_ENROLLED');
        if(busy())return refused('BUSY_OR_RECOVERY');
        if(old){
          // Explicit retry is allowed only when the previous adapter never dispatched.
          db.prepare("UPDATE pob_ci_jobs SET state='QUEUED',claimed=NULL,finished=NULL,reason=NULL,evidence=NULL WHERE id=?").run(old.id);
          return {status:'QUEUED',job:project(byId(old.id))};
        }
        const id=randomUUID();
        db.prepare("INSERT INTO pob_ci_jobs(id,recipe,revision,state,submitted) VALUES(?,?,?,'QUEUED',?)").run(id,args.recipe,args.revision,now());
        return {status:'QUEUED',job:project(byId(id))};
      });
      if(result.job?.state==='QUEUED')kick();
      return result;
    },
    status(){const r=busy();return {status:'OK',queued:r?.state==='QUEUED'?1:0,active:r&&r.state!=='QUEUED'?project(r):null,recovery_or_busy:!!r,scope:[PUBLIC_CAMPAIGN_RECIPE,PUBLIC_ENDGAME_RECIPE].some(k=>typeof adapters[k]==='function')?'LOCAL_FIXED_CI_ONLY':'LOCAL_SYNTHETIC_CI_ONLY',recipes:CI_RECIPES.filter(x=>typeof adapters[x]==='function')};},
    result(id){if(!validJobId(id))return refused('REQUEST_SCHEMA');const r=byId(id);return r?{status:'OK',job:project(r),scope:r.recipe===PUBLIC_ENDGAME_RECIPE?'LOCAL_FIXED_PUBLIC_ENDGAME_ONLY':r.recipe===PUBLIC_CAMPAIGN_RECIPE?'LOCAL_FIXED_PUBLIC_CAMPAIGN_ONLY':'LOCAL_SYNTHETIC_CI_ONLY'}:{status:'NOT_FOUND'};},
    idle:()=>running??Promise.resolve()
  };
}
