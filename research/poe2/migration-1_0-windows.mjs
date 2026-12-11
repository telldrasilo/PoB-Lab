// SPDX-License-Identifier: GPL-3.0-only
// Operator-only entry in the disconnected Windows guest, started by the
// MSVC/Job supervisor after the fixed public sources have been verified.
import {compareMigrationRecords} from './migration-1_0-evidence.mjs';
import {openWindowsMigrationRuntime} from './windows-qualification-runtime.mjs';

const [revision,...extra]=process.argv.slice(2);
if(extra.length)throw Error('POB2_WIN_ENV_INVALID');
const runtime=await openWindowsMigrationRuntime(revision);
const capture=await runtime.capture();
const reimport=await runtime.reimport(capture.generated);
const evidence=compareMigrationRecords(capture.stdout,reimport.stdout,capture.generated);
await runtime.verify();
console.log(JSON.stringify({
 result:'POB2_MIGRATION_1_0_COLD_REIMPORT_PASS',platform:'win32-x64',revision,
 runtimeSha256:runtime.runtimeSha256,...evidence
}));
const gem=await runtime.qualifyGemComparison(capture.stdout,reimport.stdout,capture.generated);
await runtime.verify();
console.log(JSON.stringify({...gem,revision,runtimeSha256:runtime.runtimeSha256}));
