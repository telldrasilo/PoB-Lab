// SPDX-License-Identifier: GPL-3.0-only
// Private SSH framing only; the existing worker request is an unchanged body.
// Expected identity is an equality guard, never a release or path selector.
import {MAX_WORKER_REQUEST} from './readonly-worker.mjs';

const prefix='POB2_READONLY_EXPECT_V1 ';
export const READONLY_INSPECTION_HEADER_BYTES=prefix.length+40+1+64+1+64+1;
export const MAX_READONLY_INSPECTION=READONLY_INSPECTION_HEADER_BYTES+MAX_WORKER_REQUEST;
const invalid=()=>Error('POB2_WORKER_PROTOCOL_INVALID');
function identityHeader(identity){
 if(!identity||typeof identity.projectRevision!=='string'||!/^[a-f0-9]{40}$/.test(identity.projectRevision)||
  ['codeDigest','runtimeDigest'].some(k=>typeof identity[k]!=='string'||!/^[a-f0-9]{64}$/.test(identity[k])))throw invalid();
 return Buffer.from(prefix+identity.projectRevision+' '+identity.codeDigest+' '+identity.runtimeDigest+'\n','ascii');
}

export function encodeReadonlyInspection(identity,body){
 if(!Buffer.isBuffer(body)||!body.length||body.length>MAX_WORKER_REQUEST)throw invalid();
 return Buffer.concat([identityHeader(identity),body]);
}

export function decodeReadonlyInspection(frame,identity){
 if(!Buffer.isBuffer(frame)||frame.length<=READONLY_INSPECTION_HEADER_BYTES||frame.length>MAX_READONLY_INSPECTION)throw invalid();
 const expected=identityHeader(identity);
 if(!frame.subarray(0,READONLY_INSPECTION_HEADER_BYTES).equals(expected))throw Error('POB2_GUEST_IDENTITY_MISMATCH');
 return Buffer.from(frame.subarray(READONLY_INSPECTION_HEADER_BYTES));
}
