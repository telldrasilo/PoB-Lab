#requires -Version 5.1
# Synthetic Windows-only tests. No owner paths, tunnel, VM, real database or credentials.
[CmdletBinding()]
param([switch]$FixtureWorker,[string]$FixtureDirectory)
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$ps=Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
if($FixtureWorker){
    Add-Type -Path (Join-Path $PSScriptRoot 'PoBWorkerJob.cs')
    [PoBLab.WorkerJob]::AttachCurrentWorker()
    $child=Start-Process -FilePath $ps -ArgumentList '-NoProfile -Command "Start-Sleep -Seconds 120"' -PassThru
    if(-not [PoBLab.WorkerJob]::Contains($child.Id)){throw 'JOB_MEMBERSHIP_FAILED'}
    $path=Join-Path $FixtureDirectory 'child.json'
    @{id=$child.Id;ticks=$child.StartTime.ToUniversalTime().Ticks.ToString()} | ConvertTo-Json | Set-Content -LiteralPath ($path+'.tmp') -Encoding UTF8
    [IO.File]::Move(($path+'.tmp'),$path)
    $clock=[Diagnostics.Stopwatch]::StartNew()
    while(-not(Test-Path -LiteralPath (Join-Path $FixtureDirectory 'stop'))){
        if($clock.Elapsed.TotalSeconds -gt 30){exit 2}
        Start-Sleep -Milliseconds 100
    }
    [Environment]::Exit(0)
}
. (Join-Path $PSScriptRoot 'DiagnosticsMigration.ps1')
Start-DxFixture 'Test-ManagedPoBLauncher.ps1'
try{
foreach($name in @('ManagedPoBLauncher.ps1','ManagedUpdate.ps1','Install-ManagedPoBLauncher.ps1','Test-ManagedPoBLauncher.ps1','Recover-PobCiUnitTimeout.ps1','..\start-readonly-mcp.ps1','..\ci\resolve-pob-ci.ps1')){
    $tokens=$null;$errors=$null
    $null=[Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot $name),[ref]$tokens,[ref]$errors)
    if($errors.Count -ne 0){throw ('MANAGED_SYNTAX_FAILED '+$name)}
}
. (Join-Path $PSScriptRoot 'ManagedUpdate.ps1')
$old='a'*40;$target='b'*40
$script:dxPhase='PROFILE'
# Profile remains an internal worker record. An ordinary restart/update keeps
# an existing opt-in; raising the profile on a running worker must refuse.
$legacy=[pscustomobject]@{version=1}
Assert-Equal 'M001' (Resolve-PobRequestedProfile $false $legacy) $false
Assert-Equal 'M002' (Resolve-PobRequestedProfile $false ([pscustomobject]@{poe2Imports=$true})) $true
Assert-Equal 'M003' (Resolve-PobRequestedProfile $true $null) $true
Assert-DxRefusal 'M004' {Resolve-PobRequestedProfile $true $legacy} 'WORKER_PROFILE_MISMATCH'
foreach($bad in @('true',0,1)){
    Assert-DxRefusal 'M005' {Get-PobPoE2Profile ([pscustomobject]@{poe2Imports=$bad})} 'WORKER_PROFILE_REVIEW'
}
$script:dxPhase='DRAIN'
# Virtual monotonic time exercises the real drain loop without a seven-minute
# fixture. The callbacks are test adapters, never a launcher/RPC parameter.
$script:drainNow=0;$script:drainPolls=0
$clock={return $script:drainNow}
$pause={$script:drainNow+=30}
Wait-PobRpcDrain -PoE2Imports $true -Now $clock -Pause $pause -Observe {
    $script:drainPolls++
    return [pscustomobject]@{admission='CLOSED';activeRpc=$(if($script:drainNow -lt 375){1}else{0})}
}
Assert-Equal 'M006' $script:drainNow 390
Assert-Equal 'M007' $script:drainPolls 14
$script:drainNow=0
Assert-DxRefusal 'M008' {
    Wait-PobRpcDrain -PoE2Imports $false -Now $clock -Pause $pause -Observe {[pscustomobject]@{admission='CLOSED';activeRpc=1}}
} 'RPC_DRAIN_TIMEOUT'
Assert-Equal 'M009' $script:drainNow 60
$script:drainNow=0
Assert-DxRefusal 'M010' {
    Wait-PobRpcDrain -PoE2Imports $true -Now $clock -Pause $pause -Observe {[pscustomobject]@{admission='CLOSED';activeRpc=1}}
} 'RPC_DRAIN_TIMEOUT'
Assert-Equal 'M011' $script:drainNow 420
$script:drainNow=0
Assert-DxRefusal 'M012' {
    Wait-PobRpcDrain -PoE2Imports $true -Now $clock -Pause $pause -Observe {[pscustomobject]@{admission='OPEN';activeRpc=0}}
} 'RPC_DRAIN_TIMEOUT'
Assert-DxRefusal 'M013' {
    Wait-PobRpcDrain -PoE2Imports $true -Now $clock -Pause $pause -Observe {[pscustomobject]@{admission='CLOSED';activeRpc='0'}}
} 'POB_MAINTENANCE_UNVERIFIED'
Write-Host 'POB_MANAGED_PROFILE_DRAIN_FIXTURES_OK'
function Reset-Fixture([string]$Mode,[bool]$Running=$true){
    $script:dxPhase=$Mode
    $script:head=$old;$script:mode=$Mode;$script:running=$Running
    $script:snapshot='unchanged';$script:changes=0;$script:last=$null;$script:starts=0
}
function Get-PobRevision{return $script:head}
function Assert-PobUpdateCandidate($Previous,$Target){
    if($script:mode -eq 'WRONG_TARGET'){throw 'UPDATE_TARGET_MISMATCH'}
    Assert-Equal 'M014' $Previous $old
}
function Test-PobWorker{return $script:running}
function Stop-PobWorker{
    if($script:mode -eq 'BUSY'){throw 'CI_BUSY_OR_RECOVERY'}
    if($script:mode -eq 'DRAIN_TIMEOUT'){throw 'RPC_DRAIN_TIMEOUT'}
    $script:running=$false
}
function Assert-PobStopped{if($script:running){throw 'POB_STOP_UNVERIFIED'}}
function Get-PobProtectedSnapshot{return $script:snapshot}
function Set-PobRevision($Revision){$script:head=$Revision;$script:changes++}
function Test-PobRuntime{
    if($script:mode -eq 'TEST_FAILURE'){throw 'UPDATE_TESTS_FAILED'}
    if($script:mode -eq 'PROTECTED_CHANGE'){$script:snapshot='changed'}
    return @{tests=2;pass=2;fail=0;skipped=0;cancelled=0;todo=0}
}
function Start-PobWorker{
    $script:starts++
    if($script:head -ceq $target){
        if($script:mode -eq 'START_FAILURE'){throw 'UPDATE_START_FAILED'}
        if($script:mode -eq 'START_TIMEOUT'){throw 'UPDATE_START_TIMEOUT'}
    }
    $script:running=$true
    return 'LOCAL_READY'
}
function Write-PobUpdateReceipt($Receipt){$script:last=$Receipt | ConvertTo-Json -Depth 6 | ConvertFrom-Json}
Reset-Fixture 'SUCCESS'
Invoke-PobReviewedUpdate $target
Assert-Equal 'M015' $script:last.status 'OFFLINE_PASS';Assert-Equal 'M016' $script:last.actual_sha $target
Assert-Equal 'M017' $script:last.readiness 'LOCAL_READY';Assert-Equal 'M018' $script:changes 1
Assert-Equal 'M019' $script:last.tests.pass 2;Assert-Equal 'M020' $script:last.protected_unchanged 'PASS'
Reset-Fixture 'STOPPED' $false
Invoke-PobReviewedUpdate $target
Assert-Equal 'M021' $script:last.status 'OFFLINE_PASS';Assert-Equal 'M022' $script:last.readiness 'STOPPED';Assert-Equal 'M023' $script:starts 0
Reset-Fixture 'BUSY'
Invoke-PobReviewedUpdate $target
Assert-Equal 'M024' $script:last.status 'DEFERRED';Assert-Equal 'M025' $script:changes 0;Assert-Equal 'M026' $script:running $true
Reset-Fixture 'DRAIN_TIMEOUT'
Invoke-PobReviewedUpdate $target
Assert-Equal 'M027' $script:last.status 'RECOVERY_REQUIRED';Assert-Equal 'M028' $script:changes 0
Reset-Fixture 'TEST_FAILURE'
Invoke-PobReviewedUpdate $target
Assert-Equal 'M029' $script:last.status 'FAILED';Assert-Equal 'M030' $script:last.rollback 'RESTORED'
Assert-Equal 'M031' $script:last.actual_sha $old;Assert-Equal 'M032' $script:running $true;Assert-Equal 'M033' $script:changes 2
Reset-Fixture 'START_FAILURE'
Invoke-PobReviewedUpdate $target
Assert-Equal 'M034' $script:last.rollback 'RESTORED';Assert-Equal 'M035' $script:head $old;Assert-Equal 'M036' $script:running $true
Reset-Fixture 'START_TIMEOUT'
Invoke-PobReviewedUpdate $target
Assert-Equal 'M037' $script:last.status 'RECOVERY_REQUIRED';Assert-Equal 'M038' $script:changes 1
Reset-Fixture 'PROTECTED_CHANGE'
Invoke-PobReviewedUpdate $target
Assert-Equal 'M039' $script:last.status 'RECOVERY_REQUIRED';Assert-Equal 'M040' $script:last.protected_unchanged 'FAIL';Assert-Equal 'M041' $script:changes 1
Reset-Fixture 'WRONG_TARGET'
Invoke-PobReviewedUpdate $target
Assert-Equal 'M042' $script:last.status 'FAILED';Assert-Equal 'M043' $script:changes 0;Assert-Equal 'M044' $script:running $true
Write-Host 'POB_MANAGED_TRANSACTION_FIXTURES_OK; count=9'
$script:dxPhase='PROGRAM_SWAP'
# Exercise the real three-file swap on disposable data; no installed launcher.
$swapRoot=Join-Path ([IO.Path]::GetTempPath()) ('pob-program-swap-'+[guid]::NewGuid().ToString('N'))
$source=Join-Path $swapRoot 'source'
$programFixture=Join-Path $swapRoot 'program'
$programFiles=@('ManagedPoBLauncher.ps1','ManagedUpdate.ps1','PoBWorkerJob.cs')
New-Item -ItemType Directory -Path $source,$programFixture -Force | Out-Null
try{
    foreach($name in $programFiles){
        [IO.File]::WriteAllText((Join-Path $source $name),'new-'+$name)
        [IO.File]::WriteAllText((Join-Path $programFixture $name),'old-'+$name)
    }
    Assert-DxRefusal 'M045' {Install-PobStoppedProgram $source $programFixture $programFiles {throw 'FIXTURE_PREFLIGHT_FAILED'}} 'FIXTURE_PREFLIGHT_FAILED'
    foreach($name in $programFiles){
        Assert-Equal 'M046' ([IO.File]::ReadAllText((Join-Path $programFixture $name))) ('old-'+$name)
    }
    $prior=Install-PobStoppedProgram $source $programFixture $programFiles {param($stage) Assert-Equal 'M047' ([IO.File]::ReadAllText((Join-Path $stage $programFiles[0]))) ('new-'+$programFiles[0])}
    foreach($name in $programFiles){
        Assert-Equal 'M048' ([IO.File]::ReadAllText((Join-Path $programFixture $name))) ('new-'+$name)
        Assert-Equal 'M049' ([IO.File]::ReadAllText((Join-Path $prior $name))) ('old-'+$name)
    }
    Write-Host 'POB_MANAGED_STOPPED_PROGRAM_SWAP_OK'
}finally{Remove-Item -LiteralPath $swapRoot -Recurse -Force}
$script:dxPhase='DESCENDANTS'
# Actual native child containment (adapted from LF Test-WorkerJob).
$dir=Join-Path ([IO.Path]::GetTempPath()) ('pob-job-test-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $dir | Out-Null
$worker=$null;$child=$null
try{
    $arg='-NoProfile -File "'+$PSCommandPath+'" -FixtureWorker -FixtureDirectory "'+$dir+'"'
    $worker=Start-Process -FilePath $ps -ArgumentList $arg -PassThru
    $path=Join-Path $dir 'child.json';$clock=[Diagnostics.Stopwatch]::StartNew()
    while(-not(Test-Path -LiteralPath $path -PathType Leaf)){
        if($worker.HasExited -or $clock.Elapsed.TotalSeconds -gt 20){throw 'SYNTHETIC_WORKER_START_FAILED'}
        Start-Sleep -Milliseconds 100
    }
    $record=Get-Content -LiteralPath $path -Raw | ConvertFrom-Json
    $child=[Diagnostics.Process]::GetProcessById([int]$record.id)
    if($child.StartTime.ToUniversalTime().Ticks.ToString() -cne $record.ticks -or $child.HasExited){throw 'SYNTHETIC_CHILD_IDENTITY_MISMATCH'}
    $null=$child.Handle
    New-Item -ItemType File -Path (Join-Path $dir 'stop') | Out-Null
    if(-not $worker.WaitForExit(15000) -or $worker.ExitCode -ne 0){throw 'SYNTHETIC_WORKER_STOP_TIMEOUT'}
    if(-not $child.WaitForExit(15000)){throw 'SYNTHETIC_DESCENDANT_NOT_TERMINATED'}
    Write-Host 'POB_WINDOWS_JOB_DESCENDANT_CLEANUP_OK'
}catch{Save-DxFailure $_;throw}finally{
    if($null -ne $worker){
        if(-not $worker.HasExited){$worker.Kill();$null=$worker.WaitForExit(5000)}
        $worker.Dispose()
    }
    if($null -ne $child){$child.Dispose()}
    Remove-Item -LiteralPath $dir -Recurse -Force
}
}catch{
    Save-DxFailure $_
    exit 1
}
