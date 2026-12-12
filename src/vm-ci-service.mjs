// SPDX-License-Identifier: GPL-3.0-only
// Reuse the installed MCP names without turning a per-recipe legacy request
// into an unrequested whole-workflow submission.
import {DatabaseSync} from 'node:sqlite';
import {validJobId,validRevision} from './local-ci.mjs';
import {CI_RECIPES} from './local-ci-queue.mjs';
import {ordinaryVmCiPath,ordinaryVmCiParents} from './vm-ci-files.mjs';
import {dirname} from 'node:path';
import {sameFileIdentity} from './file-identity.mjs';

// Historical metadata remains available without constructing the legacy
// service (which can resume jobs and initialize its schema). Raw diagnostics,
// arbitrary evidence text, paths and secrets are never copied into this view.
export function createLegacyCiHistory(dbPath){
  const project=(r,id)=>{
    if(!r||r.job_id!==id||!validJobId(r.job_id)||!validRevision(r.revision)||!CI_RECIPES.includes(r.recipe)||
       !['QUEUED','CLAIMED','PASS','FAIL','UNVERIFIED'].includes(r.state)||
       !['submitted_utc_ms','claimed_utc_ms','finished_utc_ms'].every(k=>r[k]===null||Number.isSafeInteger(r[k])&&r[k]>=0))throw Error();
    return {job_id:r.job_id,recipe:r.recipe,revision:r.revision,state:r.state,
      submitted_utc_ms:r.submitted_utc_ms,claimed_utc_ms:r.claimed_utc_ms,finished_utc_ms:r.finished_utc_ms,
      evidence_status:'LEGACY_RECORDED_STATE_ONLY',live:'NOT_RUN'};
  };
  return {result(id){
    if(!validJobId(id))return {status:'REFUSED',reason:'REQUEST_SCHEMA'};
    let db;
    try{
      ordinaryVmCiParents(dirname(dbPath));const identity=ordinaryVmCiPath(dbPath);
      db=new DatabaseSync(dbPath,{readOnly:true});db.exec('PRAGMA busy_timeout=100; PRAGMA query_only=ON; BEGIN');
      const r=db.prepare('SELECT id AS job_id,recipe,revision,state,submitted AS submitted_utc_ms,claimed AS claimed_utc_ms,finished AS finished_utc_ms FROM pob_ci_jobs WHERE id=?').get(id);
      let result=r?{status:'OK',backend:'legacy-history',job:project(r,id)}:{status:'NOT_FOUND'};
      if(!r&&db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='pob_ci_attempt_history'").get()){
        const h=db.prepare('SELECT CASE WHEN length(receipt)<=65536 THEN receipt END AS receipt,next_job_id FROM pob_ci_attempt_history WHERE job_id=? ORDER BY sequence DESC LIMIT 1').get(id);
        if(h){
          if(!validJobId(h.next_job_id))throw Error();
          result={status:'OK',backend:'legacy-history',job:project(JSON.parse(h.receipt),id),superseded_by:h.next_job_id};
        }
      }
      if(!sameFileIdentity(identity,ordinaryVmCiPath(dbPath)))throw Error();
      db.exec('COMMIT');return result;
    }catch(e){return e?.code==='ENOENT'?{status:'NOT_FOUND'}:{status:'UNAVAILABLE',backend:'legacy-history',reason:'LEGACY_HISTORY_UNVERIFIED'};}
    finally{try{db?.close();}catch{}}
  }};
}
export function createVmCiService({reader,sync=null,history=null}){
  return {
    status:()=>({...reader.status(),source_sync:sync?sync.status():{state:'UNAVAILABLE'}}),
    result(id){
      const current=reader.result(id);
      return current.status==='NOT_FOUND'&&history?history.result(id):current;
    },
    submit:()=>({status:'REFUSED',reason:'VM_CI_AUTOMATIC_SOURCE_WATCH',
      backend:'vm-ci',next_action:'PUBLISH_RESEARCH_BRANCH_OR_USE_EXISTING_VM_CI_MENU'}),
    isLatestAttempt:()=>false,
    idle:()=>sync?.idle()??Promise.resolve()
  };
}
