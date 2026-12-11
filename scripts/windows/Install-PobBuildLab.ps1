#requires -Version 5.1
# SPDX-License-Identifier: GPL-3.0-only
# Promote one exact PoE 2 host candidate through the installed launcher.
[CmdletBinding(DefaultParameterSetName='BuildLab')]
param(
    [ValidateSet('Preflight','Check','Apply')][string]$Action='Check',
    [Parameter(Mandatory)][ValidatePattern('^[a-f0-9]{40}$')][string]$Revision,
    [ValidatePattern('^[A-Za-z0-9_-]{1,1024}$')][string]$GuestReceiptToken,
    [Parameter(ParameterSetName='BuildLab')][string]$BuildLabCandidate,
    [Parameter(ParameterSetName='Archive')][string]$ArchiveCandidate,
    [Parameter(ParameterSetName='Tunnel')][string]$TunnelCandidate
)
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$repo='D:\PoB-Lab-Git'
$archive=$PSBoundParameters.ContainsKey('ArchiveCandidate')
$tunnel=$PSBoundParameters.ContainsKey('TunnelCandidate')
$requireArchive=$archive -or $tunnel
$externalBuildLab=$PSBoundParameters.ContainsKey('BuildLabCandidate')
$buildLabRevision='0d6df92261c0876f3b7a3b642a870d8437c33c65'
$archiveRevision='f7003efc5bd1453b01197ab20ca465633ccbdfa8'
if($archive -and $Revision -cne $archiveRevision){throw 'ARCHIVE_HOST_REVISION_REVIEW'}
if($tunnel -and $Revision -cne '8345a0b10c18eb57e0c59ce191e235c09ae23473'){throw 'POE2_TUNNEL_REVISION_REVIEW'}
if($externalBuildLab -and $Revision -cne $buildLabRevision){throw 'BUILD_LAB_HOST_REVISION_REVIEW'}
$previous=if($tunnel){$archiveRevision}elseif($archive){$buildLabRevision}else{'68fa247f92c362bc1220e8de6ec51b3e4e41ff83'}
$candidate=if($tunnel){$TunnelCandidate}elseif($archive){$ArchiveCandidate}elseif($externalBuildLab){$BuildLabCandidate}else{Join-Path $PSScriptRoot '../..'}
$source=(Resolve-Path -LiteralPath $candidate).Path
$guestProfile=if($requireArchive){'POE2_ARCHIVE'}else{'POE2_BUILD_LAB'}
$profile=if($tunnel){'POE2_TUNNEL'}else{$guestProfile}
$state=Join-Path $env:LOCALAPPDATA 'PoB-CI-Host'
$program=Join-Path $env:LOCALAPPDATA 'McpLaunchers\PoB-Lab-Managed'
$controller=Join-Path $program 'ManagedPoBLauncher.ps1'
$ps=Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$git=(Get-Command git.exe -CommandType Application | Select-Object -First 1).Source
$node=(Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$utf8=[Text.UTF8Encoding]::new($false,$true)
$lastUpdate=Join-Path $state 'last-update.json'
$buildLabBinding=Join-Path $state 'poe2-build-lab.json'
$readOnlyBinding=Join-Path $state 'poe2-readonly.json'
$binding=if($requireArchive){$readOnlyBinding}else{$buildLabBinding}
$preservedBinding=if($requireArchive){$buildLabBinding}else{$readOnlyBinding}
$epoch=Join-Path $state 'ci-admission.epoch'
$guard=Join-Path $state 'managed-no-hooks'
. (Join-Path $PSScriptRoot 'DiagnosticsMigration.ps1')
function Run([string]$Exe,[string[]]$Arguments,[int]$Timeout=60){
    Assert-Ordinary $Exe
    if(@($Arguments | Where-Object {$_ -match '["\x00-\x1f]' -or $_.EndsWith('\')}).Count){
        throw 'BUILD_LAB_ARGUMENT_REVIEW'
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
        if(-not $process.WaitForExit($Timeout*1000)){try{$process.Kill()}catch{};throw 'BUILD_LAB_PROCESS_TIMEOUT'}
        if(-not [Threading.Tasks.Task]::WaitAll([Threading.Tasks.Task[]]@($out,$err),5000) -or
            $out.Result.Length -gt 4194304 -or $err.Result.Length -gt 4194304){throw 'BUILD_LAB_OUTPUT_UNVERIFIED'}
        if($process.ExitCode -ne 0){
            if($err.Result.Trim() -cmatch '^\{"result":"POE2_(BUILD_LAB|ARCHIVE)_SSH_UNVERIFIED","phase":"[A-Z_]+","code":"[A-Z0-9_]+"\}$'){
                [Console]::Error.WriteLine($err.Result.Trim())
            }
            throw 'BUILD_LAB_COMMAND_FAILED'
        }
        return $out.Result.Replace("`r`n","`n").Trim()
    }finally{$process.Dispose()}
}
function Git([string]$Root,[string[]]$Arguments){
    Run $git (@('-c',('core.hooksPath='+$guard),'-c','core.fsmonitor=false','-c','submodule.recurse=false',
       '-c','protocol.ext.allow=never','--no-replace-objects','-C',$Root)+$Arguments)
}
function Controller([string]$Operation){
    try{
        Run $ps @('-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','RemoteSigned','-File',$controller,'-Action',$Operation) 120
    }catch{
        [Console]::Error.WriteLine('POE2_HOST_CONTROLLER_'+$Operation.ToUpperInvariant())
        throw
    }
}
function CheckIdle{
    if((Run $node @((Join-Path $source 'scripts/ci/check-pob-ci-diagnostics.mjs'),'--managed-idle')) -cne 'POB_MANAGED_VM_CI_IDLE' -or
       (Run $node @((Join-Path $repo 'scripts/local-ci-admission.mjs'),'check')) -cne 'POB_CI_QUEUE_IDLE'){throw 'BUILD_LAB_CI_NOT_IDLE'}
}
function AssertHead([string]$Root,[string]$Expected){
    if((Git $Root @('rev-parse','HEAD')) -cne $Expected -or (Git $Root @('status','--porcelain','--untracked-files=all')) -ne '' -or
       (Git $Root @('ls-files','-v')) -cmatch '(?m)^[a-zS] '){throw 'BUILD_LAB_SOURCE_CHANGED'}
}
function SwitchHead([string]$Target){
    $null=Git $repo @('checkout','--detach','--no-overwrite-ignore',$Target)
    AssertHead $repo $Target
}
function CheckPrivateBinding{
    if((Run $ps @('-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',
       (Join-Path $source 'scripts/lib/private-directory.ps1'),'-Mode','CheckFile','-Path',$binding)) -cne 'PRIVATE_ACL_VERIFIED'){
        throw 'BUILD_LAB_BINDING_ACL'
    }
}
Assert-Private $state $true
Assert-Private $guard $true
if(@(Get-ChildItem -LiteralPath $guard -Force).Count){throw 'BUILD_LAB_HOOKS_REVIEW'}
Assert-Ordinary $program $true
Assert-Ordinary $controller
Assert-Ordinary $source $true
AssertHead $source $Revision
AssertHead $repo $previous
$null=Git $source @('merge-base','--is-ancestor',$previous,$Revision)
$changed=@((Git $source @('diff','--name-status','--no-renames','--no-ext-diff','--no-textconv',$previous,$Revision,'--')) -split '\n')
$allowed=@(
    'research/poe2/build-lab-ci.mjs','research/poe2/build-lab-plan.mjs','research/poe2/build-lab-service.mjs',
    'research/poe2/build-lab-service.test.mjs','research/poe2/engine-profile.mjs','research/poe2/import-adapter.mjs',
    'research/poe2/import-build.mjs','research/poe2/inspection-result.mjs','research/poe2/native-declarations.mjs',
    'research/poe2/native-declarations.test.mjs','research/poe2/readonly-worker.mjs','research/poe2/ssh-readonly-protocol.mjs',
    'research/poe2/structure-result.mjs','research/poe2/windows-readonly-transport.mjs',
    'scripts/ci/check-poe2-build-lab-transport.mjs','scripts/lib/tunnel-tool-catalog.ps1','scripts/test-tunnel-tool-catalog.ps1',
    'scripts/windows/Install-PobBuildLab.ps1','src/poe2-readonly-startup.mjs','src/server.mjs','tests/poe2-import-routing.test.mjs'
)
if($tunnel){
    $allowed=@('scripts/start-graphite-tunnel.ps1','scripts/poe2-tunnel-stdio.mjs','tests/poe2-tunnel-stdio.test.mjs')
    Assert-Private $preservedBinding
    CheckPrivateBinding
}elseif($archive){
    $allowed=@(
        'research/poe2/import-adapter.mjs','research/poe2/native-declarations.mjs','research/poe2/native-declarations.test.mjs',
        'research/poe2/windows-readonly-transport.mjs','scripts/ci/check-poe2-archive-transport.mjs',
        'src/poe2-readonly-startup.mjs','src/server.mjs'
    )
    Assert-Private $preservedBinding
}
if($changed.Count -ne $allowed.Count -or @($changed | Where-Object {
    $_ -cnotmatch '^[AM]\t(.+)$' -or $Matches[1] -cnotin $allowed
 }).Count -ne 0 -or (Git $source @('ls-tree','-r',$Revision)) -match '(?m)^(120000|160000) |\t.+/(\.gitattributes|\.gitmodules)$'){
    throw 'BUILD_LAB_PACKAGE_REVIEW'
}
if(-not $tunnel -and (File-Hash $binding) -cne 'ABSENT'){throw 'BUILD_LAB_BINDING_EXISTS'}
if($Action -eq 'Preflight'){
    [ordered]@{result=($profile+'_HOST_PREFLIGHT');installedRevision=$previous;hostRevision=$Revision} | ConvertTo-Json -Compress
    return
}
if(-not $GuestReceiptToken){throw 'POE2_GUEST_RECEIPT_REQUIRED'}
$transportScript=if($requireArchive){'scripts/ci/check-poe2-archive-transport.mjs'}else{'scripts/ci/check-poe2-build-lab-transport.mjs'}
$checkTransport=Join-Path $source $transportScript
$result=(Run $node @($checkTransport,$GuestReceiptToken) 1800) | ConvertFrom-Json
if($result.result -cne ($guestProfile+'_SSH_REIMPORT_PASS')){throw 'BUILD_LAB_TRANSPORT_UNVERIFIED'}
$bindingBytes=Json-Bytes $result.binding
if($tunnel -and (File-Hash $binding) -cne (Sha $bindingBytes)){throw 'ARCHIVE_BINDING_UNVERIFIED'}
if($Action -eq 'Check'){
    $checked=[ordered]@{result=$result.result;hostRevision=$Revision}
    if($requireArchive){$checked['snapshots']=$result.results}
    else{$checked['base']=$result.base;$checked['full']=$result.full}
    $checked | ConvertTo-Json -Depth 5 -Compress
    return
}
if($Action -ne 'Apply'){throw 'POE2_HOST_ACTION_REVIEW'}

$programMutex=[Threading.Mutex]::new($false,('Local\PoB-Lab-Managed-'+$sid+'-Program'))
$lifecycleMutex=[Threading.Mutex]::new($false,('Local\PoB-Lab-Managed-'+$sid+'-Lifecycle'))
$programHeld=$false;$lifecycleHeld=$false;$stopped=$false;$restore=$false;$bindingHash='ABSENT'
$sentinelHash='ABSENT';$updateHash='ABSENT';$updateBytes=$null
$protected=@($controller,(Join-Path $program 'ManagedUpdate.ps1'),(Join-Path $program 'PoBWorkerJob.cs'),
    (Join-Path $repo 'workspace/secrets/pob-ci-host.json'),(Join-Path $repo 'workspace/secrets/mcp-authorization.txt'),
    (Join-Path $state 'vm-ci.json'),$preservedBinding,(Join-Path $state 'managed-lifecycle.enabled'))
if($tunnel){$protected+=$binding}
$baseline=@{}
function LockLifecycle{
    try{$script:lifecycleHeld=$lifecycleMutex.WaitOne(0)}catch [Threading.AbandonedMutexException]{$script:lifecycleHeld=$true}
    if(-not $lifecycleHeld){throw 'BUILD_LAB_LIFECYCLE_BUSY'}
}
function UnlockLifecycle{
    if($lifecycleHeld){$lifecycleMutex.ReleaseMutex();$script:lifecycleHeld=$false}
}
function AssertStopped{
    if((Controller 'Status') -cne 'STOPPED' -or (Test-Path -LiteralPath $epoch)){throw 'BUILD_LAB_STOP_UNVERIFIED'}
    CheckIdle
}
function AssertActivatedCatalog([switch]$RequireArchive){
    $token=$utf8.GetString((Read-Bytes (Join-Path $repo 'workspace/secrets/mcp-authorization.txt') 4096)).TrimStart([char]0xFEFF).Trim()
    if($token -cnotmatch '^Bearer [A-Za-z0-9_-]{32,}$'){throw 'BUILD_LAB_TOKEN_REVIEW'}
    $reply=Invoke-RestMethod -Uri 'http://127.0.0.1:8765/mcp' -Method Post -ContentType 'application/json' -Headers @{Authorization=$token} -Body '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}' -TimeoutSec 10 -MaximumRedirection 0
    . (Join-Path $source 'scripts/lib/tunnel-tool-catalog.ps1')
    $null=Assert-PobTunnelToolCatalog -Names @($reply.result.tools | ForEach-Object {$_.name}) -EnableExperiments -EnableImports -EnableLocalCi -EnablePoe2BuildLab
    if($RequireArchive){
        $import=@($reply.result.tools | Where-Object name -ceq 'pob_import_build')[0]
        if(($import.inputSchema.properties.game.enum -join ',') -cne 'poe1,poe2' -or
           'game' -cin $import.inputSchema.required){throw 'ARCHIVE_HOST_CATALOG_UNVERIFIED'}
    }
}
function AssertProtected{
    foreach($path in $protected){if((File-Hash $path) -cne $baseline[$path]){throw 'BUILD_LAB_PROTECTED_CHANGED'}}
}
function RestoreUpdate{
    $actual=File-Hash $lastUpdate
    if($actual -ceq $updateHash){return}
    if($sentinelHash -ceq 'ABSENT' -or $actual -cne $sentinelHash){throw 'BUILD_LAB_SENTINEL_CHANGED'}
    if($updateHash -ceq 'ABSENT'){[IO.File]::Delete($lastUpdate)}
    else{Write-Bytes $lastUpdate $updateBytes $sentinelHash}
    if((File-Hash $lastUpdate) -cne $updateHash){throw 'BUILD_LAB_SENTINEL_CHANGED'}
}
function RecordRecovery{
    $gate='UNVERIFIED'
    try{
        $actual=File-Hash $lastUpdate
        if($actual -ceq $sentinelHash){$gate='BLOCKED'}
        elseif($actual -ceq $updateHash){
            $recovery=Json-Bytes ([ordered]@{version=1;attempt_id=$attempt;previous_sha=$previous;target_sha=$Revision;
                actual_sha=$null;started_at=$started;finished_at=[DateTime]::UtcNow.ToString('o');stage='START';
                status='RECOVERY_REQUIRED';rollback='FAILED';readiness='NOT_RUN';reason='BUILD_LAB_MIGRATION';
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
    if(-not $programHeld){throw 'BUILD_LAB_PROGRAM_BUSY'}
    if(-not (Controller 'Status').StartsWith('Worker: ')){throw 'BUILD_LAB_WORKER_NOT_RUNNING'}
    $null=Git $repo @('fetch','--no-tags','--no-write-fetch-head','--no-recurse-submodules','--no-auto-maintenance',$source,$Revision)
    CheckIdle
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
            throw 'BUILD_LAB_UPDATE_RECOVERY_REQUIRED'
        }
    }
    $attempt=[Guid]::NewGuid().ToString('N')
    $started=[DateTime]::UtcNow.ToString('o')
    $journalPrefix=if($tunnel){'tunnel-install-'}elseif($archive){'archive-install-'}else{'build-lab-install-'}
    $journal=Join-Path $state ($journalPrefix+$attempt)
    New-Item -ItemType Directory -Path $journal | Out-Null
    Assert-Private $journal $true
    if($updateBytes){Write-Bytes (Join-Path $journal 'last-update.before.json') $updateBytes}
    $sentinel=Json-Bytes ([ordered]@{version=1;attempt_id=$attempt;previous_sha=$previous;target_sha=$Revision;
        actual_sha=$previous;started_at=$started;finished_at=$null;stage='PREFLIGHT';
        status='IN_PROGRESS';rollback='NOT_RUN';readiness='STOPPED';reason='BUILD_LAB_MIGRATION';tests=$null;protected_unchanged='NOT_RUN'})
    Write-Bytes (Join-Path $journal 'sentinel.json') $sentinel
    $sentinelHash=Sha $sentinel
    $restore=$true
    Write-Bytes $lastUpdate $sentinel $updateHash
    SwitchHead $Revision
    $bindingHash=Sha $bindingBytes
    if(-not $tunnel){Write-Bytes $binding $bindingBytes}
    CheckPrivateBinding
    if((File-Hash $binding) -cne $bindingHash){throw 'BUILD_LAB_BINDING_CHANGED'}
    AssertProtected
    if(-not $tunnel){Write-Bytes (Join-Path $journal 'binding.json') $bindingBytes}
    RestoreUpdate
    UnlockLifecycle
    $stopped=$false
    $ready=Controller 'Start'
    if($ready -cne 'TRANSPORT_STARTED'){throw 'BUILD_LAB_RESTART_UNVERIFIED'}
    AssertActivatedCatalog -RequireArchive:$requireArchive
    if((Run $node @($checkTransport,$GuestReceiptToken,'--probe-only') 160) -cne ($guestProfile+'_SSH_PROBE_PASS')){
        throw 'BUILD_LAB_TRANSPORT_UNVERIFIED'
    }
    AssertHead $repo $Revision
    CheckPrivateBinding
    if((File-Hash $binding) -cne $bindingHash){throw 'BUILD_LAB_BINDING_CHANGED'}
    AssertProtected
    Write-Bytes (Join-Path $journal 'outcome.json') (Json-Bytes @{state='VERIFIED_RUNNING';revision=$Revision})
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
            if($current -cnotin @($Revision,$previous)){throw 'BUILD_LAB_SOURCE_CHANGED'}
            AssertHead $repo $current
            $actualBinding=File-Hash $binding
            if(-not $tunnel -and $actualBinding -cne 'ABSENT'){
                if($actualBinding -cne $bindingHash){throw 'BUILD_LAB_BINDING_CHANGED'}
                [IO.File]::Delete($binding)
            }
            if($current -cne $previous){SwitchHead $previous}
            RestoreUpdate
            UnlockLifecycle
            $stopped=$false
            $oldReady=Controller 'Start'
            if($oldReady -cne 'TRANSPORT_STARTED'){throw 'BUILD_LAB_PREVIOUS_RESTART_UNVERIFIED'}
            if($requireArchive){AssertActivatedCatalog -RequireArchive:$tunnel}
            Write-Bytes (Join-Path $journal 'outcome.json') (Json-Bytes @{state='ROLLED_BACK_RUNNING';revision=$previous})
            $restore=$false
        }catch{
            RecordRecovery
            throw 'BUILD_LAB_RECOVERY_REQUIRED'
        }
    }
    throw $failure
}finally{
    UnlockLifecycle
    $lifecycleMutex.Dispose()
    try{
        if($stopped -and -not $restore -and (Controller 'Status') -ceq 'STOPPED'){
            $ready=Controller 'Start'
            if($ready -cnotin @('LOCAL_READY','TRANSPORT_STARTED')){throw 'BUILD_LAB_RESTART_UNVERIFIED'}
        }
    }finally{
        if($programHeld){$programMutex.ReleaseMutex()}
        $programMutex.Dispose()
    }
}
AssertHead $repo $Revision
[ordered]@{result=($profile+'_HOST_RESTARTED');revision=$Revision;state=$ready;attempt=$attempt} | ConvertTo-Json -Compress
