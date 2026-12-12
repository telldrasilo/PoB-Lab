// SPDX-License-Identifier: GPL-3.0-only
// Internal preparation for the existing managed launcher. No CLI, listener,
// startup binding, config write or enrollment. The trusted caller supplies the
// independently accepted identity through the existing transport options.
// Binding still requires admitted pobreadonly/controller/manifests, protected
// host config/key ACLs, a reviewed managed startup migration with rollback,
// actual Windows/combined native and lifecycle checks, and approved activation
// and LIVE acceptance. This configuration report supplies none of those gates.
import {performance} from 'node:perf_hooks';
import {createWindowsReadonlyTransport} from './windows-readonly-transport.mjs';

const hostReasons=new Set(['POB2_WINDOWS_HOST_REQUIRED','POB2_HOST_CONFIG_INVALID','POB2_HOST_COMPONENT_MISSING']);
const transportReasons=new Set(['SPAWN_FAILED','STREAM_FAILED','OUTPUT_LIMIT','TIMEOUT','CLOSE_UNCONFIRMED',
 'NONZERO_EXIT','VM_UNVERIFIED','CONFIG_IDENTITY_MISMATCH','TRANSPORT_UNVERIFIED']);

/**
 * @typedef {{projectRevision:string,codeDigest:string,runtimeDigest:string}} ReadonlyIdentity
 * @typedef {{version:1,game:'poe2',status:'CONFIG_MATCH'|'REFUSED'|'UNVERIFIED',
 * phase:'HOST'|'VM'|'PROBE',reason:string|null,identity:ReadonlyIdentity|null,
 * calculationDispatched:false,attestation:'CONFIG_IDENTITY_ONLY',elapsedMs:number}} HostPreflightResult
 */

/**
 * One bounded VM/configuration probe, with no calculation or automatic retry.
 * The existing resolver can start an enrolled VM; this is not a passive status
 * read. CONFIG_MATCH confirms only the protected manifest's expected identity.
 * It does not verify native readiness, ACLs, pending guest state or activation.
 * @returns {Promise<Readonly<HostPreflightResult>>}
 */
export async function preflightWindowsReadonlyHost(options){
 const started=performance.now();let transport;
 const result=(status,phase,reason,identity=null)=>Object.freeze({version:1,game:'poe2',status,phase,reason,
  identity:identity===null?null:Object.freeze({projectRevision:identity.projectRevision,
   codeDigest:identity.codeDigest,runtimeDigest:identity.runtimeDigest}),
  calculationDispatched:false,attestation:'CONFIG_IDENTITY_ONLY',elapsedMs:Math.max(0,Math.round(performance.now()-started))});
 try{transport=createWindowsReadonlyTransport(options);}
 catch(error){
  const reason=hostReasons.has(error?.message)?error.message:'TRANSPORT_UNVERIFIED';
  return result(reason==='TRANSPORT_UNVERIFIED'?'UNVERIFIED':'REFUSED','HOST',reason);
 }
 try{return result('CONFIG_MATCH','PROBE',null,await transport.probe());}
 catch(error){
  const observed=transport.status();
  const phase=['VM','PROBE'].includes(observed.phase)?observed.phase:'HOST';
  const reason=transportReasons.has(error?.diagnostic)?error.diagnostic:'TRANSPORT_UNVERIFIED';
  return result(['CLOSE_UNCONFIRMED','TRANSPORT_UNVERIFIED'].includes(reason)?'UNVERIFIED':'REFUSED',phase,reason);
 }
}
