// SPDX-License-Identifier: GPL-3.0-only
// Project-scoped synthetic CI. A durable single-slot queue, not a remote shell.
import {randomUUID} from 'node:crypto';
import {parseCiReceipt,validRevision,validJobId,CiNotDispatched,preflightDiagnostic,isOrdinaryCiFailureCode} from './local-ci.mjs';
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
  // Additive history; preserve existing current-job table and single slot.
  const historyExists=()=>!!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='pob_ci_attempt_history'").get();
  const archive=(r,next)=>{
    // Create only inside the accepted retry transaction. Merely starting a
    // newer gateway must not migrate an existing idle database.
    db.exec("CREATE TABLE IF NOT EXISTS pob_ci_attempt_history(sequence INTEGER PRIMARY KEY, job_id TEXT NOT NULL, next_job_id TEXT NOT NULL, receipt TEXT NOT NULL); CREATE INDEX IF NOT EXISTS pob_ci_attempt_history_job ON pob_ci_attempt_history(job_id,sequence)");
    db.prepare("INSERT INTO pob_ci_attempt_history(job_id,next_job_id,receipt) VALUES(?,?,?)").run(r.id,next,JSON.stringify(project(r)));
  };
  const history=id=>historyExists()?db.prepare("SELECT receipt,next_job_id FROM pob_ci_attempt_history WHERE job_id=? ORDER BY sequence DESC LIMIT 3").all(id):[];
  const scope=recipe=>recipe===PUBLIC_ENDGAME_RECIPE?'LOCAL_FIXED_PUBLIC_ENDGAME_ONLY':recipe===PUBLIC_CAMPAIGN_RECIPE?'LOCAL_FIXED_PUBLIC_CAMPAIGN_ONLY':'LOCAL_SYNTHETIC_CI_ONLY';
  function retryable(r){
    if(r?.state!=='FAIL'||!Number.isSafeInteger(r.finished)||r.finished<0||!r.evidence)return false;
    const e=JSON.parse(r.evidence);
    return e.state==='FAIL'&&((r.reason==='NOT_DISPATCHED'&&e.stage==='preflight'&&e.dispatched===false)||
      (r.reason==='PROCESS_FAILED'&&isOrdinaryCiFailureCode(e.exitCode)&&['fetch','revision','unit','engine','public-complete','endgame-complete'].includes(e.stage)));
  }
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
      const explicit=exact(args,'recipe,retry_job_id,revision');
      if((!explicit&&!exact(args,'recipe,revision'))||!CI_RECIPES.includes(args.recipe)||!validRevision(args.revision)||(explicit&&!validJobId(args.retry_job_id)))return refused('REQUEST_SCHEMA');
      const result=tx(()=>{
        if(!isOpen())return refused('ADMISSION_CLOSED');
        const old=db.prepare('SELECT * FROM pob_ci_jobs WHERE recipe=? AND revision=?').get(args.recipe,args.revision);
        if(explicit){
          if(!old)return refused('RETRY_TARGET_CHANGED');
          if(old.id!==args.retry_job_id){
            const prior=history(args.retry_job_id)[0];
            if(prior){const v=JSON.parse(prior.receipt);if(v.recipe===args.recipe&&v.revision===args.revision)return {status:'EXISTS',job:project(old)};}
            return refused('RETRY_TARGET_CHANGED');
          }
          if(!retryable(old))return refused('RETRY_NOT_TERMINAL_FAILURE');
        }else if(old&&!(retryable(old)&&old.reason==='NOT_DISPATCHED'))return {status:'EXISTS',job:project(old)};
        if(typeof adapters[args.recipe]!=='function')return refused('RECIPE_NOT_ENROLLED');
        if(busy()||running)return refused('BUSY_OR_RECOVERY');
        if(old){
          const id=explicit?randomUUID():old.id;
          archive(old,id);
          db.prepare("UPDATE pob_ci_jobs SET id=?,state='QUEUED',submitted=?,claimed=NULL,finished=NULL,reason=NULL,evidence=NULL WHERE id=?").run(id,now(),old.id);
          return {status:'QUEUED',job:project(byId(id))};
        }
        const id=randomUUID();
        db.prepare("INSERT INTO pob_ci_jobs(id,recipe,revision,state,submitted) VALUES(?,?,?,'QUEUED',?)").run(id,args.recipe,args.revision,now());
        return {status:'QUEUED',job:project(byId(id))};
      });
      if(result.job?.state==='QUEUED')kick();
      return result;
    },
    status(){const r=busy();return {status:'OK',queued:r?.state==='QUEUED'?1:0,active:r&&r.state!=='QUEUED'?project(r):null,recovery_or_busy:!!r,scope:[PUBLIC_CAMPAIGN_RECIPE,PUBLIC_ENDGAME_RECIPE].some(k=>typeof adapters[k]==='function')?'LOCAL_FIXED_CI_ONLY':'LOCAL_SYNTHETIC_CI_ONLY',recipes:CI_RECIPES.filter(x=>typeof adapters[x]==='function')};},
    result(id){
      if(!validJobId(id))return refused('REQUEST_SCHEMA');
      const r=byId(id),past=history(id);
      if(r)return {status:'OK',job:project(r),scope:scope(r.recipe),...(past.length?{previous_attempts:past.map(x=>JSON.parse(x.receipt))}:{})};
      if(!past.length)return {status:'NOT_FOUND'};
      const job=JSON.parse(past[0].receipt);
      return {status:'OK',job,scope:scope(job.recipe),superseded_by:past[0].next_job_id,
        ...(past.length>1?{previous_attempts:past.slice(1).map(x=>JSON.parse(x.receipt))}:{})};
    },
    isLatestAttempt(job){
      // Read-only diagnostic eligibility, not a receipt or a retry decision.
      // Compare the captured row again after an asynchronous observation so a
      // same-id preflight retry cannot silently reuse its previous snapshot.
      if(!job||!validJobId(job.job_id))return false;
      const r=byId(job.job_id);
      if(!r||!Number.isSafeInteger(r.submitted)||r.submitted<0||JSON.stringify(project(r))!==JSON.stringify(job))return false;
      const active=busy();
      if(active&&active.id!==r.id)return false;
      const latest=db.prepare('SELECT id,submitted FROM pob_ci_jobs ORDER BY submitted DESC LIMIT 2').all();
      return latest[0]?.id===r.id&&(latest.length===1||latest[0].submitted>latest[1].submitted);
    },
    idle:()=>running??Promise.resolve()
  };
}
