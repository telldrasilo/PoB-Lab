// SPDX-License-Identifier: GPL-3.0-only
// Candidate entry for a *trusted prepared* Linux snapshot. The supervisor
// must supply independently isolated process identity, paths and source/runtime
// invariance checks; this module never opens a network listener or enrolls CI.
import {inspectManaged} from './managed-inspect.mjs';
import {createReadonlyWorker} from './readonly-worker.mjs';
export function createPreparedLinuxReadonlyWorker(environment){
 const trusted=Object.freeze({work:environment.work,parentNamespace:environment.parentNamespace,outerUid:environment.outerUid});
 return createReadonlyWorker({inspect:(input,format)=>inspectManaged(input,format,trusted)});
}
