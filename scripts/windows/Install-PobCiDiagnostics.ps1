#requires -Version 5.1
# Owner-local, exact-source migration. Check stages/tests without stopping PoE1.
# Apply requires the independently recovered idle queue; it never recovers CI,
# starts a VM, updates the installed controller, or executes an admin SSH shell.
[CmdletBinding()]
param(
    [ValidateSet('Check','Apply')][string]$Action='Check',
    [Parameter(Mandatory)][ValidatePattern('^[a-f0-9]{40}$')][string]$ApprovedRevision,
    [ValidateLength(1,1024)][string]$GuestReceipt
)
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
if([Environment]::OSVersion.Platform -ne [PlatformID]::Win32NT){throw 'DIAGNOSTICS_WINDOWS_REQUIRED'}
$repo='D:\PoB-Lab-Git'
$previous='23b34287403a1e7ad09511b68e59805d2058f533'
$state=Join-Path $env:LOCALAPPDATA 'PoB-CI-Host'
$program=Join-Path $env:LOCALAPPDATA 'McpLaunchers\PoB-Lab-Managed'
$legacy=Join-Path $env:LOCALAPPDATA 'McpLaunchers'
$controller=Join-Path $program 'ManagedPoBLauncher.ps1'
$configPath=Join-Path $repo 'workspace\secrets\pob-ci-host.json'
$lastUpdate=Join-Path $state 'last-update.json'
$journalPath=Join-Path $state 'ci-diagnostics-migration.json'
$checkPath=Join-Path $state 'ci-diagnostics-check.json'
$ps=Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$tar=Join-Path $env:SystemRoot 'System32\tar.exe'
$node=(Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
$git=(Get-Command git.exe -CommandType Application | Select-Object -First 1).Source
$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$utf8=[Text.UTF8Encoding]::new($false,$true)
$programNames=@('ManagedPoBLauncher.ps1','ManagedUpdate.ps1','PoBWorkerJob.cs')
$guestOld='148f999042dfab4e695d70e9257d2bc9223731b9d899af0fecfcdaa2640d2a15'
$guestNew='eb8cc783b99d035985fb1ef1a0e864818311a23990c7aed1d6058ae71dda1888'
$guestHelper='50e21e566325c2f37ac507150f8af1bad3ed26729826525940df9a3dae2d8ff4'
$programMutex=$null;$lifecycleMutex=$null;$programHeld=$false;$lifecycleHeld=$false
$sentinelInstalled=$false;$plan=$null;$baseline=$null;$sentinelBytes=$null;$sentinelHash=$null
$originalReceipt=$null;$originalReceiptHash='ABSENT';$originalConfig=$null;$enabledConfig=$null
$enabledConfigHash=$null;$stage=$null;$wasRunning=$false
$journalHash='ABSENT';$operationStage='PREFLIGHT'
$configurationSecurity=$null;$configurationDiagnostic=$null
$stagedSourceDiagnostic=$null;$testDiagnostic=$null

. (Join-Path $PSScriptRoot 'DiagnosticsMigration.ps1')
function Invoke-Fixed([string]$Exe,[string[]]$Argv,[int]$Seconds=30,[bool]$Capture=$false,[bool]$TestStreams=$false){
    Assert-Ordinary $Exe
    foreach($arg in $Argv){if($arg -match '["\x00-\x1f]' -or $arg.EndsWith('\')){throw 'DIAGNOSTICS_ARGUMENT_REVIEW'}}
    $start=[Diagnostics.ProcessStartInfo]::new()
    $start.FileName=$Exe;$start.Arguments=(@($Argv | ForEach-Object {'"'+$_+'"'}) -join ' ')
    $start.UseShellExecute=$false;$start.CreateNoWindow=$true;$start.WorkingDirectory=$script:working
    $start.RedirectStandardInput=$true;$start.RedirectStandardOutput=$true;$start.RedirectStandardError=$true
    $start.EnvironmentVariables.Clear()
    foreach($name in @('SystemRoot','WINDIR','SystemDrive','ComSpec','TEMP','TMP','USERPROFILE','LOCALAPPDATA','APPDATA','ProgramFiles','ProgramFiles(x86)','ProgramW6432','ProgramData','PATHEXT','USERNAME','USERDOMAIN','COMPUTERNAME','HOMEDRIVE','HOMEPATH','NUMBER_OF_PROCESSORS','PROCESSOR_ARCHITECTURE','OS')){
        $value=[Environment]::GetEnvironmentVariable($name);if($null -ne $value){$start.EnvironmentVariables[$name]=$value}
    }
    $start.EnvironmentVariables['PATH']=@((Join-Path $env:SystemRoot 'System32'),(Split-Path -Parent $node),(Split-Path -Parent $git)) -join ';'
    $start.EnvironmentVariables['PSModulePath']=@((Join-Path $env:ProgramFiles 'WindowsPowerShell\Modules'),(Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\Modules')) -join ';'
    $start.EnvironmentVariables['GIT_TERMINAL_PROMPT']='0';$start.EnvironmentVariables['GCM_INTERACTIVE']='never'
    $process=[Diagnostics.Process]::new();$process.StartInfo=$start;$started=$false
    try{
        if(-not $process.Start()){throw 'DIAGNOSTICS_PROCESS_FAILED'}
        $started=$true;$process.StandardInput.Close();$clock=[Diagnostics.Stopwatch]::StartNew()
        $out=New-Object byte[] 4194305;$err=New-Object byte[] 4194305;$a=0;$b=0;$outDone=$false;$errDone=$false
        $outTask=$process.StandardOutput.BaseStream.ReadAsync($out,0,$out.Length)
        $errTask=$process.StandardError.BaseStream.ReadAsync($err,0,$err.Length)
        while(-not $process.HasExited -or -not $outDone -or -not $errDone){
            if($clock.ElapsedMilliseconds -ge $Seconds*1000){throw 'DIAGNOSTICS_PROCESS_TIMEOUT'}
            if(-not $outDone -and $outTask.IsCompleted){
                $n=$outTask.GetAwaiter().GetResult();if($n -eq 0){$outDone=$true}else{
                    $a+=$n;if($a -gt 4194304){throw 'DIAGNOSTICS_PROCESS_OUTPUT_UNVERIFIED'}
                    $outTask=$process.StandardOutput.BaseStream.ReadAsync($out,$a,$out.Length-$a)
                }
            }
            if(-not $errDone -and $errTask.IsCompleted){
                $n=$errTask.GetAwaiter().GetResult();if($n -eq 0){$errDone=$true}else{
                    $b+=$n;if($b -gt 4194304){throw 'DIAGNOSTICS_PROCESS_OUTPUT_UNVERIFIED'}
                    $errTask=$process.StandardError.BaseStream.ReadAsync($err,$b,$err.Length-$b)
                }
            }
            [Threading.Thread]::Sleep(10)
        }
        if($TestStreams){return Read-TestStreams $process.ExitCode $out $a $err $b}
        $result=[pscustomobject]@{code=$process.ExitCode;out=$utf8.GetString($out,0,$a);err=$utf8.GetString($err,0,$b)}
        if($Capture){return $result}
        if($result.code -ne 0){throw 'DIAGNOSTICS_PROCESS_FAILED'}
        return $result.out
    }finally{
        if($started -and -not $process.HasExited){try{$process.Kill();$null=$process.WaitForExit(5000)}catch{}}
        $process.Dispose()
    }
}
function Git([string[]]$Argv){
    $fixed=@('-c',('core.hooksPath='+$script:hooks),'-c','core.fsmonitor=false','-c','submodule.recurse=false','-c','protocol.ext.allow=never','-c','protocol.file.allow=never','-c','http.followRedirects=false','--no-replace-objects','-C',$repo)
    return Invoke-Fixed $git ($fixed+$Argv) 180
}
function Get-PobDiagnosticsRevision{return (Git @('rev-parse','HEAD')).Trim()}
function Assert-Clean{
    Assert-Ordinary $repo $true;Assert-Ordinary (Join-Path $repo '.git') $true
    if($utf8.GetString((Read-Bytes (Join-Path $repo '.git\HEAD') 128)).Trim() -cnotmatch '^[a-f0-9]{40}$'){throw 'DIAGNOSTICS_DETACHED_REQUIRED'}
    if((Git @('status','--porcelain','--untracked-files=all')).Trim() -ne '' -or (Git @('ls-files','-v')) -cmatch '(?m)^[a-zS] '){throw 'DIAGNOSTICS_CLEAN_SOURCE_REQUIRED'}
    if((Git @('rev-parse','--show-toplevel')).Trim().Replace('/','\') -ine $repo){throw 'DIAGNOSTICS_SOURCE_REVIEW'}
    if((Git @('remote','get-url','--all','origin')).Trim() -cnotin @('https://github.com/telldrasilo/PoB-Lab','https://github.com/telldrasilo/PoB-Lab.git')){throw 'DIAGNOSTICS_ORIGIN_REVIEW'}
    foreach($name in @('index.lock','MERGE_HEAD','CHERRY_PICK_HEAD','REVERT_HEAD','rebase-apply','rebase-merge','info\grafts','info\attributes','objects\info\alternates')){
        if(Test-Path -LiteralPath (Join-Path $repo ('.git\'+$name))){throw 'DIAGNOSTICS_GIT_STATE_REVIEW'}
    }
}
function Assert-Pins{
    $lock=Read-Json (Join-Path $repo 'docs\UPSTREAM_LOCK.json') 32768
    foreach($item in @(@('PathOfBuilding',$lock.pob_engine.commit),@('pob-mcp',$lock.pob_mcp.commit))){
        $path=Join-Path $repo ('vendor\'+$item[0]);Assert-Ordinary $path $true
        if($item[1] -cnotmatch '^[a-f0-9]{40}$' -or (Invoke-Fixed $git @('--no-replace-objects','-C',$path,'rev-parse','HEAD')).Trim() -cne $item[1]){throw 'DIAGNOSTICS_PIN_MISMATCH'}
    }
    if($utf8.GetString((Read-Bytes (Join-Path $repo 'vendor\lua-cli\source-commit.txt') 256)).Trim() -cne $lock.luajit.commit){throw 'DIAGNOSTICS_PIN_MISMATCH'}
    Assert-Ordinary (Join-Path $repo 'vendor\lua-cli\luajit.exe')
}
function Assert-SourceBoundary{
    $fixed=@('.gitmodules','.gitattributes','.gitignore','package.json','package-lock.json','docs/UPSTREAM_LOCK.json','workspace','vendor','builds','.env','scripts/start-graphite-tunnel.ps1','scripts/start-readonly-mcp.ps1','scripts/lib','scripts/local-ci-admission.mjs','src/local-ci-admission.mjs','src/request-drain.mjs')
    if((Git (@('diff','--name-only','--no-ext-diff','--no-textconv','--no-renames',$previous,$ApprovedRevision,'--')+$fixed)).Trim() -ne ''){throw 'DIAGNOSTICS_SOURCE_BOUNDARY_REVIEW'}
}
function Program-Hash{
    $entries=@(foreach($name in $programNames){
        $path=Join-Path $program $name;Assert-Ordinary $path
        $expected=Git @('show',($previous+':scripts/windows/'+$name))
        $actual=$utf8.GetString((Read-Bytes $path 1048576))
        if($actual -cne $expected -and $actual -cne $expected.Replace("`n","`r`n")){throw 'DIAGNOSTICS_INSTALLED_PROGRAM_REVIEW'}
        $name+'='+(File-Hash $path)
    })
    return Sha ($utf8.GetBytes(($entries -join "`n")))
}
function Source-Tree{
    $rows=@()
    foreach($line in (Git @('ls-tree','-r',$ApprovedRevision)).Split("`n")){
        if(-not $line){continue}
        if($line -cnotmatch '^100(644|755) blob ([a-f0-9]{40})\t([^\x00-\x1f"]+)$'){throw 'DIAGNOSTICS_SOURCE_TREE_REVIEW'}
        $path=$Matches[3]
        if($path -match '(^|/)(\.\.?|\.git)(/|$)|:|\\|^/|/(\.gitattributes|\.gitmodules)$'){throw 'DIAGNOSTICS_SOURCE_TREE_REVIEW'}
        $rows+=,[pscustomobject]@{path=$path;blob=$Matches[2]}
    }
    if($rows.Count -eq 0 -or @($rows | Group-Object { $_.path.ToLowerInvariant() } | Where-Object {$_.Count -ne 1}).Count){throw 'DIAGNOSTICS_SOURCE_TREE_REVIEW'}
    return $rows
}
function Assert-Staged([string]$Root){
    Assert-Private $Root $true
    $rows=@(Source-Tree)
    foreach($row in $rows){
        $file=Join-Path $Root $row.path;Assert-Ordinary $file
        $bytes=Read-Bytes $file 33554432
        $header=[Text.Encoding]::ASCII.GetBytes('blob '+$bytes.Length+[char]0)
        $hash=[Security.Cryptography.SHA1]::Create()
        try{
            $null=$hash.TransformBlock($header,0,$header.Length,$header,0)
            $null=$hash.TransformFinalBlock($bytes,0,$bytes.Length)
            $actual=([BitConverter]::ToString($hash.Hash)).Replace('-','').ToLowerInvariant()
        }finally{$hash.Dispose()}
        if($actual -cne $row.blob){
            $script:stagedSourceDiagnostic=[ordered]@{kind='BLOB';expectedBlob=$row.blob;actualBlob=$actual}
            # Only an already inventoried public source name, never Root or an
            # owner-local absolute path. Other names are omitted from diagnostics.
            if($row.path -cmatch '^[A-Za-z0-9._/-]{1,512}$' -and $row.path -cnotmatch '(^|/)\.\.?(?:/|$)|^/|//'){
                $script:stagedSourceDiagnostic.relativePath=$row.path
            }
            throw 'DIAGNOSTICS_STAGED_SOURCE_CHANGED'
        }
    }
    $files=@(Get-ChildItem -LiteralPath $Root -Recurse -Force -File)
    if($files.Count -ne $rows.Count){
        $script:stagedSourceDiagnostic=[ordered]@{kind='FILE_COUNT';expectedCount=[int]$rows.Count;actualCount=[int]$files.Count}
        throw 'DIAGNOSTICS_STAGED_SOURCE_CHANGED'
    }
    foreach($entry in Get-ChildItem -LiteralPath $Root -Recurse -Force){
        if($entry.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'DIAGNOSTICS_STAGED_SOURCE_CHANGED'}
    }
}
function Read-TestStreams([int]$Code,[byte[]]$Stdout,[int]$A,[byte[]]$Stderr,[int]$B){
    # Localized stderr may not be UTF-8. Retain the other complete stream
    # and an exact private byte tail. A decoding fault can never yield PASS.
    $result=[pscustomobject]@{code=$Code;out='';err='';invalid=@{}}
    foreach($key in @('out','err')){
        if($key -ceq 'out'){$buffer=$Stdout;$size=$A}else{$buffer=$Stderr;$size=$B}
        try{$result.$key=$utf8.GetString($buffer,0,$size)}
        catch{
            $start=[Math]::Max(0,$size-4096)
            $result.invalid[$key]=[ordered]@{bytes=$size;base64=[Convert]::ToBase64String($buffer,$start,$size-$start)}
        }
    }
    return $result
}
function Save-TestDiagnostic($Result,[string]$Kind,[string]$Outcome){
    $id=[guid]::NewGuid().ToString('N')
    $script:testDiagnostic=[ordered]@{kind=$Kind;outcome=$Outcome;code=$Result.code;record='NOT_SAVED';stdoutChars=$Result.out.Length;stderrChars=$Result.err.Length}
    if($Kind -ceq 'NativeChecks'){
        try{$script:testDiagnostic.native=Read-DxFailure $Result.out}catch{$script:testDiagnostic.native='UNAVAILABLE'}
    }
    # Private, pre-Stop only. Never export child streams or replace the initial
    # failure with a secondary diagnostic write error. No writes after Stop.
    if($Action -cne 'Check'){return}
    try{
        $entry=[ordered]@{schema='POB_CHECK_FAILURE_V1';id=$id;sourceRevision=$ApprovedRevision;kind=$Kind;outcome=$Outcome;code=$Result.code}
        foreach($key in @('out','err')){
            if($Result.invalid.ContainsKey($key)){$entry[$key]=$Result.invalid[$key];continue}
            $v=[string]$Result.$key
            $entry[$key]=[ordered]@{length=$v.Length;sha256=(Sha ($utf8.GetBytes($v)));tail=$v.Substring([Math]::Max(0,$v.Length-4096))}
        }
        Write-Bytes (Join-Path $state ('dx-failure-'+$id+'.json')) (Json-Bytes $entry)
        $script:testDiagnostic.record=$id
    }catch{$script:testDiagnostic.record='WRITE_FAILED'}
}
function Invoke-TestWorker([string]$Root,[ValidateSet('SourceCheck','Unit','NativeChecks','StreamCheck')][string]$Kind,[bool]$Capture=$false){
    $seconds=switch -CaseSensitive ($Kind){'SourceCheck'{140};'Unit'{320};'NativeChecks'{200};'StreamCheck'{35}}
    $worker=Join-Path $Root 'scripts\windows\PobDiagnosticsTestWorker.ps1'
    Assert-Ordinary $worker
    try{$result=Invoke-Fixed $ps @('-NoProfile','-ExecutionPolicy','RemoteSigned','-File',$worker,'-Kind',$Kind) $seconds $true $true}
    catch{
        $script:testDiagnostic=[ordered]@{kind=$Kind;outcome='UNVERIFIED';record='NO_COMPLETE_STREAMS'}
        throw 'DIAGNOSTICS_TEST_SCOPE_UNVERIFIED'
    }
    $markers=[regex]::Matches($result.out,'(?m)^POB_CI_DIAGNOSTICS_TEST_SCOPE_CLOSING ([0-9]{1,3})\r?$')
    if($result.invalid.Count -ne 0 -or $result.code -cnotin @(0,1) -or $markers.Count -ne 1 -or [int]$markers[0].Groups[1].Value -ne $result.code -or
       $result.out.TrimEnd() -cnotmatch ('POB_CI_DIAGNOSTICS_TEST_SCOPE_CLOSING '+$result.code+'$')){
        Save-TestDiagnostic $result $Kind 'UNVERIFIED'
        throw 'DIAGNOSTICS_TEST_SCOPE_UNVERIFIED'
    }
    if($Kind -ceq 'StreamCheck'){
        $outOk=$result.out -cmatch '\APOB_DX_HOST_LINE\r?\nPOB_DX_OUTPUT_LINE\r?\nPOB_CI_DIAGNOSTICS_TEST_SCOPE_CLOSING 0\r?\n\z'
        $errOk=$result.err -cmatch '\APOB_DX_ERROR_LINE\r?\n\z'
        if($result.code -ne 0 -or -not $outOk -or -not $errOk){
            Save-TestDiagnostic $result $Kind 'UNVERIFIED'
            $script:testDiagnostic.stdoutVerified=$outOk
            $script:testDiagnostic.stderrVerified=$errOk
            throw 'DIAGNOSTICS_TEST_STREAM_UNVERIFIED'
        }
    }
    if($result.code -ne 0){Save-TestDiagnostic $result $Kind 'FAILED'}
    if($Kind -ceq 'NativeChecks' -and $result.code -eq 0 -and $result.out -cmatch '(?m)^DX_(FAILURE_V1|FAILED_SUITE) '){
        Save-TestDiagnostic $result $Kind 'UNVERIFIED'
        throw 'DIAGNOSTICS_TEST_SCOPE_UNVERIFIED'
    }
    if($Capture){return $result}
    if($result.code -ne 0){throw 'DIAGNOSTICS_TEST_FAILED'}
    return $result.out
}
function Test-Unit([string]$Root){
    $saved=$script:working;$script:working=$Root
    try{
        $null=Invoke-TestWorker $Root 'SourceCheck'
        $run=Invoke-TestWorker $Root 'Unit' $true
        if($run.code -ne 0){throw 'DIAGNOSTICS_TEST_FAILED'}
        $counts=[ordered]@{}
        foreach($name in @('tests','pass','fail','cancelled','skipped','todo')){
            $m=[regex]::Matches($run.out,('(?m)^# '+$name+' ([0-9]{1,6})\r?$'))
            if($m.Count -ne 1){throw 'DIAGNOSTICS_TEST_SUMMARY_UNVERIFIED'}
            $counts[$name]=[int]$m[0].Groups[1].Value
        }
        if($counts.tests -le 0 -or $counts.pass -le 0 -or $counts.fail -ne 0 -or $counts.cancelled -ne 0 -or $counts.todo -ne 0 -or $counts.tests -ne $counts.pass+$counts.skipped){throw 'DIAGNOSTICS_TEST_FAILED'}
        return $counts
    }finally{$script:working=$saved}
}
function Invoke-AdmissionCheck{
    $managed=Invoke-Fixed $node @((Join-Path $stage 'scripts\ci\check-pob-ci-diagnostics.mjs'),'--managed-idle') 20 $true
    if($managed.code -ne 0 -or $managed.out.Trim() -cne 'POB_MANAGED_VM_CI_IDLE'){throw 'DIAGNOSTICS_MANAGED_VM_CI_BUSY_OR_UNVERIFIED'}
    $result=Invoke-Fixed $node @('--no-warnings',(Join-Path $repo 'scripts\local-ci-admission.mjs'),'check') 20 $true
    if($result.code -ne 0){
        if($result.err.Trim() -ceq 'CI_BUSY_OR_RECOVERY'){throw 'CI_BUSY_OR_RECOVERY'}
        throw 'DIAGNOSTICS_ADMISSION_UNVERIFIED'
    }
    if($result.out.Trim() -cne 'POB_CI_QUEUE_IDLE'){throw 'DIAGNOSTICS_ADMISSION_UNVERIFIED'}
}
function Controller([string]$Operation){
    return Invoke-Fixed $ps @('-NoProfile','-ExecutionPolicy','RemoteSigned','-File',$controller,'-Action',$Operation) 120
}
function Assert-PobDiagnosticsStoppedIdle{
    if((Controller 'Status').Trim() -cne 'STOPPED' -or (Test-Path -LiteralPath (Join-Path $state 'ci-admission.epoch'))){throw 'DIAGNOSTICS_STOP_UNVERIFIED'}
    Invoke-AdmissionCheck
}
function Protected-Snapshot{
    $paths=@((Join-Path $repo 'workspace\secrets\mcp-authorization.txt'),$configPath,(Join-Path $repo '.env'),
      (Join-Path $legacy 'control-plane-key.dpapi'),(Join-Path $legacy 'pob-tunnel-id.txt'),
      (Join-Path $state 'poe2-readonly.json'),(Join-Path $state 'vm-ci.json'),(Join-Path $state 'managed-lifecycle.enabled'),
      (Join-Path $state 'ci-admission.epoch'),(Join-Path $state 'ci.sqlite'),(Join-Path $state 'ci.sqlite-journal'),
      (Join-Path $state 'ci.sqlite-wal'),(Join-Path $state 'ci.sqlite-shm'),
      (Join-Path $repo 'docs\UPSTREAM_LOCK.json'),(Join-Path $repo 'vendor\lua-cli\source-commit.txt'),
      (Join-Path $repo 'vendor\lua-cli\luajit.exe'),(Join-Path $env:USERPROFILE '.ssh\pob-ci-host'),(Join-Path $env:USERPROFILE '.ssh\known_hosts'))
    $paths+=@($programNames | ForEach-Object {Join-Path $program $_})
    $result=[ordered]@{};foreach($path in $paths){$result[$path]=File-Hash $path}
    return $result
}
function Assert-PobDiagnosticsProtected([bool]$Enabled){
    Assert-Clean;Assert-Pins
    Assert-PobDiagnosticsConfigurationSecurity $script:configurationSecurity
    $current=Protected-Snapshot
    foreach($path in $script:baseline.Keys){
        $expected=if($Enabled -and $path -ieq $configPath){$script:enabledConfigHash}else{$script:baseline[$path]}
        if($current[$path] -cne $expected){throw 'DIAGNOSTICS_PROTECTED_CHANGED'}
    }
    if((Program-Hash) -cne $script:plan.programSha256){throw 'DIAGNOSTICS_PROTECTED_CHANGED'}
}
function Write-PobDiagnosticsJournal($Record){
    if($null -eq $script:plan -or $Record.attemptId -cne $script:plan.attemptId){throw 'DIAGNOSTICS_JOURNAL_CAS_FAILED'}
    $bytes=Json-Bytes $Record;if($bytes.Length -gt 8192){throw 'DIAGNOSTICS_JOURNAL_LIMIT'}
    Write-Bytes $journalPath $bytes $script:journalHash
    $script:journalHash=Sha $bytes
}
function Install-PobDiagnosticsSentinel{
    if($script:sentinelInstalled){
        if((File-Hash $lastUpdate) -cne $script:sentinelHash){throw 'DIAGNOSTICS_SENTINEL_CAS_FAILED'}
        return
    }
    Write-Bytes $lastUpdate $script:sentinelBytes $script:originalReceiptHash
    $script:sentinelInstalled=$true
}
function Restore-PobDiagnosticsSentinel{
    $terminal=Read-Json $journalPath 8192
    if($terminal.attemptId -cne $script:plan.attemptId -or $terminal.state -cnotin @('VERIFIED_STOPPED','ROLLED_BACK_STOPPED') -or (File-Hash $lastUpdate) -cne $script:sentinelHash){throw 'DIAGNOSTICS_SENTINEL_CAS_FAILED'}
    if($script:originalReceiptHash -ceq 'ABSENT'){
        Remove-Item -LiteralPath $lastUpdate
        if(Test-Path -LiteralPath $lastUpdate){throw 'DIAGNOSTICS_SENTINEL_UNVERIFIED'}
    }else{Write-Bytes $lastUpdate $script:originalReceipt $script:sentinelHash}
    $script:sentinelInstalled=$false
}
function Set-PobDiagnosticsRevision([string]$Revision){
    Assert-Clean
    $null=Git @('checkout','--detach','--no-overwrite-ignore',$Revision)
    Assert-Clean
}
function Test-PobDiagnosticsRuntime{Assert-Pins;return Test-Unit $repo}
function Enable-PobDiagnosticsConfiguration{
    Write-PobDiagnosticsConfigurationBytes $script:enabledConfig $script:plan.configBeforeSha256 $script:configurationSecurity
    return $script:enabledConfigHash
}
function Restore-PobDiagnosticsConfiguration{Write-PobDiagnosticsConfigurationBytes $script:originalConfig $script:enabledConfigHash $script:configurationSecurity}
function Assert-PobDiagnosticsGuest{
    $run=Invoke-Fixed $node @('--no-warnings',(Join-Path $repo 'scripts\ci\check-pob-ci-diagnostics.mjs')) 45 $true
    if($run.code -ne 0 -or $run.err.Trim() -ne '' -or $run.out.Trim() -cne 'POB_CI_DIAGNOSTICS_FIXED_READ_OK'){throw 'DIAGNOSTICS_GUEST_NOT_READY'}
}
function Get-PobDiagnosticsNow{return [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()}
function Assert-NoPriorMigration{
    if(Test-Path -LiteralPath $journalPath){throw 'DIAGNOSTICS_EXISTING_MIGRATION_REVIEW'}
    $null=Controller 'LastUpdate'
    if(Test-Path -LiteralPath $lastUpdate){
        $old=Read-Json $lastUpdate 8192
        if($old.status -cin @('IN_PROGRESS','RECOVERY_REQUIRED')){throw 'DIAGNOSTICS_PRIOR_RECOVERY_REQUIRED'}
    }
}

try{
    $script:working=$repo
    Assert-Private $state $true;Assert-Ordinary $program $true
    $configurationSecurity=Get-PobDiagnosticsConfigurationSecurity
    $configurationSecurityHash=Sha (Json-Bytes $configurationSecurity)
    $initialConfigurationHash=File-Hash $configPath
    foreach($path in @($ps,$tar,$node,$git,$controller)){Assert-Ordinary $path}
    $script:hooks=Join-Path $state 'managed-no-hooks';Assert-Ordinary $script:hooks $true
    if(@(Get-ChildItem -LiteralPath $script:hooks -Force).Count -ne 0){throw 'DIAGNOSTICS_HOOKS_REVIEW'}
    Assert-Clean
    if((Get-PobDiagnosticsRevision) -cne $previous){throw 'DIAGNOSTICS_PRIOR_RUNTIME_REVIEW'}
    $programHash=Program-Hash
    $config=Read-Configuration
    $null=Controller 'Preflight';Assert-Pins
    # Fixed empty sibling only: verify the actual creator/owner compatibility
    # and cleanup before Fetch/Stop; never rewrite the config or an existing ACL.
    Write-PobDiagnosticsConfigurationBytes ([byte[]]@()) $initialConfigurationHash $configurationSecurity -Probe
    if($Action -ceq 'Check'){
        $operationStage='FETCH'
        $null=Git @('fetch','--no-tags','--no-recurse-submodules','--no-auto-maintenance','origin','refs/heads/codex/pob-vmci-diagnostics-runtime')
        if((Git @('rev-parse','FETCH_HEAD')).Trim() -cne $ApprovedRevision){throw 'DIAGNOSTICS_SOURCE_REVIEW'}
        $null=Git @('merge-base','--is-ancestor',$previous,$ApprovedRevision)
        $null=Source-Tree;Assert-SourceBoundary
        $operationStage='STAGE'
        $stageName='dx-stage-'+[guid]::NewGuid().ToString('N')
        $stage=Join-Path $state $stageName
        New-Item -ItemType Directory -Path $stage | Out-Null;Assert-Private $stage $true
        $archive=Join-Path $state ($stageName+'.tar')
        $null=Git (Get-PobDiagnosticsArchiveArguments $archive $ApprovedRevision)
        Assert-Private $archive
        if((Get-Item -LiteralPath $archive).Length -gt 134217728){throw 'DIAGNOSTICS_SOURCE_LIMIT'}
        $null=Invoke-Fixed $tar @('-xf',$archive,'-C',$stage) 120
        Assert-Staged $stage
        foreach($name in @('Install-PobCiDiagnostics.ps1','DiagnosticsMigration.ps1','Test-PobCiDiagnostics.ps1')){
            if((File-Hash (Join-Path $PSScriptRoot $name)) -cne (File-Hash (Join-Path $stage ('scripts\windows\'+$name)))){throw 'DIAGNOSTICS_PACKAGE_REVIEW'}
        }
        $operationStage='STREAM_CHECK'
        $null=Invoke-TestWorker $stage 'StreamCheck'
        Write-Host 'POB_CI_CHILD_STREAMS_OK'
        $operationStage='NATIVE_CHECK'
        Write-Host 'Checking the staged Windows parser, transaction fixtures and contained synthetic worker.'
        $native=Invoke-TestWorker $stage 'NativeChecks'
        if($native -notmatch '(?m)^POB_WINDOWS_JOB_DESCENDANT_CLEANUP_OK\r?$'){throw 'DIAGNOSTICS_NATIVE_TEST_FAILED'}
        if($native -notmatch '(?m)^POB_CI_DIAGNOSTICS_TRANSACTION_FIXTURES_PASS; count=9\r?$'){throw 'DIAGNOSTICS_NATIVE_TEST_FAILED'}
        if($native -notmatch '(?m)^POB_CI_DIAGNOSTICS_FILE_AND_NOSTART_FIXTURES_OK\r?$'){throw 'DIAGNOSTICS_NATIVE_TEST_FAILED'}
        if($native -notmatch '(?m)^POB_CI_DIAGNOSTICS_LEGACY_CONFIG_FIXTURES_OK\r?$'){throw 'DIAGNOSTICS_NATIVE_TEST_FAILED'}
        if($native -notmatch '(?m)^POB_CI_DIAGNOSTICS_ARCHIVE_FIXTURE_OK\r?$'){throw 'DIAGNOSTICS_NATIVE_TEST_FAILED'}
        if($native -notmatch '(?m)^POB_CI_DIAGNOSTICS_TEST_DEADLINE_CLEANUP_OK\r?$'){throw 'DIAGNOSTICS_NATIVE_TEST_FAILED'}
        $operationStage='UNIT_CHECK';Write-Host 'Checking the complete staged Windows Node suite.'
        $tests=Test-Unit $stage
        Assert-Staged $stage;Assert-Clean;Assert-Pins
        if((Get-PobDiagnosticsRevision) -cne $previous -or (Program-Hash) -cne $programHash){throw 'DIAGNOSTICS_BASE_CHANGED'}
        Assert-PobDiagnosticsConfigurationSecurity $configurationSecurity
        if((File-Hash $configPath) -cne $initialConfigurationHash){throw 'DIAGNOSTICS_FILE_CAS_FAILED'}
        $prepared=[ordered]@{schema='POB_CI_DIAGNOSTICS_CHECK_V1';sourceRevision=$ApprovedRevision;previousRevision=$previous;stageName=$stageName;programSha256=$programHash;nodeSha256=(File-Hash $node);gitSha256=(File-Hash $git);configurationSha256=$initialConfigurationHash;configurationSecuritySha256=$configurationSecurityHash;tests=$tests;native='PASS';recordedUtcMs=(Get-PobDiagnosticsNow)}
        Write-Bytes $checkPath (Json-Bytes $prepared) (File-Hash $checkPath)
        Write-Output ('POB_CI_DIAGNOSTICS_NATIVE_CHECK_PASS '+$ApprovedRevision)
        Write-Output (([ordered]@{schema='POB_CI_DIAGNOSTICS_PREPARED_V1';sourceRevision=$ApprovedRevision;stageName=$stageName;tests=$tests;native='PASS'} | ConvertTo-Json -Compress -Depth 4))
        Write-Output 'CHECK_ONLY; installed runtime, configuration, worker and CI queue unchanged'
        return
    }
    $check=Read-Json $checkPath
    if($check.schema -cne 'POB_CI_DIAGNOSTICS_CHECK_V1' -or $check.sourceRevision -cne $ApprovedRevision -or $check.previousRevision -cne $previous -or
       $check.stageName -cnotmatch '^dx-stage-[a-f0-9]{32}$' -or $check.native -cne 'PASS' -or
       $check.programSha256 -cne $programHash -or $check.nodeSha256 -cne (File-Hash $node) -or $check.gitSha256 -cne (File-Hash $git) -or
       -not $check.PSObject.Properties['configurationSha256'] -or $check.configurationSha256 -cne $initialConfigurationHash -or
       -not $check.PSObject.Properties['configurationSecuritySha256'] -or $check.configurationSecuritySha256 -cne $configurationSecurityHash){throw 'DIAGNOSTICS_NATIVE_CHECK_REQUIRED'}
    $stage=Join-Path $state $check.stageName;Assert-Staged $stage;Assert-SourceBoundary
    foreach($name in @('Install-PobCiDiagnostics.ps1','DiagnosticsMigration.ps1','Test-PobCiDiagnostics.ps1')){
        if((File-Hash (Join-Path $PSScriptRoot $name)) -cne (File-Hash (Join-Path $stage ('scripts\windows\'+$name)))){throw 'DIAGNOSTICS_PACKAGE_REVIEW'}
    }
    # This check is read-only and must fail before Stop/sentinel/guest work for
    # every unresolved job. The separate reviewed recovery is not invoked here.
    if([string]::IsNullOrWhiteSpace($GuestReceipt)){throw 'DIAGNOSTICS_GUEST_RECEIPT_REQUIRED'}
    $null=Assert-GuestReceipt $GuestReceipt
    Invoke-AdmissionCheck
    Assert-NoPriorMigration
    $status=(Controller 'Status').Trim();$wasRunning=$status.StartsWith('Worker: ')
    if(-not $wasRunning -and $status -cne 'STOPPED'){throw 'DIAGNOSTICS_WORKER_REVIEW'}
    if($wasRunning){
        $worker=Read-Json (Join-Path $state 'managed-worker.json') 8192
        if($worker.phase -ceq 'STARTING' -or $worker.revision -cne $previous){throw 'DIAGNOSTICS_WORKER_REVIEW'}
        if($worker.PSObject.Properties['poe2Imports'] -and ($worker.poe2Imports -isnot [bool] -or $worker.poe2Imports)){throw 'DIAGNOSTICS_POE2_PROFILE_REFUSED'}
    }
    $programMutex=[Threading.Mutex]::new($false,('Local\PoB-Lab-Managed-'+$sid+'-Program'))
    try{$programHeld=$programMutex.WaitOne(0)}catch [Threading.AbandonedMutexException]{$programHeld=$true}
    if(-not $programHeld){throw 'DIAGNOSTICS_PROGRAM_BUSY'}
    $operationStage='STOP'
    $null=Controller 'Stop'
    $lifecycleMutex=[Threading.Mutex]::new($false,('Local\PoB-Lab-Managed-'+$sid+'-Lifecycle'))
    try{$lifecycleHeld=$lifecycleMutex.WaitOne(0)}catch [Threading.AbandonedMutexException]{$lifecycleHeld=$true}
    if(-not $lifecycleHeld){throw 'DIAGNOSTICS_LIFECYCLE_BUSY'}
    Assert-PobDiagnosticsStoppedIdle;Assert-Clean;Assert-NoPriorMigration;Assert-Pins
    if((Get-PobDiagnosticsRevision) -cne $previous -or (Program-Hash) -cne $programHash){throw 'DIAGNOSTICS_BASE_CHANGED'}
    Assert-PobDiagnosticsConfigurationSecurity $configurationSecurity
    if((File-Hash $configPath) -cne $initialConfigurationHash){throw 'DIAGNOSTICS_FILE_CAS_FAILED'}
    $baseline=Protected-Snapshot;$originalConfig=Read-Bytes $configPath 16384
    $config=Read-Configuration
    if($config.PSObject.Properties['readDiagnosticsEnabled']){$config.readDiagnosticsEnabled=$true}else{$config | Add-Member -NotePropertyName readDiagnosticsEnabled -NotePropertyValue $true}
    $enabledConfig=Json-Bytes $config;$enabledConfigHash=Sha $enabledConfig
    if(Test-Path -LiteralPath $lastUpdate){$originalReceipt=Read-Bytes $lastUpdate 8192;$originalReceiptHash=Sha $originalReceipt}
    $attempt=[guid]::NewGuid().ToString('N');$backup=Join-Path $state ('dx-backup-'+$attempt)
    New-Item -ItemType Directory -Path $backup | Out-Null;Assert-Private $backup $true
    Write-Bytes (Join-Path $backup 'config.before.json') $originalConfig
    if($originalReceiptHash -cne 'ABSENT'){Write-Bytes (Join-Path $backup 'last-update.before.json') $originalReceipt}
    $plan=[pscustomobject]@{attemptId=$attempt;previousRevision=$previous;sourceRevision=$ApprovedRevision;configBeforeSha256=(Sha $originalConfig);configAfterSha256=$enabledConfigHash;programSha256=$programHash;guestReceiptSha256=$null;startedUtcMs=(Get-PobDiagnosticsNow);originalReceiptSha256=$originalReceiptHash;backupName=('dx-backup-'+$attempt);protected=$baseline}
    Write-Bytes (Join-Path $backup 'plan.json') (Json-Bytes $plan)
    $sentinel=[ordered]@{version=1;attempt_id=$attempt;previous_sha=$previous;target_sha=$ApprovedRevision;actual_sha=$previous;started_at=[DateTime]::UtcNow.ToString('o');finished_at=$null;stage='PREFLIGHT';status='IN_PROGRESS';rollback='NOT_RUN';readiness='STOPPED';reason='CI_DIAGNOSTICS_MIGRATION';tests=$null;protected_unchanged='NOT_RUN'}
    $sentinelBytes=Json-Bytes $sentinel;$sentinelHash=Sha $sentinelBytes
    Write-Bytes (Join-Path $backup 'sentinel.json') $sentinelBytes
    Write-PobDiagnosticsJournal ([ordered]@{schema='POB_CI_DIAGNOSTICS_HOST_MIGRATION_V1';attemptId=$attempt;sourceRevision=$ApprovedRevision;previousRevision=$previous;stage='AWAITING_GUEST';state='IN_PROGRESS';startedUtcMs=$plan.startedUtcMs;finishedUtcMs=$null})
    Install-PobDiagnosticsSentinel
    $operationStage='AWAITING_GUEST'
    $guestText=$GuestReceipt
    $null=Assert-GuestReceipt $guestText
    $plan.guestReceiptSha256=Sha ($utf8.GetBytes($guestText))
    Write-Bytes (Join-Path $backup 'guest-install-receipt.json') ($utf8.GetBytes($guestText))
    Write-Bytes (Join-Path $backup 'plan.json') (Json-Bytes $plan) (File-Hash (Join-Path $backup 'plan.json'))
    . (Join-Path $stage 'scripts\windows\DiagnosticsMigration.ps1')
    $operationStage='COMMIT'
    $result=Invoke-PobDiagnosticsCommit $ApprovedRevision $plan
    if($result.state -cnotin @('VERIFIED_STOPPED','ROLLED_BACK_STOPPED')){throw 'DIAGNOSTICS_RECOVERY_REQUIRED'}
    $lifecycleMutex.ReleaseMutex();$lifecycleHeld=$false
    if($wasRunning){
        $operationStage='START'
        $ready=(Controller 'Start').Trim()
        if($ready -cnotin @('LOCAL_READY','TRANSPORT_STARTED')){throw 'DIAGNOSTICS_START_UNVERIFIED'}
        $restartState=if($result.state -ceq 'VERIFIED_STOPPED'){'VERIFIED_RUNNING'}else{'ROLLED_BACK_RUNNING'}
        Write-PobDiagnosticsJournal ([ordered]@{schema='POB_CI_DIAGNOSTICS_HOST_MIGRATION_V1';attemptId=$plan.attemptId;sourceRevision=$ApprovedRevision;previousRevision=$previous;stage='START';state=$restartState;readiness=$ready})
        Write-Output ('POB_MANAGED_'+$ready+'; migration='+$result.state)
    }
    $operationStage='COMPLETE'
    Write-Output ($result | ConvertTo-Json -Compress -Depth 6)
    if($result.state -ceq 'ROLLED_BACK_STOPPED'){throw 'DIAGNOSTICS_MIGRATION_ROLLED_BACK'}
}catch{
    $message=$_.Exception.Message
    if($message -cnotmatch '^[A-Z_]{1,80}$'){$message='DIAGNOSTICS_OPERATION_FAILED'}
    if($operationStage -ceq 'START' -and $null -ne $plan){
        $restartObservation='UNVERIFIED'
        try{
            $afterStart=(Controller 'Status').Trim()
            if($afterStart -ceq 'STOPPED'){$restartObservation='STOPPED'}
            elseif($afterStart.StartsWith('Worker: ')){$restartObservation='WORKER_REPORTED'}
        }catch{}
        try{Write-PobDiagnosticsJournal ([ordered]@{schema='POB_CI_DIAGNOSTICS_HOST_MIGRATION_V1';attemptId=$plan.attemptId;sourceRevision=$ApprovedRevision;previousRevision=$previous;stage='START';state='RESTART_UNVERIFIED';observed=$restartObservation;reason=$message;startedUtcMs=$plan.startedUtcMs;finishedUtcMs=(Get-PobDiagnosticsNow)})}catch{}
    }elseif($sentinelInstalled){
        try{Write-PobDiagnosticsJournal ([ordered]@{schema='POB_CI_DIAGNOSTICS_HOST_MIGRATION_V1';attemptId=$plan.attemptId;sourceRevision=$ApprovedRevision;previousRevision=$previous;stage='REVIEW';state='RECOVERY_REQUIRED';reason=$message;startedUtcMs=$plan.startedUtcMs;finishedUtcMs=(Get-PobDiagnosticsNow)})}catch{}
    }
    [Console]::Error.WriteLine($message)
    $type=$_.Exception.GetType().FullName
    if($type -cnotmatch '^[A-Za-z0-9_.]{1,120}$'){$type='OTHER'}
    $details=[ordered]@{stage=$operationStage;exceptionType=$type;hresult=[int]$_.Exception.HResult;scriptLine=[int]$_.InvocationInfo.ScriptLineNumber}
    if($null -ne $configurationDiagnostic -and $configurationDiagnostic.role -cin @('CONFIG_FILE','CONFIG_DIRECTORY','CONFIG_TEMPORARY') -and
       $configurationDiagnostic.changeMask -is [int] -and $configurationDiagnostic.changeMask -ge 0 -and $configurationDiagnostic.changeMask -le 15){
        $details.pathRole=$configurationDiagnostic.role
        # 1 owner, 2 group, 4 DACL, 8 contents; 0 means metadata/creator failure.
        $details.changeMask=$configurationDiagnostic.changeMask
    }
    if($message -ceq 'DIAGNOSTICS_STAGED_SOURCE_CHANGED' -and $null -ne $stagedSourceDiagnostic){$details.stagedSource=$stagedSourceDiagnostic}
    if($null -ne $testDiagnostic){$details.test=$testDiagnostic}
    [Console]::Error.WriteLine(($details | ConvertTo-Json -Depth 6 -Compress))
    if($message -ceq 'CI_BUSY_OR_RECOVERY'){[Console]::Error.WriteLine('Complete only the separately approved scoped CI recovery; this installer changed no admission state.')}
    exit 1
}finally{
    if($lifecycleHeld){$lifecycleMutex.ReleaseMutex()}
    if($null -ne $lifecycleMutex){$lifecycleMutex.Dispose()}
    if($programHeld){$programMutex.ReleaseMutex()}
    if($null -ne $programMutex){$programMutex.Dispose()}
}
