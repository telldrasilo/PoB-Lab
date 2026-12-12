#requires -Version 5.1
# SPDX-License-Identifier: GPL-3.0-only
# Owner-local replacement. No remote update request, new secret or service.
[CmdletBinding()]
param(
    [ValidateSet('Menu','Preflight','Enroll','Unenroll','Start','Stop','Restart','Status','Update','LastUpdate','Ubuntu','Worker')]
    [string]$Action='Menu',
    [string]$ApprovedRevision='',
    [string]$Epoch='',
    [switch]$EnablePoE2Imports
)
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
# Normal managed starts request both games; worker flags remain explicit.
if($Action -cne 'Worker' -and -not $PSBoundParameters.ContainsKey('EnablePoE2Imports')){$EnablePoE2Imports=$true}
$repo='D:\PoB-Lab-Git'
$program=$PSScriptRoot
$scriptFile=$PSCommandPath
$state=Join-Path $env:LOCALAPPDATA 'PoB-CI-Host'
$legacy=Join-Path $env:LOCALAPPDATA 'McpLaunchers'
$marker=Join-Path $state 'managed-lifecycle.enabled'
$epochFile=Join-Path $state 'mcp-admission.epoch'
$workerFile=Join-Path $state 'managed-worker.json'
$receiptFile=Join-Path $state 'last-update.json'
$hooks=Join-Path $state 'managed-no-hooks'
$tokenFile=Join-Path $repo 'workspace\secrets\mcp-authorization.txt'
$configFile=Join-Path $repo 'workspace\secrets\pob-ci-host.json'
$poe2ConfigFile=Join-Path $state 'poe2-readonly.json'
$keyFile=Join-Path $legacy 'control-plane-key.dpapi'
$tunnelIdFile=Join-Path $legacy 'pob-tunnel-id.txt'
$serverScript=Join-Path $repo 'scripts\start-readonly-mcp.ps1'
$tunnelScript=Join-Path $repo 'scripts\start-graphite-tunnel.ps1'
$admissionCli=Join-Path $repo 'scripts\mcp-admission.mjs'
$ps=Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$ssh=Join-Path $env:SystemRoot 'System32\OpenSSH\ssh.exe'
$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$mutexBase='Local\PoB-Lab-Managed-'+$sid
$workerName=$mutexBase+'-Worker'
$stopName=$mutexBase+'-Stop'
$utf8=New-Object Text.UTF8Encoding($false)
$node=(Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
$git=(Get-Command git.exe -CommandType Application | Select-Object -First 1).Source
. (Join-Path $program 'ManagedUpdate.ps1')

function Assert-PobOrdinary([string]$Path,[bool]$Directory=$false){
    $item=Get-Item -LiteralPath $Path -Force
    if([bool]$item.PSIsContainer -ne $Directory -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'LOCAL_PATH_REVIEW'}
    $parent=Split-Path -Parent $item.FullName
    while($parent){
        $p=Get-Item -LiteralPath $parent -Force
        if(-not $p.PSIsContainer -or ($p.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'LOCAL_PATH_REVIEW'}
        $next=Split-Path -Parent $parent
        if($next -eq $parent){break};$parent=$next
    }
}
function Read-PobSmall([string]$Path,[int]$Limit=8192){
    Assert-PobOrdinary $Path
    if((Get-Item -LiteralPath $Path -Force).Length -gt $Limit){throw 'LOCAL_RECORD_REVIEW'}
    [IO.File]::ReadAllText($Path,$utf8)
}
function Write-PobAtomicJson($Value,[string]$Path){
    Assert-PobOrdinary $state $true
    $data=$Value | ConvertTo-Json -Compress -Depth 6
    if($utf8.GetByteCount($data) -gt 8192){throw 'LOCAL_RECORD_LIMIT'}
    $tmp=Join-Path $state ('record-'+[guid]::NewGuid().ToString('N')+'.tmp')
    $bak=$tmp+'.bak'
    try{
        [IO.File]::WriteAllText($tmp,$data,$utf8)
        if(Test-Path -LiteralPath $Path){
            Assert-PobOrdinary $Path
            [IO.File]::Replace($tmp,$Path,$bak)
        }else{[IO.File]::Move($tmp,$Path)}
    }finally{
        foreach($p in @($tmp,$bak)){if(Test-Path -LiteralPath $p){Remove-Item -LiteralPath $p -ErrorAction SilentlyContinue}}
    }
}
function Write-PobUpdateReceipt($Receipt){Write-PobAtomicJson $Receipt $receiptFile}
function Read-PobReceipt{
    if(-not(Test-Path -LiteralPath $receiptFile)){return $null}
    $r=Read-PobSmall $receiptFile | ConvertFrom-Json
    $keys=@('version','attempt_id','previous_sha','target_sha','actual_sha','started_at','finished_at','stage','status','rollback','readiness','reason','tests','protected_unchanged')
    if(@($r.PSObject.Properties).Count -ne $keys.Count -or @($keys | Where-Object {-not $r.PSObject.Properties[$_]}).Count -ne 0 -or
       $r.version -ne 1 -or $r.attempt_id -cnotmatch '^[a-f0-9]{32}$' -or
       $r.previous_sha -cnotmatch '^[a-f0-9]{40}$' -or $r.target_sha -cnotmatch '^[a-f0-9]{40}$' -or
       ($null -ne $r.actual_sha -and $r.actual_sha -cnotmatch '^[a-f0-9]{40}$') -or
       $r.status -cnotin @('IN_PROGRESS','OFFLINE_PASS','FAILED','DEFERRED','RECOVERY_REQUIRED') -or
       $r.stage -cnotin @('PREFLIGHT','STOP','CHECKOUT','TESTS','START','COMPLETE') -or
       $r.rollback -cnotin @('NOT_RUN','NOT_NEEDED','RESTORED','FAILED') -or
       $r.readiness -cnotin @('NOT_RUN','STOPPED','LOCAL_READY','TRANSPORT_STARTED') -or
       $r.protected_unchanged -cnotin @('NOT_RUN','PASS','FAIL') -or
       ($null -ne $r.reason -and $r.reason -cnotmatch '^[A-Z_]{1,80}$') -or
       (($r.status -ceq 'IN_PROGRESS') -ne ($null -eq $r.finished_at))){throw 'UPDATE_RECEIPT_REVIEW'}
    if($r.status -ceq 'OFFLINE_PASS' -and ($r.actual_sha -cne $r.target_sha -or $r.stage -cne 'COMPLETE' -or
       $r.rollback -cne 'NOT_NEEDED' -or $r.protected_unchanged -cne 'PASS' -or $null -eq $r.tests)){throw 'UPDATE_RECEIPT_REVIEW'}
    return $r
}
function Assert-PobMayStart{
    $r=Read-PobReceipt
    if($null -ne $r -and $r.status -cin @('IN_PROGRESS','RECOVERY_REQUIRED')){throw 'UPDATE_RECOVERY_REQUIRED'}
}
# LF fixed argv/scrubbed environment pattern. Internal calls only.
function Invoke-PobNative([string]$Exe,[string[]]$Argv,[int]$TimeoutSec=180,[bool]$Git=$false,[bool]$CaptureExit=$false){
    foreach($a in $Argv){if($a -match '["\x00-\x1f]' -or $a.EndsWith('\')){throw 'LOCAL_ARGUMENT_REVIEW'}}
    $pi=[Diagnostics.ProcessStartInfo]::new()
    $pi.FileName=$Exe;$pi.Arguments=(@($Argv | ForEach-Object {'"'+$_+'"'}) -join ' ')
    $pi.WorkingDirectory=$repo;$pi.UseShellExecute=$false
    $pi.RedirectStandardOutput=$true;$pi.RedirectStandardError=$true;$pi.CreateNoWindow=$true
    $keep=@('PATH','SystemRoot','WINDIR','SystemDrive','ComSpec','TEMP','TMP','USERPROFILE','LOCALAPPDATA','APPDATA','ProgramFiles','ProgramFiles(x86)','ProgramW6432','ProgramData','PATHEXT','USERNAME','USERDOMAIN','COMPUTERNAME','HOMEDRIVE','HOMEPATH','NUMBER_OF_PROCESSORS','PROCESSOR_ARCHITECTURE','OS')
    foreach($k in @($pi.EnvironmentVariables.Keys)){if($k -notin $keep){$pi.EnvironmentVariables.Remove($k)}}
    if($Git){$pi.EnvironmentVariables['GIT_TERMINAL_PROMPT']='0';$pi.EnvironmentVariables['GCM_INTERACTIVE']='never'}
    $p=[Diagnostics.Process]::Start($pi)
    if($null -eq $p){throw 'LOCAL_PROCESS_START_FAILED'}
    try{
        $out=$p.StandardOutput.ReadToEndAsync();$err=$p.StandardError.ReadToEndAsync()
        if(-not $p.WaitForExit($TimeoutSec*1000)){
            # Only the exact process just launched. Unknown descendant exit
            # prevents rollback, not a license to terminate other processes.
            try{$p.Kill()}catch{}
            throw 'LOCAL_PROCESS_TIMEOUT'
        }
        if(-not [Threading.Tasks.Task]::WaitAll([Threading.Tasks.Task[]]@($out,$err),5000)){throw 'LOCAL_PROCESS_PIPE_TIMEOUT'}
        if($out.Result.Length -gt 4194304 -or $err.Result.Length -gt 4194304){throw 'LOCAL_PROCESS_OUTPUT_LIMIT'}
        if($CaptureExit){return [pscustomobject]@{code=$p.ExitCode;out=$out.Result.Trim();err=$err.Result.Trim()}}
        if($p.ExitCode -ne 0){throw 'LOCAL_PROCESS_NONZERO'}
        return $out.Result.Trim()
    }finally{$p.Dispose()}
}
function Invoke-PobGit([string[]]$Argv){
    Assert-PobOrdinary $hooks $true
    if(@(Get-ChildItem -LiteralPath $hooks -Force).Count -ne 0){throw 'UPDATE_HOOKS_REVIEW'}
    $fixed=@('-c',('core.hooksPath='+$hooks),'-c','core.fsmonitor=false','-c','submodule.recurse=false','-c','protocol.ext.allow=never','-c','protocol.file.allow=never','-c','http.followRedirects=false','--no-replace-objects')
    Invoke-PobNative $git ($fixed+$Argv) 180 $true
}
function Get-PobRevision{
    $v=Invoke-PobGit @('rev-parse','HEAD')
    if($v -cnotmatch '^[a-f0-9]{40}$'){throw 'UPDATE_SHA_INVALID'}
    return $v
}
function Assert-PobClean{
    Assert-PobOrdinary $repo $true;Assert-PobOrdinary (Join-Path $repo '.git') $true
    if((Read-PobSmall (Join-Path $repo '.git\HEAD') 128).Trim() -cnotmatch '^[a-f0-9]{40}$'){throw 'UPDATE_DETACHED_ONLY'}
    if((Invoke-PobGit @('ls-files','-v')) -cmatch '(?m)^[a-zS] '){throw 'UPDATE_UNSUPPORTED_INDEX_FLAGS'}
    if((Invoke-PobGit @('status','--porcelain','--untracked-files=all')) -ne ''){throw 'UPDATE_DIRTY_TREE'}
    if((Invoke-PobGit @('rev-parse','--show-toplevel')).Replace('/','\') -ine $repo){throw 'UPDATE_ROOT_MISMATCH'}
    $origin=Invoke-PobGit @('remote','get-url','--all','origin')
    if($origin -cnotin @('https://github.com/telldrasilo/PoB-Lab','https://github.com/telldrasilo/PoB-Lab.git')){throw 'UPDATE_ORIGIN_MISMATCH'}
    foreach($n in @('index.lock','MERGE_HEAD','CHERRY_PICK_HEAD','REVERT_HEAD','rebase-apply','rebase-merge','info\grafts','info\attributes','objects\info\alternates')){
        if(Test-Path -LiteralPath (Join-Path $repo ('.git\'+$n))){throw 'UPDATE_UNSUPPORTED_GIT_STATE'}
    }
}
function Assert-PobUpdateCandidate([string]$Previous,[string]$Target){
    Assert-PobClean
    # Release controller candidate. The installed controller has its own lifecycle.
    $null=Invoke-PobGit @('fetch','--no-tags','--no-recurse-submodules','--no-auto-maintenance','origin','refs/heads/main')
    if((Invoke-PobGit @('rev-parse','FETCH_HEAD')) -cne $Target){throw 'UPDATE_TARGET_MISMATCH'}
    $null=Invoke-PobGit @('merge-base','--is-ancestor',$Previous,$Target)
    # Compatible runtime only. Pins, launcher, guest, transport and admission
    # changes are separate migrations, not routine unattended updates.
    $paths=@('.gitmodules','.gitattributes','.gitignore','package.json','package-lock.json','docs/UPSTREAM_LOCK.json','scripts/start-readonly-mcp.ps1','scripts/start-graphite-tunnel.ps1','scripts/lib','scripts/ci','scripts/windows','scripts/local-ci-admission.mjs','scripts/mcp-admission.mjs','src/local-ci-admission.mjs','src/request-drain.mjs','workspace','vendor','builds','.env')
    $paths+=@('src/poe2-readonly-startup.mjs','research/poe2/windows-readonly-transport.mjs','research/poe2/readonly-worker.mjs','research/poe2/ssh-readonly-protocol.mjs')
    $changed=Invoke-PobGit (@('diff','--name-only','--no-ext-diff','--no-textconv','--no-renames',$Previous,$Target,'--')+$paths)
    if($changed -ne ''){throw 'UPDATE_SEPARATE_MIGRATION_REQUIRED'}
    $tree=Invoke-PobGit @('ls-tree','-r',$Target)
    if($tree -match '(?m)^(120000|160000) ' -or $tree -match '(?m)\t.+/(\.gitattributes|\.gitmodules)$'){throw 'UPDATE_UNSUPPORTED_TREE'}
}
function Set-PobRevision([string]$Revision){
    if($Revision -cnotmatch '^[a-f0-9]{40}$'){throw 'UPDATE_SHA_INVALID'}
    Assert-PobClean
    $null=Invoke-PobGit @('checkout','--detach','--no-overwrite-ignore',$Revision)
    Assert-PobClean
}
function Get-PobProtectedSnapshot{
    $files=@($tokenFile,$configFile,$poe2ConfigFile,$keyFile,$tunnelIdFile,$marker,(Join-Path $repo 'docs\UPSTREAM_LOCK.json'),(Join-Path $repo 'vendor\lua-cli\source-commit.txt'),(Join-Path $repo 'vendor\lua-cli\luajit.exe'),$scriptFile,(Join-Path $program 'ManagedUpdate.ps1'),(Join-Path $program 'PoBWorkerJob.cs'))
    $snapshot=@(foreach($f in $files){
        if(Test-Path -LiteralPath $f){Assert-PobOrdinary $f;(Get-FileHash -LiteralPath $f -Algorithm SHA256).Hash}
        else{'ABSENT'}
    })
    return ($snapshot -join '|')
}
function Assert-PobPins{
    $lock=Read-PobSmall (Join-Path $repo 'docs\UPSTREAM_LOCK.json') 32768 | ConvertFrom-Json
    $engine=Join-Path $repo 'vendor\PathOfBuilding'
    $bridge=Join-Path $repo 'vendor\pob-mcp'
    if((Invoke-PobNative $git @('-C',$engine,'rev-parse','HEAD') 30 $true) -cne $lock.pob_engine.commit -or
       (Invoke-PobNative $git @('-C',$bridge,'rev-parse','HEAD') 30 $true) -cne $lock.pob_mcp.commit -or
       (Read-PobSmall (Join-Path $repo 'vendor\lua-cli\source-commit.txt') 256).Trim() -cne $lock.luajit.commit){throw 'UPDATE_PIN_MISMATCH'}
}
function Test-PobRuntime{
    Assert-PobPins
    $null=Invoke-PobNative $node @('scripts/check-source.mjs') 120
    $tests=@(foreach($dir in @('tests','research/poe2')){
        Get-ChildItem -LiteralPath (Join-Path $repo $dir) -Filter '*.test.mjs' -File | Sort-Object Name | ForEach-Object {$dir+'/'+$_.Name}
    })
    if($tests.Count -eq 0){throw 'UPDATE_TESTS_MISSING'}
    $output=Invoke-PobNative $node (@('--test','--test-reporter=tap')+$tests) 300
    $counts=@{}
    foreach($name in @('tests','pass','fail','cancelled','skipped','todo')){
        $m=[regex]::Matches($output,('(?m)^# '+$name+' ([0-9]{1,6})\r?$'))
        if($m.Count -ne 1){throw 'UPDATE_TEST_SUMMARY_INVALID'}
        $counts[$name]=[int]$m[0].Groups[1].Value
        Write-Host ($name+'='+$counts[$name])
    }
    if($counts.tests -le 0 -or $counts.pass -le 0 -or $counts.fail -ne 0 -or $counts.cancelled -ne 0 -or $counts.todo -ne 0 -or
       $counts.tests -ne ($counts.pass+$counts.skipped)){throw 'UPDATE_TESTS_FAILED'}
    return $counts
}
function Test-PobWorker{
    $m=$null;$held=$false
    try{
        $m=[Threading.Mutex]::OpenExisting($workerName)
        try{$held=$m.WaitOne(0)}catch [Threading.AbandonedMutexException]{$held=$true}
        return (-not $held)
    }catch [Threading.WaitHandleCannotBeOpenedException]{return $false}
    finally{if($held){$m.ReleaseMutex()};if($null -ne $m){$m.Dispose()}}
}
function Get-PobListeners{
    @(Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object {$_.LocalPort -eq 8765})
}
function Get-PobTunnelId{
    $id=(Read-PobSmall $tunnelIdFile 256).Trim()
    if($id -cnotmatch '^tunnel_[A-Za-z0-9_]{20,100}$' -or $id -cin @('tunnel_6aec2600a9d481919b095000ad179ef3','tunnel_6aed5e8bd66c8191a5d736962537ed86')){throw 'POB_TUNNEL_ID_REVIEW'}
    return $id
}
function Assert-PobNoLegacyTunnel{
    $id=Get-PobTunnelId
    $pattern='(?:^|\s)--control-plane\.tunnel-id(?:\s+|=)"?'+[regex]::Escape($id)+'"?(?:\s|$)'
    if(@(Get-CimInstance Win32_Process -Filter "Name='tunnel-client.exe'" | Where-Object {$_.CommandLine -cmatch $pattern}).Count -ne 0){throw 'POB_LEGACY_TUNNEL_RUNNING'}
}
function Get-PobHeader{
    $h=(Read-PobSmall $tokenFile 4096).Trim()
    if($h -cnotmatch '^Bearer [A-Za-z0-9_-]{32,}$'){throw 'LOCAL_TOKEN_REVIEW'}
    return $h
}
function Get-PobWorkerRecord{
    $r=Read-PobSmall $workerFile | ConvertFrom-Json
    if($r.version -ne 1 -or $r.pid -lt 1 -or $r.ticks -cnotmatch '^[0-9]{15,20}$' -or
       $r.revision -cnotmatch '^[a-f0-9]{40}$' -or $r.epoch -cnotmatch '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' -or
       $r.phase -cnotin @('STARTING','LOCAL_READY','TRANSPORT_STARTED','LOCAL_ONLY')){throw 'WORKER_IDENTITY_REVIEW'}
    $null=Get-PobPoE2Profile $r
    return $r
}
function Get-PobOwnedProcess($Record){
    if(-not(Test-PobWorker)){throw 'WORKER_NOT_RUNNING'}
    $p=[Diagnostics.Process]::GetProcessById([int]$Record.pid)
    try{
        if($p.ProcessName -ine 'powershell' -or $p.StartTime.ToUniversalTime().Ticks.ToString() -cne $Record.ticks){throw 'WORKER_IDENTITY_REVIEW'}
        $c=Get-CimInstance Win32_Process -Filter ('ProcessId = '+$p.Id)
        $pattern='(?i)(?:^|\s)-File\s+"?'+[regex]::Escape($scriptFile)+'"?(?:\s|$)'
        if($null -eq $c -or $c.CommandLine -notmatch $pattern -or $c.CommandLine -notmatch '(?i)(?:^|\s)-Action\s+Worker(?:\s|$)'){throw 'WORKER_IDENTITY_REVIEW'}
        $profileArgs=[regex]::Matches($c.CommandLine,'(?i)(?:^|\s)-EnablePoE2Imports(?=\s|$)').Count
        $expectedProfileArgs=if(Get-PobPoE2Profile $Record){1}else{0}
        if($profileArgs -ne $expectedProfileArgs){throw 'WORKER_PROFILE_REVIEW'}
        $null=$p.Handle
        return $p
    }catch{$p.Dispose();throw}
}
function Assert-PobListener($Record){
    $rows=@(Get-PobListeners)
    if($rows.Count -ne 1 -or $rows[0].LocalAddress -ne '127.0.0.1' -or $rows[0].OwningProcess -ne $Record.listenerPid){throw 'POB_LISTENER_IDENTITY_REVIEW'}
    $p=[Diagnostics.Process]::GetProcessById([int]$Record.listenerPid)
    try{
        if($p.ProcessName -ine 'node' -or $p.StartTime.ToUniversalTime().Ticks.ToString() -cne $Record.listenerTicks){throw 'POB_LISTENER_IDENTITY_REVIEW'}
    }finally{$p.Dispose()}
}
function Get-PobHealth($Record){
    Assert-PobListener $Record
    try{
        $h=Invoke-RestMethod -Uri 'http://127.0.0.1:8765/health' -Method Get -Headers @{Authorization=(Get-PobHeader)} -MaximumRedirection 0 -TimeoutSec 5
    }catch{throw 'POB_LOCAL_HEALTH_UNVERIFIED'}
    if($h.status -cne 'alive' -or $null -eq $h.maintenance -or $h.maintenance.admission -cnotin @('OPEN','CLOSED') -or
       ($h.maintenance.activeRpc -isnot [int] -and $h.maintenance.activeRpc -isnot [long]) -or $h.maintenance.activeRpc -lt 0 -or $h.maintenance.activeRpc -gt 8){throw 'POB_MAINTENANCE_UNVERIFIED'}
    return $h.maintenance
}
function Assert-PobCatalog($Record){
    Assert-PobListener $Record
    try{
        $reply=Invoke-RestMethod -Uri 'http://127.0.0.1:8765/mcp' -Method Post -ContentType 'application/json' -Headers @{Authorization=(Get-PobHeader)} -Body '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}' -TimeoutSec 10 -MaximumRedirection 0
        . (Join-Path $repo 'scripts\lib\tunnel-tool-catalog.ps1')
        $null=Assert-PobTunnelToolCatalog -Names @($reply.result.tools | ForEach-Object {$_.name}) -EnableExperiments -EnableImports
    }catch{throw 'POB_CATALOG_UNVERIFIED'}
}
function Assert-PobBaseFiles{
    Assert-PobOrdinary $state $true;Assert-PobOrdinary $program $true
    if($program.TrimEnd('\').StartsWith($repo+'\',[StringComparison]::OrdinalIgnoreCase) -or $program -ieq $repo){throw 'PROGRAM_MUST_BE_OUTSIDE_RUNTIME'}
    foreach($f in @($serverScript,$tunnelScript,$admissionCli,$tokenFile,$keyFile,$tunnelIdFile,(Join-Path $program 'PoBWorkerJob.cs'),(Join-Path $program 'ManagedUpdate.ps1'))){Assert-PobOrdinary $f}
    $null=Get-PobHeader;$null=Get-PobTunnelId
    if(-not(Get-Command -Name $serverScript).Parameters.ContainsKey('LifecycleEpoch')){throw 'MANAGED_RUNTIME_REQUIRED'}
    if($EnablePoE2Imports -and -not(Get-Command -Name $serverScript).Parameters.ContainsKey('EnablePoE2Imports')){throw 'POE2_RUNTIME_REQUIRED'}
}
function Assert-PobManagedFiles{
    Assert-PobBaseFiles
    if((Read-PobSmall $marker 32) -cne ('pob-managed-v1'+[char]10)){throw 'MANAGED_ENROLLMENT_REQUIRED'}
    Assert-PobOrdinary $hooks $true
}
function Invoke-PobAdmission([ValidateSet('check','open','close')][string]$Operation){
    $r=Invoke-PobNative $node @('--no-warnings',$admissionCli,$Operation) 15 $false $true
    if($r.code -ne 0){
        if($r.err -ceq 'MCP_ADMISSION_ALREADY_OPEN'){throw 'MCP_ADMISSION_ALREADY_OPEN'}
        throw 'MCP_ADMISSION_UNVERIFIED'
    }
    if($Operation -ceq 'check'){
        if($r.out -cne 'POB_MCP_LIFECYCLE_READY'){throw 'MCP_ADMISSION_UNVERIFIED'}
    }elseif($Operation -ceq 'close'){
        if($r.out -cne 'POB_MCP_ADMISSION_CLOSED'){throw 'MCP_ADMISSION_UNVERIFIED'}
    }elseif($r.out -cnotmatch '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'){throw 'MCP_ADMISSION_UNVERIFIED'}
    return $r.out
}
function Assert-PobNoWorker{
    if((Test-PobWorker) -or @(Get-PobListeners).Count -ne 0){throw 'POB_STOP_UNVERIFIED'}
    Assert-PobNoLegacyTunnel
}
function Assert-PobStopped{
    Assert-PobNoWorker
    $null=Invoke-PobAdmission 'close'
}
function Stop-PobWorker{
    if(-not(Test-PobWorker)){Assert-PobStopped;return}
    $record=Get-PobWorkerRecord;$p=Get-PobOwnedProcess $record;$signal=$null
    try{
        if($record.phase -ceq 'STARTING'){throw 'WORKER_START_UNVERIFIED'}
        $health=Get-PobHealth $record
        if($health.admission -ceq 'OPEN' -and (-not(Test-Path -LiteralPath $epochFile) -or
            (Read-PobSmall $epochFile 37) -cne ($record.epoch+[char]10))){throw 'WORKER_MIGRATION_REQUIRED'}
        $signal=[Threading.EventWaitHandle]::OpenExisting($stopName)
        $null=Invoke-PobAdmission 'close'
        Wait-PobRpcDrain -Observe { Get-PobHealth $record } -PoE2Imports (Get-PobPoE2Profile $record)
        $null=$signal.Set()
        if(-not $p.WaitForExit(20000)){throw 'WORKER_STOP_TIMEOUT'}
        $clock=[Diagnostics.Stopwatch]::StartNew()
        do{if(-not(Test-PobWorker) -and @(Get-PobListeners).Count -eq 0){break};Start-Sleep -Milliseconds 200}while($clock.Elapsed.TotalSeconds -lt 15)
        Assert-PobStopped
        Write-Host 'POB_MANAGED_STOPPED'
    }finally{if($null -ne $signal){$signal.Dispose()};$p.Dispose()}
}
function Start-PobWorker{
    Assert-PobManagedFiles;Assert-PobClean
    $revision=Get-PobRevision
    if(Test-PobWorker){
        $r=Get-PobWorkerRecord;$p=Get-PobOwnedProcess $r
        try{
            if($r.phase -ceq 'STARTING' -or $r.revision -cne $revision -or (Get-PobHealth $r).admission -cne 'OPEN'){throw 'WORKER_START_UNVERIFIED'}
            if(-not(Test-Path -LiteralPath $epochFile) -or
                (Read-PobSmall $epochFile 37) -cne ($r.epoch+[char]10)){throw 'WORKER_MIGRATION_REQUIRED'}
            Assert-PobCatalog $r
            if($r.phase -ceq 'LOCAL_ONLY'){return 'LOCAL_READY'}
            return $r.phase
        }finally{$p.Dispose()}
    }
    Assert-PobStopped
    $newEpoch=Invoke-PobAdmission 'open'
    $p=$null
    try{
        $arg='-NoProfile -ExecutionPolicy RemoteSigned -File "'+$scriptFile+'" -Action Worker -Epoch '+$newEpoch
        if($EnablePoE2Imports){$arg+=' -EnablePoE2Imports'}
        $p=Start-Process -FilePath $ps -ArgumentList $arg -WorkingDirectory $repo -WindowStyle Minimized -PassThru
    }catch{Assert-PobStopped;throw 'UPDATE_START_FAILED'}
    try{
        $clock=[Diagnostics.Stopwatch]::StartNew()
        do{
            if($p.HasExited){Assert-PobStopped;throw 'UPDATE_START_FAILED'}
            if(Test-PobWorker){
                try{
                    $r=Get-PobWorkerRecord
                    if($r.pid -eq $p.Id -and $r.epoch -ceq $newEpoch -and $r.revision -ceq $revision -and $r.phase -cne 'STARTING'){
                        Assert-PobListener $r
                        if((Get-PobHealth $r).admission -cne 'OPEN'){throw 'WORKER_ADMISSION_CLOSED'}
                        Assert-PobCatalog $r
                        if($r.phase -ceq 'LOCAL_ONLY'){return 'LOCAL_READY'}
                        return $r.phase
                    }
                }catch{# Readiness may still be converging. Never force termination.
                }
            }
            Start-Sleep -Milliseconds 250
        }while($clock.Elapsed.TotalSeconds -lt 75)
        throw 'UPDATE_START_TIMEOUT'
    }finally{$p.Dispose()}
}
function Invoke-PobWorker{
    if($Epoch -cnotmatch '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'){throw 'WORKER_EPOCH_REVIEW'}
    $m=[Threading.Mutex]::new($false,$workerName);$held=$false;$stop=$null
    $gateway=$null;$transport=$null
    try{
        try{$held=$m.WaitOne(0)}catch [Threading.AbandonedMutexException]{$held=$true}
        if(-not $held){throw 'WORKER_ALREADY_RUNNING'}
        Assert-PobManagedFiles
        if((Read-PobSmall $epochFile 37) -cne ($Epoch+[char]10) -or @(Get-PobListeners).Count -ne 0){throw 'WORKER_EPOCH_REVIEW'}
        Assert-PobNoLegacyTunnel
        $stop=[Threading.EventWaitHandle]::new($false,[Threading.EventResetMode]::AutoReset,$stopName)
        Add-Type -Path (Join-Path $program 'PoBWorkerJob.cs')
        [PoBLab.WorkerJob]::AttachCurrentWorker()
        $me=[Diagnostics.Process]::GetCurrentProcess()
        try{$ticks=$me.StartTime.ToUniversalTime().Ticks.ToString()}finally{$me.Dispose()}
        $r=[ordered]@{version=1;pid=$PID;ticks=$ticks;epoch=$Epoch;revision=(Get-PobRevision);phase='STARTING';listenerPid=0;listenerTicks='0';poe2Imports=[bool]$EnablePoE2Imports}
        Write-PobAtomicJson $r $workerFile
        foreach($n in @('CONTROL_PLANE_API_KEY','POBLAB_TUNNEL_ID','GRAPHITE_LOCAL_MCP_TOKEN','GRAPHITE_LOCAL_MCP_URL','NODE_OPTIONS','NODE_PATH')){
            [Environment]::SetEnvironmentVariable($n,$null,'Process')
        }
        $arg='-NoProfile -ExecutionPolicy RemoteSigned -File "'+$serverScript+'" -EnableExperiments -EnableImports -LifecycleEpoch '+$Epoch
        if($EnablePoE2Imports){$arg+=' -EnablePoE2Imports'}
        $gateway=Start-Process -FilePath $ps -ArgumentList $arg -WorkingDirectory $repo -NoNewWindow -PassThru
        $clock=[Diagnostics.Stopwatch]::StartNew()
        do{
            if($gateway.HasExited){throw 'GATEWAY_EXITED'}
            $rows=@(Get-PobListeners)
            if($rows.Count -ne 0){break}
            Start-Sleep -Milliseconds 250
        }while($clock.Elapsed.TotalSeconds -lt 45)
        if($rows.Count -ne 1 -or $rows[0].LocalAddress -ne '127.0.0.1' -or -not [PoBLab.WorkerJob]::Contains([int]$rows[0].OwningProcess)){throw 'POB_LISTENER_IDENTITY_REVIEW'}
        $listener=[Diagnostics.Process]::GetProcessById([int]$rows[0].OwningProcess)
        try{$r.listenerPid=$listener.Id;$r.listenerTicks=$listener.StartTime.ToUniversalTime().Ticks.ToString()}finally{$listener.Dispose()}
        if((Get-PobHealth $r).admission -cne 'OPEN'){throw 'WORKER_ADMISSION_CLOSED'}
        Assert-PobCatalog $r
        $r.phase='LOCAL_READY';Write-PobAtomicJson $r $workerFile
        try{
            $secure=(Read-PobSmall $keyFile 16384).Trim() | ConvertTo-SecureString
            $secret=[Net.NetworkCredential]::new('',$secure).Password
            if($secret -cnotmatch '^sk-\S{30,}$'){throw 'CONTROL_KEY_REVIEW'}
            $env:CONTROL_PLANE_API_KEY=$secret;$env:POBLAB_TUNNEL_ID=Get-PobTunnelId
            $arg='-NoProfile -ExecutionPolicy RemoteSigned -File "'+$tunnelScript+'" -EnableExperiments -EnableImports'
            $transport=Start-Process -FilePath $ps -ArgumentList $arg -WorkingDirectory $repo -NoNewWindow -PassThru
            $r.phase='TRANSPORT_STARTED'
        }catch{$r.phase='LOCAL_ONLY'}
        finally{
            Remove-Item Env:\CONTROL_PLANE_API_KEY,Env:\POBLAB_TUNNEL_ID -ErrorAction SilentlyContinue
            Remove-Variable secret,secure -ErrorAction SilentlyContinue
        }
        Write-PobAtomicJson $r $workerFile
        while(-not $gateway.HasExited){
            if($null -ne $transport -and $transport.HasExited -and $r.phase -cne 'LOCAL_ONLY'){
                $r.phase='LOCAL_ONLY';Write-PobAtomicJson $r $workerFile
            }
            if($stop.WaitOne(250)){
                try{
                    $h=Get-PobHealth $r
                    if(-not(Test-Path -LiteralPath $epochFile) -and $h.admission -ceq 'CLOSED' -and $h.activeRpc -eq 0){break}
                }catch{}
            }
        }
        # The worker exits voluntarily; its Job Object owns only its children.
    }finally{
        if($null -ne $transport){$transport.Dispose()}
        if($null -ne $gateway){$gateway.Dispose()}
        if($null -ne $stop){$stop.Dispose()}
        if($held){$m.ReleaseMutex()};$m.Dispose()
    }
}
function Show-PobStatus{
    if(-not(Test-PobWorker)){
        if(@(Get-PobListeners).Count -ne 0){Write-Host 'LEGACY_OR_FOREIGN_LISTENER; nothing stopped'}
        else{Write-Host 'STOPPED'}
        return
    }
    $r=Get-PobWorkerRecord;$p=Get-PobOwnedProcess $r
    try{
        Write-Host ('Worker: '+$r.phase+'; revision='+$r.revision)
        if($r.phase -cne 'STARTING'){
            $h=Get-PobHealth $r
            Write-Host ('Admission: '+$h.admission+'; active RPC='+$h.activeRpc+'; LIVE=NOT_VERIFIED')
        }
    }finally{$p.Dispose()}
}
function Invoke-PobUbuntu{
    # Local interactive admin only, not a CI or MCP action.
    $cfg=Read-PobSmall $configFile | ConvertFrom-Json
    if($cfg.hostKeyAlias -cnotmatch '^[A-Za-z0-9][A-Za-z0-9.-]{0,127}$' -or $cfg.mac -cnotmatch '^[0-9A-F]{12}$'){throw 'CI_HOST_CONFIG_REVIEW'}
    $ip=& (Join-Path $repo 'scripts\ci\resolve-pob-ci.ps1') -VmId ([guid]$cfg.vmId) -Mac $cfg.mac
    if($ip -isnot [string] -or $ip -notmatch '^172\.(1[6-9]|2[0-9]|3[01])\.\d{1,3}\.\d{1,3}$'){throw 'CI_ADDRESS_INVALID'}
    & $ssh '-o' 'StrictHostKeyChecking=yes' '-o' ('HostKeyAlias='+$cfg.hostKeyAlias) '-o' 'CheckHostIP=no' '-o' 'ForwardAgent=no' '-o' 'ForwardX11=no' '-o' 'ClearAllForwardings=yes' ('pobadmin@'+$ip)
}
function Invoke-PobEnrollment([string]$Target,[bool]$Remove){
    if($Target -cnotmatch '^[a-f0-9]{40}$'){throw 'APPROVED_FULL_SHA_REQUIRED'}
    Assert-PobBaseFiles;Assert-PobNoWorker;Assert-PobMayStart
    $null=Invoke-PobAdmission 'check'
    if(-not(Test-Path -LiteralPath $hooks)){
        if($Remove){throw 'MANAGED_ENROLLMENT_REQUIRED'}
        New-Item -ItemType Directory -Path $hooks | Out-Null
    }
    Assert-PobClean
    if((Get-PobRevision) -cne $Target){throw 'APPROVED_RUNTIME_NOT_INSTALLED'}
    if($Remove){
        Assert-PobManagedFiles;Assert-PobStopped
        Remove-Item -LiteralPath $marker
        Write-Host 'POB_MANAGED_UNENROLLED'
        return
    }
    if(Test-Path -LiteralPath $epochFile){throw 'MANAGED_EPOCH_REVIEW'}
    if(Test-Path -LiteralPath $marker){
        Assert-PobManagedFiles;Assert-PobStopped
        Write-Host 'POB_MANAGED_ENROLLED'
        return
    }
    # First migration only. Old unmanaged windows must already be stopped.
    # No existing queue rows, credentials, or configuration are overwritten.
    Assert-PobNoWorker
    $null=Invoke-PobAdmission 'check'
    $f=[IO.File]::Open($marker,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
    try{
        $bytes=$utf8.GetBytes('pob-managed-v1'+[char]10)
        $f.Write($bytes,0,$bytes.Length);$f.Flush($true)
    }finally{$f.Dispose()}
    Assert-PobManagedFiles;Assert-PobStopped
    Write-Host 'POB_MANAGED_ENROLLED'
}
function Invoke-PobLifecycle([string]$Operation,[string]$Target=''){
    Assert-PobOrdinary $state $true
    $m=[Threading.Mutex]::new($false,($mutexBase+'-Lifecycle'));$held=$false
    try{
        try{$held=$m.WaitOne(0)}catch [Threading.AbandonedMutexException]{$held=$true}
        if(-not $held){throw 'LAUNCHER_BUSY'}
        if($Operation -cin @('Start','Restart','Update')){Assert-PobMayStart}
        if($Operation -cin @('Start','Restart','Update') -and (Test-PobWorker)){
            $record=Get-PobWorkerRecord
            $script:EnablePoE2Imports=Resolve-PobRequestedProfile ([bool]$EnablePoE2Imports) $record
        }
        switch -CaseSensitive ($Operation){
            'Start' {Write-Host (Start-PobWorker)}
            'Stop' {Assert-PobManagedFiles;Stop-PobWorker}
            'Restart' {Assert-PobManagedFiles;Stop-PobWorker;Write-Host (Start-PobWorker)}
            'Update' {Assert-PobManagedFiles;Invoke-PobReviewedUpdate $Target}
            'Enroll' {Invoke-PobEnrollment $Target $false}
            'Unenroll' {Invoke-PobEnrollment $Target $true}
        }
    }finally{if($held){$m.ReleaseMutex()};$m.Dispose()}
}
if($Action -ceq 'Worker'){Invoke-PobWorker;return}
if($Action -ceq 'Menu'){
    while($true){
        Write-Host ''
        Write-Host 'PoB Lab Managed | 1 Start MCP | 2 Ubuntu SSH | 3 Stop | 4 Status | 5 Restart | 6 Update MCP | 7 Last update | 0 Exit menu'
        try{
            switch (Read-Host 'Action'){
                '1'{Invoke-PobLifecycle 'Start'}
                '2'{Invoke-PobUbuntu}
                '3'{Invoke-PobLifecycle 'Stop'}
                '4'{Show-PobStatus}
                '5'{Invoke-PobLifecycle 'Restart'}
                '6'{Invoke-PobLifecycle 'Update' (Read-Host 'Approved full research SHA')}
                '7'{$r=Read-PobReceipt;if($null -eq $r){Write-Host 'NO_UPDATE_RECEIPT'}else{$r | ConvertTo-Json -Depth 6}}
                '0'{return}
            }
        }catch{Write-Host ('Operation refused: '+$_.Exception.GetType().Name);if($_.Exception.Message -cmatch '^[A-Z_]{1,80}$'){Write-Host $_.Exception.Message}}
    }
}
switch -CaseSensitive ($Action){
    'Preflight'{Assert-PobBaseFiles;Write-Host 'POB_MANAGED_FILES_OK'}
    'Status'{Show-PobStatus}
    'LastUpdate'{$r=Read-PobReceipt;if($null -eq $r){Write-Host 'NO_UPDATE_RECEIPT'}else{$r | ConvertTo-Json -Depth 6}}
    'Ubuntu'{Invoke-PobUbuntu}
    default{Invoke-PobLifecycle $Action $ApprovedRevision}
}
