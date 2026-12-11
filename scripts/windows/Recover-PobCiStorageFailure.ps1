#requires -Version 5.1
# One-incident source candidate; apply needs separate explicit owner approval.
# No gateway stop, enrollment, epoch/credential change, or automatic retry.
[CmdletBinding()]
param([string]$GuestReceipt='', [switch]$ApprovedApply)
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$job='137b28cc-3511-4373-9fe0-b0e9f4f38c23'
$ack='CONFIRM '+$job+' FAIL'

function Assert-Ordinary([string]$Path,[bool]$Directory=$false){
    $item=Get-Item -LiteralPath $Path -Force
    if([bool]$item.PSIsContainer -ne $Directory -or
       ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'CI_RECOVERY_PATH_REVIEW'}
    $parent=Split-Path -Parent $item.FullName
    while($parent){
        $p=Get-Item -LiteralPath $parent -Force
        if(-not $p.PSIsContainer -or ($p.Attributes -band [IO.FileAttributes]::ReparsePoint)){
            throw 'CI_RECOVERY_PATH_REVIEW'
        }
        $next=Split-Path -Parent $parent
        if($next -eq $parent){break};$parent=$next
    }
}

function Assert-Private([string]$Path,[bool]$Directory=$false){
    Assert-Ordinary $Path $Directory
    $acl=Get-Acl -LiteralPath $Path
    $trusted=@($sid,'S-1-5-18','S-1-5-32-544') # Current owner, SYSTEM, Administrators.
    if($acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -cnotin $trusted){
        throw 'CI_RECOVERY_PRIVATE_PATH_REQUIRED'
    }
    foreach($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){
        if($rule.AccessControlType -eq [Security.AccessControl.AccessControlType]::Allow -and
           ($rule.PropagationFlags -band [Security.AccessControl.PropagationFlags]::InheritOnly) -eq 0 -and
           $rule.IdentityReference.Value -cnotin $trusted){throw 'CI_RECOVERY_PRIVATE_PATH_REQUIRED'}
    }
}

function Read-Receipt([string]$Path){
    Assert-Private $Path
    # FileShare.Read prevents a writer/replacement while this snapshot is read.
    $stream=[IO.File]::Open($Path,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)
    try{
        if($stream.Length -lt 1 -or $stream.Length -gt 8192){throw 'CI_RECOVERY_RECEIPT_INVALID'}
        $length=[int]$stream.Length;$bytes=New-Object byte[] $length;$offset=0
        while($offset -lt $length){
            $n=$stream.Read($bytes,$offset,$length-$offset)
            if($n -le 0){throw 'CI_RECOVERY_RECEIPT_INVALID'};$offset+=$n
        }
        if($stream.ReadByte() -ne -1){throw 'CI_RECOVERY_RECEIPT_INVALID'}
        $text=([Text.UTF8Encoding]::new($false,$true)).GetString($bytes)
        # Windows PowerShell 5.1 Set-Content -Encoding UTF8 adds one file BOM.
        # Remove only that file marker; the compact guest JSON is unchanged.
        if($text.Length -gt 0 -and $text[0] -eq [char]0xfeff){$text=$text.Substring(1)}
        return $text
    }finally{$stream.Dispose()}
}

function Invoke-Recovery([ValidateSet('preview','preview-receipt','apply')][string]$Action,[string]$InputJson=''){
    $bytes=([Text.UTF8Encoding]::new($false,$true)).GetBytes($InputJson)
    if($bytes.Length -gt 16384 -or $cli.Contains('"') -or $cli -match '[\x00-\x1f]'){
        throw 'CI_RECOVERY_PATH_REVIEW'
    }
    $start=[Diagnostics.ProcessStartInfo]::new()
    $start.FileName=$node;$start.Arguments='--no-warnings "'+$cli+'" '+$Action
    $start.UseShellExecute=$false;$start.CreateNoWindow=$true
    $start.RedirectStandardInput=$true;$start.RedirectStandardOutput=$true;$start.RedirectStandardError=$true
    $start.WorkingDirectory=$PSScriptRoot
    # Do not inherit NODE_OPTIONS, loader hooks, or arbitrary runtime settings.
    $start.EnvironmentVariables.Clear()
    foreach($name in @('SystemRoot','WINDIR','SystemDrive','ComSpec','TEMP','TMP','USERPROFILE','LOCALAPPDATA','APPDATA','ProgramFiles','ProgramFiles(x86)')){
        $value=[Environment]::GetEnvironmentVariable($name)
        if($null -ne $value){$start.EnvironmentVariables[$name]=$value}
    }
    $start.EnvironmentVariables['PATH']=(Join-Path $env:SystemRoot 'System32')
    # Cooperative internal marker; the named mutex is actually held below.
    $start.EnvironmentVariables['POB_CI_RECOVERY_LIFECYCLE_HELD']=$job
    $process=[Diagnostics.Process]::new();$process.StartInfo=$start;$started=$false
    try{
        if(-not $process.Start()){throw 'CI_RECOVERY_STATE_REVIEW'}
        $started=$true;$watch=[Diagnostics.Stopwatch]::StartNew()
        $outBytes=New-Object byte[] 4097;$errBytes=New-Object byte[] 257
        $outCount=0;$errCount=0;$outDone=$false;$errDone=$false;$inputClosed=$false
        $outTask=$process.StandardOutput.BaseStream.ReadAsync($outBytes,0,$outBytes.Length)
        $errTask=$process.StandardError.BaseStream.ReadAsync($errBytes,0,$errBytes.Length)
        $inputTask=$process.StandardInput.BaseStream.WriteAsync($bytes,0,$bytes.Length)
        while(-not $process.HasExited -or -not $outDone -or -not $errDone -or -not $inputClosed){
            if($watch.ElapsedMilliseconds -ge 20000){throw 'CI_RECOVERY_OUTCOME_UNVERIFIED'}
            if(-not $inputClosed -and $inputTask.IsCompleted){
                $null=$inputTask.GetAwaiter().GetResult();$process.StandardInput.Close();$inputClosed=$true
            }
            if(-not $outDone -and $outTask.IsCompleted){
                $n=$outTask.GetAwaiter().GetResult()
                if($n -eq 0){$outDone=$true}else{
                    $outCount+=$n
                    if($outCount -gt 4096){throw 'CI_RECOVERY_OUTCOME_UNVERIFIED'}
                    $outTask=$process.StandardOutput.BaseStream.ReadAsync($outBytes,$outCount,$outBytes.Length-$outCount)
                }
            }
            if(-not $errDone -and $errTask.IsCompleted){
                $n=$errTask.GetAwaiter().GetResult()
                if($n -eq 0){$errDone=$true}else{
                    $errCount+=$n
                    if($errCount -gt 256){throw 'CI_RECOVERY_OUTCOME_UNVERIFIED'}
                    $errTask=$process.StandardError.BaseStream.ReadAsync($errBytes,$errCount,$errBytes.Length-$errCount)
                }
            }
            [Threading.Thread]::Sleep(10)
        }
        $utf8=[Text.UTF8Encoding]::new($false,$true)
        $output=$utf8.GetString($outBytes,0,$outCount).Trim();$errorText=$utf8.GetString($errBytes,0,$errCount).Trim()
        if($process.ExitCode -ne 0){
            if($errorText -cmatch '^CI_RECOVERY_(APPROVAL_REQUIRED|LOCAL_ONLY|STATE_REVIEW|RECEIPT_INVALID|RECEIPT_STALE)$'){
                throw $errorText
            }
            throw 'CI_RECOVERY_STATE_REVIEW'
        }
        if($errorText -ne '' -or $output -notmatch '^\{"result":"POB_CI_INCIDENT_(PREVIEW|RECOVERED)",'){
            throw 'CI_RECOVERY_OUTCOME_UNVERIFIED'
        }
        return $output
    }finally{
        # Only our one fixed Node child; never select a gateway or process name.
        if($started -and -not $process.HasExited){$process.Kill();$null=$process.WaitForExit(2000)}
        $process.Dispose()
    }
}

$mutex=$null;$held=$false
try{
    if([Environment]::OSVersion.Platform -ne [PlatformID]::Win32NT -or -not $env:LOCALAPPDATA){
        throw 'CI_RECOVERY_LOCAL_ONLY'
    }
    $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $state=Join-Path $env:LOCALAPPDATA 'PoB-CI-Host'
    $db=Join-Path $state 'ci.sqlite'
    # The package preserves scripts/windows and scripts/ci; no installed code is edited.
    $cli=Join-Path (Split-Path -Parent $PSScriptRoot) 'ci\recover-storage-failure-137b28cc.mjs'
    $node=(Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
    Assert-Ordinary $PSCommandPath;Assert-Ordinary $cli;Assert-Ordinary $node
    Assert-Private $state $true;Assert-Private $db
    foreach($suffix in @('-journal','-wal','-shm')){
        if(Test-Path -LiteralPath ($db+$suffix)){Assert-Private ($db+$suffix)}
    }
    if($ApprovedApply -and $GuestReceipt -eq ''){throw 'CI_RECOVERY_RECEIPT_INVALID'}
    $receipt=if($GuestReceipt -ne ''){Read-Receipt $GuestReceipt}else{''}
    $mutex=[Threading.Mutex]::new($false,('Local\PoB-Lab-Managed-'+$sid+'-Lifecycle'))
    try{$held=$mutex.WaitOne(0)}catch [Threading.AbandonedMutexException]{$held=$true}
    if(-not $held){throw 'CI_RECOVERY_LIFECYCLE_BUSY'}
    $preview=if($receipt -eq ''){Invoke-Recovery 'preview'}else{
        Invoke-Recovery 'preview-receipt' (@{guestReceipt=$receipt}|ConvertTo-Json -Compress)
    }
    Write-Output $preview
    if(-not $ApprovedApply){return}
    Write-Host 'This records one failed CI incident after owner-attested guest idle state and storage failure.'
    Write-Host 'The receipt is not cryptographic proof; the Windows host cannot independently check the guest boot.'
    Write-Host ('Separate owner approval is required. Type exactly: '+$ack)
    $entered=Read-Host
    if($entered -cne $ack){throw 'CI_RECOVERY_APPROVAL_REQUIRED'}
    $inputJson=@{ownerApproved=$true;acknowledgement=$entered;guestReceipt=$receipt}|ConvertTo-Json -Compress
    Write-Output (Invoke-Recovery 'apply' $inputJson)
}catch{
    $message=$_.Exception.Message
    if($message -cnotmatch '^CI_RECOVERY_[A-Z_]+$'){$message='CI_RECOVERY_STATE_REVIEW'}
    [Console]::Error.WriteLine($message)
    exit 1
}finally{
    if($held){$mutex.ReleaseMutex()}
    if($null -ne $mutex){$mutex.Dispose()}
}
