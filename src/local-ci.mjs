// SPDX-License-Identifier: GPL-3.0-only
// Fixed PoE2 engine result parser.
// Raised exclusively before the adapter dispatches a test.
export class CiNotDispatched extends Error {}
const preflightCodes=new Set('CI_ADDRESS_INVALID CI_VM_TIMEOUT CI_SSH_TIMEOUT CI_VM_ID_REQUIRED CI_VM_IDENTITY_CHANGED CI_HOST_MEMORY_RESERVE CI_VM_STATE_REVIEW CI_VM_ADDRESS_AMBIGUOUS CI_VM_ADDRESS_UNAVAILABLE CI_VM_MODULE_UNAVAILABLE CI_VM_ACCESS_DENIED CI_VM_RESOLVER_FAILED CI_PROBE_COMPONENT_MISSING CI_PROBE_NODE_VERSION CI_SSH_HOST_KEY_FAILED CI_SSH_AUTH_FAILED CI_SSH_CONNECTION_FAILED CI_PROBE_FAILED CI_PROBE_UNVERIFIED'.split(' '));
export const preflightDiagnostic=error=>preflightCodes.has(error.message)?error.message:'CI_PREFLIGHT_FAILED';
export const validRevision = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
export const validJobId = value => typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
// Timeout/output-limit statuses and the shell's signal-derived range do not
// establish a confirmed closed scope. Apply this to old saved rows as well as
// new receipts; a previous FAIL label cannot make an uncertain exit retryable.
export const isOrdinaryCiFailureCode = value => Number.isInteger(value) && value > 0 &&
  value < 128 && value !== 124 && value !== 125;
const pins = {pob:'7d6f530cbdab20389ff8bc6ba97a37ac27f74e41',jit:'2460b3ff93a1c955de3d62cfc825de7d68dc272e',utf:'1bb70d45208d4033dcc75efee968be70534dd3ab'};
const diagnostics = new Set("CI_LOG_LIMIT NON_DISPOSABLE_SOURCE UNEXPECTED_ARGUMENT EXPECTED_HEADLESS_CI_MODE UNEXPECTED_INTERACTIVE_READ WRONG_ENGINE STARTUP_FAILED UNREVIEWED_VERSION BUILD_API_UNAVAILABLE UNEXPECTED_USER_PATH BUILD_NOT_READY WRONG_SKILL INVALID_CLASS UNKNOWN_TREE INVALID_STATS INVALID_SYNTHETIC_XML IN_MEMORY_IMPORT_MISMATCH SMOKE_OUTPUT_LIMIT SMOKE_MARKER_COUNT SMOKE_RECORD_INVALID SMOKE_REPEAT_MISMATCH OFFLINE_NAMESPACE_UNAVAILABLE LUA_MODULE_MISSING COMPONENT_MISSING NETWORK_UNAVAILABLE UNKNOWN EXPECTED_IMPORT_REJECTION INDEPENDENT_SYNTHETIC_IMPORT_MISMATCH R2_BASELINE_RESTORE_FAILED R2_BUILD_NOT_READY R2_CLASS_MISSING R2_EXPECTED_LOW_INT R2_EXPECTED_REJECTION R2_GEM_IDENTITY R2_GEM_NO_EFFECT R2_GEM_READBACK R2_GEM_REQUIREMENT R2_GEM_REQUIREMENT_UNKNOWN R2_INVALID_GEM_INDEX R2_INVALID_GEM_LEVEL R2_INVALID_LEVEL R2_ITEM_BASE_DELTA R2_ITEM_CALC_SLOT R2_ITEM_FIXTURE R2_ITEM_IDENTITY R2_ITEM_LIFE_DELTA R2_ITEM_MOD_PARSE R2_ITEM_POOL_CONTEXT R2_ITEM_READBACK R2_ITEM_REQUIREMENT R2_ITEM_REQUIREMENT_UNKNOWN R2_ITEM_SLOT R2_ITEM_SLOT_OCCUPIED R2_LEVEL_NO_EFFECT R2_LEVEL_READBACK R2_MUTATION_RELOAD_MISMATCH R2_POSITIVE_FIXTURE_REQUIREMENT R2_REJECTED_MUTATION_CHANGED_BUILD R2_SCRIPT_PATH R2_UNEXPECTED_FIXTURE R2_UNSUPPORTED_GEM REJECTED_IMPORT_LEFT_BUILD_ACTIVE REJECTION_RECOVERY_FAILED ENGINE_PHASE_BOOTSTRAP ENGINE_PHASE_BASELINE ENGINE_PHASE_IMPORT ENGINE_PHASE_GEM ENGINE_PHASE_EQUIPMENT ENGINE_PHASE_PASSIVE ENGINE_PHASE_REIMPORT ENGINE_PHASE_EVIDENCE".split(" "));
const positive = n => typeof n === 'number' && Number.isFinite(n) && n > 0;
export function parseCiReceipt(revision, stdout) {
  if (!validRevision(revision) || typeof stdout !== 'string' || Buffer.byteLength(stdout) > 16384) throw Error('CI_EVIDENCE_INVALID');
  const lines=stdout.trim().split(/\r?\n/);
  const receipt=lines.at(-1).split('\t');
  const [tag,sha,stage,code,diagnostic]=receipt;
  if(![4,5].includes(receipt.length) || tag!=='POB_CI_RESULT' || sha!==revision || !/^(0|[1-9]\d{0,2})$/.test(code) || Number(code)>255) throw Error('CI_EVIDENCE_INVALID');
  if(stage!=='complete') {
    if(lines.length!==1 || (receipt.length===5&&!diagnostics.has(diagnostic)) || !['busy','fetch','revision','unit','engine','evidence'].includes(stage) || code==='0') throw Error('CI_EVIDENCE_INVALID');
    return {state:stage==='busy'||stage==='evidence'||!isOrdinaryCiFailureCode(Number(code))?'UNVERIFIED':'FAIL',stage,exitCode:Number(code),...(diagnostic?{diagnostic}:{})};
  }
  if(lines.length!==2 || receipt.length!==4 || code!=='0') throw Error('CI_EVIDENCE_INVALID');
  let e; try { e=JSON.parse(lines[0]); } catch { throw Error('CI_EVIDENCE_INVALID'); }
  const o=e?.observed;
  if(e?.result!=='R1_LINUX_SYNTHETIC_REPEAT_PASS'||e.revision!==revision||Object.entries(pins).some(([k,v])=>e[k]!==v)||e.independentReimport!=='NOT_RUN'||e.game1_0!=='UNVERIFIED'||o?.version!=='0.23.1'||!/^0_[1-5]$/.test(o.tree)||typeof o.characterClass!=='string'||! /^[A-Za-z][A-Za-z ]{0,39}$/.test(o.characterClass)||o.skill!=='Chaos Bolt'||!positive(o.life)||!positive(o.dps)) throw Error('CI_EVIDENCE_INVALID');
  return {state:'PASS',stage:'complete',exitCode:0,observed:{version:o.version,tree:o.tree,characterClass:o.characterClass,skill:o.skill,life:o.life,dps:o.dps},windows:'NOT_RUN',independentReimport:'NOT_RUN',game1_0:'UNVERIFIED'};
}
