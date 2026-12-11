// SPDX-License-Identifier: GPL-3.0-only
// Fixed Windows qualification entry, started by the MSVC/Job supervisor.
// Hosted public results have separate markers from the disconnected run.
import {compareMigrationRecords} from './migration-1_0-evidence.mjs';
import {openWindowsMigrationRuntime,openWindowsHostedMigrationRuntime} from './windows-qualification-runtime.mjs';

const [revision,...extra]=process.argv.slice(2);
const hosted=extra.length===1&&extra[0]==='--hosted-public';
if(extra.length&&!hosted)throw Error('POB2_WIN_ENV_INVALID');
const runtime=await (hosted?openWindowsHostedMigrationRuntime(revision):openWindowsMigrationRuntime(revision));
function emit(report){
 console.log(JSON.stringify(hosted?{
  ...report,result:report.result.replace('POB2_MIGRATION_1_0_','POB2_HOSTED_PUBLIC_MIGRATION_1_0_'),
  environment:'GITHUB_HOSTED_PUBLIC',networkIsolation:'NOT_ASSERTED'
 }:report));
}
const capture=await runtime.capture();
const reimport=await runtime.reimport(capture.generated);
const evidence=compareMigrationRecords(capture.stdout,reimport.stdout,capture.generated);
await runtime.verify();
emit({
 result:'POB2_MIGRATION_1_0_COLD_REIMPORT_PASS',platform:'win32-x64',revision,
 runtimeSha256:runtime.runtimeSha256,...evidence
});
const gem=await runtime.qualifyGemComparison(capture.stdout,reimport.stdout,capture.generated);
await runtime.verify();
emit({...gem,revision,runtimeSha256:runtime.runtimeSha256});
