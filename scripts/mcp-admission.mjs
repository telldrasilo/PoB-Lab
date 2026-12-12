// SPDX-License-Identifier: GPL-3.0-only
// Fixed owner-local launcher CLI. No database, network or MCP dispatch.
import {join,isAbsolute} from 'node:path';
import {changeProductAdmission} from '../src/local-ci-admission.mjs';
const action=process.argv[2];
try{
 if(process.platform!=='win32'||process.argv.length!==3||
    !['check','open','close'].includes(action)||!process.env.LOCALAPPDATA||
    !isAbsolute(process.env.LOCALAPPDATA))throw Error('MCP_LOCAL_ONLY');
 console.log(changeProductAdmission(join(process.env.LOCALAPPDATA,'PoB-CI-Host'),action));
}catch(e){
 console.error(['MCP_LOCAL_ONLY','MCP_ADMISSION_ALREADY_OPEN'].includes(e?.message)?e.message:'MCP_LIFECYCLE_STATE_REVIEW');
 process.exitCode=1;
}
