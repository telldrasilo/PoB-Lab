#requires -Version 5.1
# SPDX-License-Identifier: GPL-3.0-only
# Promote one reviewed experiment host tree through the installed launcher.
[CmdletBinding()]
param(
    [ValidateSet('Check','Apply')][string]$Action='Check',
    [Parameter(Mandatory)][ValidatePattern('^[a-f0-9]{40}$')][string]$Revision,
    [Parameter(Mandatory)][ValidatePattern('^[a-f0-9]{40}$')][string]$ReviewedTree,
    [Parameter(Mandatory)][ValidatePattern('^[a-f0-9]{40}$')][string]$GuestRevision,
    [Parameter(Mandatory)][ValidatePattern('^[A-Za-z0-9_-]{1,1000}$')][string]$GuestReceiptToken
)
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$repo='D:\PoB-Lab-Git'
$previous='8345a0b10c18eb57e0c59ce191e235c09ae23473'
$source=(Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$state=Join-Path $env:LOCALAPPDATA 'PoB-CI-Host'
$program=Join-Path $env:LOCALAPPDATA 'McpLaunchers\PoB-Lab-Managed'
$controller=Join-Path $program 'ManagedPoBLauncher.ps1'
$ps=Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$git=(Get-Command git.exe -CommandType Application | Select-Object -First 1).Source
$node=(Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$utf8=[Text.UTF8Encoding]::new($false,$true)
$lastUpdate=Join-Path $state 'last-update.json'
$binding=Join-Path $state 'poe2-experiment.json'
$legacy=Join-Path $env:LOCALAPPDATA 'McpLaunchers'
$epoch=Join-Path $state 'ci-admission.epoch'
$guard=Join-Path $state 'managed-no-hooks'
. (Join-Path $PSScriptRoot 'DiagnosticsMigration.ps1')
function Run([string]$Exe,[string[]]$Arguments,[int]$Timeout=60){
    Assert-Ordinary $Exe
    if(@($Arguments | Where-Object {$_ -match '["\x00-\x1f]' -or $_.EndsWith('\')}).Count){
        throw 'EXPERIMENT_ARGUMENT_REVIEW'
    }
    $start=[Diagnostics.ProcessStartInfo]::new()
    $start.FileName=$Exe
    $start.Arguments=(@($Arguments | ForEach-Object {'"'+$_+'"'}) -join ' ')
    $start.UseShellExecute=$false;$start.CreateNoWindow=$true
    $start.RedirectStandardInput=$true;$start.RedirectStandardOutput=$true;$start.RedirectStandardError=$true
    foreach($name in @('NODE_OPTIONS','NODE_PATH','GIT_DIR','GIT_WORK_TREE','GIT_INDEX_FILE','GIT_CONFIG_PARAMETERS','GIT_EXEC_PATH','GIT_NAMESPACE')){
        $start.EnvironmentVariables.Remove($name)
    }
    $start.EnvironmentVariables['GIT_TERMINAL_PROMPT']='0'
    $process=[Diagnostics.Process]::Start($start)
    try{
        $process.StandardInput.Close()
        $out=$process.StandardOutput.ReadToEndAsync();$err=$process.StandardError.ReadToEndAsync()
        if(-not $process.WaitForExit($Timeout*1000)){try{$process.Kill()}catch{};throw 'EXPERIMENT_PROCESS_TIMEOUT'}
        if(-not [Threading.Tasks.Task]::WaitAll([Threading.Tasks.Task[]]@($out,$err),5000) -or
            $out.Result.Length -gt 4194304 -or $err.Result.Length -gt 4194304){throw 'EXPERIMENT_OUTPUT_UNVERIFIED'}
        if($process.ExitCode -ne 0){
            if($err.Result.Trim() -cmatch '^\{"result":"POE2_EXPERIMENT_SSH_UNVERIFIED","code":"[A-Z][A-Z0-9_]{1,70}"\}$'){
                [Console]::Error.WriteLine($err.Result.Trim())
            }
            throw 'EXPERIMENT_COMMAND_FAILED'
        }
        return $out.Result.Replace("`r`n","`n").Trim()
    }finally{$process.Dispose()}
}
function Git([string]$Root,[string[]]$Arguments){
    Run $git (@('-c',('core.hooksPath='+$guard),'-c','core.fsmonitor=false','-c','submodule.recurse=false',
       '-c','protocol.ext.allow=never','--no-replace-objects','-C',$Root)+$Arguments)
}
function Controller([string]$Operation){
    Run $ps @('-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','RemoteSigned','-File',$controller,'-Action',$Operation) 120
}
function CheckIdle{
    if((Run $node @((Join-Path $source 'scripts/ci/check-pob-ci-diagnostics.mjs'),'--managed-idle')) -cne 'POB_MANAGED_VM_CI_IDLE' -or
       (Run $node @((Join-Path $repo 'scripts/local-ci-admission.mjs'),'check')) -cne 'POB_CI_QUEUE_IDLE'){throw 'EXPERIMENT_CI_NOT_IDLE'}
}
function AssertHead([string]$Root,[string]$Expected){
    if((Git $Root @('rev-parse','HEAD')) -cne $Expected -or (Git $Root @('status','--porcelain','--untracked-files=all')) -ne '' -or
       (Git $Root @('ls-files','-v')) -cmatch '(?m)^[a-zS] '){throw 'EXPERIMENT_SOURCE_CHANGED'}
}
function SwitchHead([string]$Target){
    $null=Git $repo @('checkout','--detach','--no-overwrite-ignore',$Target)
    AssertHead $repo $Target
}
function CheckPrivateBinding{
    if((Run $ps @('-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',
       (Join-Path $source 'scripts/lib/private-directory.ps1'),'-Mode','CheckFile','-Path',$binding)) -cne 'PRIVATE_ACL_VERIFIED'){
        throw 'EXPERIMENT_BINDING_ACL'
    }
}
Assert-Private $state $true
Assert-Private $guard $true
if(@(Get-ChildItem -LiteralPath $guard -Force).Count){throw 'EXPERIMENT_HOOKS_REVIEW'}
Assert-Ordinary $program $true
Assert-Ordinary $controller
AssertHead $source $Revision
AssertHead $repo $previous
$null=Git $source @('merge-base','--is-ancestor',$previous,$Revision)
# The caller supplies the independently reviewed tree, in addition to the
# host commit. The allowlist is an independent guard against unrelated edits.
if((Git $source @('rev-parse',($Revision+'^{tree}'))) -cne $ReviewedTree){throw 'EXPERIMENT_TREE_REVIEW'}
$changed=@((Git $source @('diff','--name-status','--no-renames','--no-ext-diff','--no-textconv',$previous,$Revision,'--')) -split '\n')
$allowed=@(
    '.github/workflows/ci.yml','.github/workflows/engine-smoke.yml',
    'research/poe2/inspect-process.mjs','research/poe2/windows-readonly-transport.mjs',
    'research/poe2/windows-readonly-transport.test.mjs','research/poe2/run-build-experiment-windows.mjs',
    'research/poe2/build-techniques-index.json','research/poe2/build-techniques.mjs',
    'research/poe2/build-techniques.test.mjs','research/poe2/technique-corpus.md',
    'scripts/check-windows-test-path.mjs','scripts/ci/check-poe2-experiment-transport.mjs',
    'scripts/lib/tunnel-tool-catalog.ps1','scripts/smoke-headless-linux.sh','scripts/test-tunnel-tool-catalog.ps1',
    'scripts/poe2-tunnel-stdio.mjs','scripts/start-graphite-tunnel.ps1',
    'scripts/windows/Install-PobExperiment.ps1','src/poe2-readonly-startup.mjs','src/server.mjs',
    'tests/poe2-readonly-startup.test.mjs','tests/poe2-tunnel-stdio.test.mjs'
)
$packagePaths='\Aresearch/poe2/(?:build-experiment-[a-z0-9-]+(?:\.test)?\.(?:mjs|lua)|techniques/[a-z0-9-]+\.md)\z'
if($changed.Count -gt 48 -or @($changed | Where-Object {
    $_ -cnotmatch '^[AM]\t([A-Za-z0-9./_-]+)$' -or ($Matches[1] -cnotin $allowed -and $Matches[1] -cnotmatch $packagePaths)
 }).Count -ne 0 -or (Git $source @('ls-tree','-r',$Revision)) -match '(?m)^(120000|160000) |\t(?:.*/(?:\.gitattributes|\.gitmodules)|\.gitmodules)$'){
    throw 'EXPERIMENT_PACKAGE_REVIEW'
}
if((File-Hash $binding) -cne 'ABSENT'){throw 'EXPERIMENT_BINDING_EXISTS'}
$checkTransport=Join-Path $source 'scripts/ci/check-poe2-experiment-transport.mjs'
$result=(Run $node @($checkTransport,$GuestReceiptToken,$GuestRevision) 900) | ConvertFrom-Json
if($result.result -cne 'POE2_EXPERIMENT_SSH_REIMPORT_PASS' -or $result.binding.projectRevision -cne $GuestRevision -or
   $result.sourceSha256 -cnotmatch '^[a-f0-9]{64}$' -or $result.artifactSha256 -cnotmatch '^[a-f0-9]{64}$'){
    throw 'EXPERIMENT_TRANSPORT_UNVERIFIED'
}
if($Action -eq 'Check'){
    [ordered]@{result=$result.result;hostRevision=$Revision;reviewedTree=$ReviewedTree;guestRevision=$GuestRevision;
        sourceSha256=$result.sourceSha256;artifactSha256=$result.artifactSha256} | ConvertTo-Json -Compress
    return
}

if($Action -ne 'Apply'){throw 'EXPERIMENT_ACTION_REVIEW'}
$programMutex=[Threading.Mutex]::new($false,('Local\PoB-Lab-Managed-'+$sid+'-Program'))
$lifecycleMutex=[Threading.Mutex]::new($false,('Local\PoB-Lab-Managed-'+$sid+'-Lifecycle'))
$programHeld=$false;$lifecycleHeld=$false;$stopped=$false;$restore=$false;$bindingHash='ABSENT'
$sentinelHash='ABSENT';$updateHash='ABSENT';$updateBytes=$null
$protected=@($controller,(Join-Path $program 'ManagedUpdate.ps1'),(Join-Path $program 'PoBWorkerJob.cs'),
    (Join-Path $repo 'workspace/secrets/pob-ci-host.json'),(Join-Path $repo 'workspace/secrets/mcp-authorization.txt'),
    (Join-Path $repo 'docs/UPSTREAM_LOCK.json'),(Join-Path $repo 'vendor/lua-cli/source-commit.txt'),
    (Join-Path $repo 'vendor/lua-cli/luajit.exe'),(Join-Path $legacy 'pob-tunnel-id.txt'),(Join-Path $legacy 'control-plane-key.dpapi'),
    (Join-Path $env:USERPROFILE '.ssh/known_hosts'),(Join-Path $env:USERPROFILE '.ssh/pob2-build-lab-host'),
    (Join-Path $env:USERPROFILE '.ssh/pob2-readonly-host'),(Join-Path $state 'vm-ci.json'),
    (Join-Path $state 'poe2-readonly.json'),(Join-Path $state 'poe2-build-lab.json'),(Join-Path $state 'managed-lifecycle.enabled'))
$baseline=@{}
function LockLifecycle{
    try{$script:lifecycleHeld=$lifecycleMutex.WaitOne(0)}catch [Threading.AbandonedMutexException]{$script:lifecycleHeld=$true}
    if(-not $lifecycleHeld){throw 'EXPERIMENT_LIFECYCLE_BUSY'}
}
function UnlockLifecycle{
    if($lifecycleHeld){$lifecycleMutex.ReleaseMutex();$script:lifecycleHeld=$false}
}
function AssertStopped{
    if((Controller 'Status') -cne 'STOPPED' -or (Test-Path -LiteralPath $epoch)){throw 'EXPERIMENT_STOP_UNVERIFIED'}
    CheckIdle
}
function AssertActivatedCatalog([bool]$WithExperiment){
    $token=$utf8.GetString((Read-Bytes (Join-Path $repo 'workspace/secrets/mcp-authorization.txt') 4096)).TrimStart([char]0xFEFF).Trim()
    if($token -cnotmatch '^Bearer [A-Za-z0-9_-]{32,}$'){throw 'EXPERIMENT_TOKEN_REVIEW'}
    try{
        $reply=Invoke-RestMethod -Uri 'http://127.0.0.1:8765/mcp' -Method Post -ContentType 'application/json' -Headers @{Authorization=$token} -Body '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}' -TimeoutSec 10 -MaximumRedirection 0
        . (Join-Path $source 'scripts/lib/tunnel-tool-catalog.ps1')
        $null=Assert-PobTunnelToolCatalog -Names @($reply.result.tools | ForEach-Object {$_.name}) -EnableExperiments -EnableImports -EnableLocalCi -EnablePoe2BuildLab -EnablePoe2Experiment:$WithExperiment
        $import=@($reply.result.tools | Where-Object {$_.name -ceq 'pob_import_build'})
        if($import.Count -ne 1 -or -not $import[0].inputSchema.properties.game -or
            (@($import[0].inputSchema.properties.game.enum) -join ',') -cne 'poe1,poe2' -or
            @($import[0].inputSchema.required) -ccontains 'game'){
            throw 'EXPERIMENT_ARCHIVE_CATALOG_UNVERIFIED'
        }
    }catch{throw 'EXPERIMENT_CATALOG_UNVERIFIED'}
}
function AssertProtected{
    foreach($path in $protected){if((File-Hash $path) -cne $baseline[$path]){throw 'EXPERIMENT_PROTECTED_CHANGED'}}
}
function RestoreUpdate{
    $actual=File-Hash $lastUpdate
    if($actual -ceq $updateHash){return}
    if($sentinelHash -ceq 'ABSENT' -or $actual -cne $sentinelHash){throw 'EXPERIMENT_SENTINEL_CHANGED'}
    if($updateHash -ceq 'ABSENT'){[IO.File]::Delete($lastUpdate)}
    else{Write-Bytes $lastUpdate $updateBytes $sentinelHash}
    if((File-Hash $lastUpdate) -cne $updateHash){throw 'EXPERIMENT_SENTINEL_CHANGED'}
}
function RecordRecovery{
    $gate='UNVERIFIED'
    try{
        $actual=File-Hash $lastUpdate
        if($actual -ceq $sentinelHash){$gate='BLOCKED'}
        elseif($actual -ceq $updateHash){
            $recovery=Json-Bytes ([ordered]@{version=1;attempt_id=$attempt;previous_sha=$previous;target_sha=$Revision;
                actual_sha=$null;started_at=$started;finished_at=[DateTime]::UtcNow.ToString('o');stage='START';
                status='RECOVERY_REQUIRED';rollback='FAILED';readiness='NOT_RUN';reason='EXPERIMENT_MIGRATION';
                tests=$null;protected_unchanged='NOT_RUN'})
            Write-Bytes $lastUpdate $recovery $updateHash
            $gate='BLOCKED'
        }
    }finally{
        Write-Bytes (Join-Path $journal 'outcome.json') (Json-Bytes @{state='RECOVERY_REQUIRED';revision=$Revision;launcherGate=$gate})
    }
}
try{
    try{$programHeld=$programMutex.WaitOne(0)}catch [Threading.AbandonedMutexException]{$programHeld=$true}
    if(-not $programHeld){throw 'EXPERIMENT_PROGRAM_BUSY'}
    $expectedStatus='Worker: TRANSPORT_STARTED; revision='+$previous+[char]10+'Admission: OPEN; active RPC=0; LIVE=NOT_VERIFIED'
    if((Controller 'Status') -cne $expectedStatus){throw 'EXPERIMENT_WORKER_NOT_IDLE'}
    AssertHead $source $Revision
    AssertHead $repo $previous
    AssertActivatedCatalog $false
    if((File-Hash $binding) -cne 'ABSENT'){throw 'EXPERIMENT_BINDING_EXISTS'}
    $null=Git $repo @('fetch','--no-tags','--no-write-fetch-head','--no-recurse-submodules','--no-auto-maintenance',$source,$Revision)
    if((Git $repo @('rev-parse',($Revision+'^{tree}'))) -cne $ReviewedTree){throw 'EXPERIMENT_TREE_REVIEW'}
    CheckIdle
    if((Controller 'Status') -cne $expectedStatus){throw 'EXPERIMENT_WORKER_NOT_IDLE'}
    $null=Controller 'Stop'
    $stopped=$true
    LockLifecycle
    AssertStopped
    AssertHead $repo $previous
    foreach($path in $protected){$baseline[$path]=File-Hash $path}
    $updateHash=File-Hash $lastUpdate
    if($updateHash -cne 'ABSENT'){
        $updateBytes=Read-Bytes $lastUpdate 8192
        $update=$utf8.GetString($updateBytes) | ConvertFrom-Json
        if((Sha $updateBytes) -cne $updateHash -or $update.status -cin @('IN_PROGRESS','RECOVERY_REQUIRED')){
            throw 'EXPERIMENT_UPDATE_RECOVERY_REQUIRED'
        }
    }
    $attempt=[Guid]::NewGuid().ToString('N')
    $started=[DateTime]::UtcNow.ToString('o')
    $journal=Join-Path $state ('experiment-install-'+$attempt)
    New-Item -ItemType Directory -Path $journal | Out-Null
    Assert-Private $journal $true
    if($updateBytes){Write-Bytes (Join-Path $journal 'last-update.before.json') $updateBytes}
    $sentinel=Json-Bytes ([ordered]@{version=1;attempt_id=$attempt;previous_sha=$previous;target_sha=$Revision;
        actual_sha=$previous;started_at=$started;finished_at=$null;stage='PREFLIGHT';
        status='IN_PROGRESS';rollback='NOT_RUN';readiness='STOPPED';reason='EXPERIMENT_MIGRATION';tests=$null;protected_unchanged='NOT_RUN'})
    Write-Bytes (Join-Path $journal 'sentinel.json') $sentinel
    $sentinelHash=Sha $sentinel
    $restore=$true
    Write-Bytes $lastUpdate $sentinel $updateHash
    SwitchHead $Revision
    $bytes=Json-Bytes $result.binding
    $bindingHash=Sha $bytes
    Write-Bytes $binding $bytes
    CheckPrivateBinding
    AssertProtected
    Write-Bytes (Join-Path $journal 'binding.json') $bytes
    Write-Bytes (Join-Path $journal 'preflight.json') (Json-Bytes ([ordered]@{
        result=$result.result;hostRevision=$Revision;reviewedTree=$ReviewedTree;guestRevision=$GuestRevision;
        sourceSha256=$result.sourceSha256;artifactSha256=$result.artifactSha256}))
    RestoreUpdate
    UnlockLifecycle
    $stopped=$false
    $ready=Controller 'Start'
    if($ready -cne 'TRANSPORT_STARTED'){throw 'EXPERIMENT_RESTART_UNVERIFIED'}
    AssertActivatedCatalog $true
    if((Run $node @($checkTransport,$GuestReceiptToken,$GuestRevision,'--probe-only') 160) -cne 'POE2_EXPERIMENT_SSH_PROBE_PASS'){
        throw 'EXPERIMENT_TRANSPORT_UNVERIFIED'
    }
    AssertHead $repo $Revision
    AssertProtected
    if((File-Hash $binding) -cne $bindingHash){throw 'EXPERIMENT_BINDING_CHANGED'}
    Write-Bytes (Join-Path $journal 'outcome.json') (Json-Bytes @{state='VERIFIED_RUNNING';revision=$Revision;
        reviewedTree=$ReviewedTree;guestRevision=$GuestRevision})
    $restore=$false
}catch{
    $failure=$_
    if($restore){
        try{
            if(-not $lifecycleHeld){
                if((Controller 'Status') -cne 'STOPPED'){$null=Controller 'Stop'}
                LockLifecycle
            }
            AssertStopped
            $stopped=$true
            AssertProtected
            $current=Git $repo @('rev-parse','HEAD')
            if($current -cnotin @($Revision,$previous)){throw 'EXPERIMENT_SOURCE_CHANGED'}
            AssertHead $repo $current
            $actualBinding=File-Hash $binding
            if($actualBinding -cne 'ABSENT'){
                if($actualBinding -cne $bindingHash){throw 'EXPERIMENT_BINDING_CHANGED'}
                [IO.File]::Delete($binding)
            }
            if($current -cne $previous){SwitchHead $previous}
            RestoreUpdate
            UnlockLifecycle
            $stopped=$false
            $oldReady=Controller 'Start'
            if($oldReady -cne 'TRANSPORT_STARTED'){throw 'EXPERIMENT_PREVIOUS_RESTART_UNVERIFIED'}
            AssertActivatedCatalog $false
            AssertHead $repo $previous
            AssertProtected
            Write-Bytes (Join-Path $journal 'outcome.json') (Json-Bytes @{state='ROLLED_BACK_RUNNING';revision=$previous})
            $restore=$false
        }catch{
            RecordRecovery
            throw 'EXPERIMENT_RECOVERY_REQUIRED'
        }
    }
    throw $failure
}finally{
    UnlockLifecycle
    $lifecycleMutex.Dispose()
    try{
        if($stopped -and -not $restore -and (Controller 'Status') -ceq 'STOPPED'){
            $ready=Controller 'Start'
            if($ready -cnotin @('LOCAL_READY','TRANSPORT_STARTED')){throw 'EXPERIMENT_RESTART_UNVERIFIED'}
        }
    }finally{
        if($programHeld){$programMutex.ReleaseMutex()}
        $programMutex.Dispose()
    }
}
AssertHead $repo $Revision
[ordered]@{result='POE2_EXPERIMENT_HOST_RESTARTED';revision=$Revision;reviewedTree=$ReviewedTree;
    guestRevision=$GuestRevision;state=$ready;attempt=$attempt} | ConvertTo-Json -Compress
