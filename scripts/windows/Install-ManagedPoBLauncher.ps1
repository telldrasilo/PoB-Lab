#requires -Version 5.1
# Explicit owner-local program installation only. No checkout or network fetch.
[CmdletBinding()]
param([ValidateSet('Check','Install','Rollback')][string]$Action='Check',[string]$ApprovedRevision='')
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$ps=Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$repo='D:\PoB-Lab-Git'
$root=Join-Path $env:LOCALAPPDATA 'McpLaunchers'
$program=Join-Path $root 'PoB-Lab-Managed'
$oldLauncher=Join-Path $root 'Start-PoBLab.ps1'
$newLauncher=Join-Path $program 'ManagedPoBLauncher.ps1'
$shortcut=Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) 'PoB Lab.lnk'
$backup=Join-Path $root 'PoB Lab.before-managed.lnk'
$files=@('ManagedPoBLauncher.ps1','ManagedUpdate.ps1','PoBWorkerJob.cs')
function Assert-Ordinary([string]$Path,[bool]$Directory=$false){
    $x=Get-Item -LiteralPath $Path -Force
    if([bool]$x.PSIsContainer -ne $Directory -or ($x.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'PROGRAM_PATH_REVIEW'}
}
function Same-File([string]$A,[string]$B){
    Assert-Ordinary $A;Assert-Ordinary $B
    return (Get-FileHash -LiteralPath $A -Algorithm SHA256).Hash -ceq (Get-FileHash -LiteralPath $B -Algorithm SHA256).Hash
}
function Invoke-Checks{
    & $ps -NoProfile -ExecutionPolicy RemoteSigned -File (Join-Path $PSScriptRoot 'Test-ManagedPoBLauncher.ps1')
    if($LASTEXITCODE -ne 0){throw 'MANAGED_NATIVE_TEST_FAILED'}
    Write-Host 'POB_MANAGED_NATIVE_CHECKS_PASS'
}
if($Action -ceq 'Check'){Invoke-Checks;return}
if($ApprovedRevision -cnotmatch '^[a-f0-9]{40}$'){throw 'APPROVED_FULL_SHA_REQUIRED'}
Assert-Ordinary $repo $true;Assert-Ordinary $root $true;Assert-Ordinary $shortcut;Assert-Ordinary $oldLauncher
if($PSScriptRoot -ine (Join-Path $repo 'scripts\windows')){throw 'INSTALL_FROM_REVIEWED_RUNTIME_ONLY'}
$git=(Get-Command git.exe -CommandType Application | Select-Object -First 1).Source
function Git-Read([string[]]$Argv){
    $v=@(& $git -C $repo @Argv)
    if($LASTEXITCODE -ne 0){throw 'PROGRAM_GIT_REVIEW'}
    return ($v -join [Environment]::NewLine).Trim()
}
if((Git-Read @('rev-parse','HEAD')) -cne $ApprovedRevision -or
   (Git-Read @('status','--porcelain','--untracked-files=all')) -ne '' -or
   (Git-Read @('ls-files','-v')) -cmatch '(?m)^[a-zS] '){throw 'APPROVED_RUNTIME_NOT_INSTALLED'}
$origin=Git-Read @('remote','get-url','--all','origin')
if($origin -cnotin @('https://github.com/telldrasilo/PoB-Lab','https://github.com/telldrasilo/PoB-Lab.git')){throw 'UPDATE_ORIGIN_MISMATCH'}
$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$m=[Threading.Mutex]::new($false,('Local\PoB-Lab-Managed-'+$sid+'-Program'));$held=$false
try{
    try{$held=$m.WaitOne(0)}catch [Threading.AbandonedMutexException]{$held=$true}
    if(-not $held){throw 'PROGRAM_UPDATE_BUSY'}
    $wsh=New-Object -ComObject WScript.Shell
    $link=$wsh.CreateShortcut($shortcut)
    $oldPattern='(?i)(?:^|\s)-File\s+"?'+[regex]::Escape($oldLauncher)+'"?(?:\s|$)'
    $newPattern='(?i)(?:^|\s)-File\s+"?'+[regex]::Escape($newLauncher)+'"?(?:\s|$)'
    if($link.TargetPath -ine $ps){throw 'EXISTING_SHORTCUT_REVIEW'}
    if($Action -ceq 'Rollback'){
        Assert-Ordinary $backup;Assert-Ordinary $newLauncher
        if($link.Arguments -notmatch $newPattern){throw 'MANAGED_SHORTCUT_REQUIRED'}
        $original=$wsh.CreateShortcut($backup)
        if($original.TargetPath -ine $ps -or $original.Arguments -notmatch $oldPattern){throw 'SHORTCUT_BACKUP_REVIEW'}
        & $ps -NoProfile -ExecutionPolicy RemoteSigned -File $newLauncher -Action Unenroll -ApprovedRevision $ApprovedRevision
        if($LASTEXITCODE -ne 0){throw 'MANAGED_UNENROLL_FAILED'}
        $temp=Join-Path (Split-Path -Parent $shortcut) ('PoB Lab.restore-'+[guid]::NewGuid().ToString('N')+'.lnk')
        [IO.File]::Copy($backup,$temp,$false)
        [IO.File]::Replace($temp,$shortcut,($temp+'.managed.bak'))
        if(-not(Same-File $backup $shortcut)){throw 'SHORTCUT_RESTORE_UNVERIFIED'}
        Write-Host 'POB_MANAGED_SHORTCUT_ROLLED_BACK; runtime unchanged'
        return
    }
    $alreadyManaged=$link.Arguments -match $newPattern
    if(-not $alreadyManaged -and $link.Arguments -notmatch $oldPattern){throw 'EXISTING_SHORTCUT_REVIEW'}
    Invoke-Checks
    if($alreadyManaged){
        # The existing shortcut and enrollment stay in place. A program
        # upgrade is allowed only while its own worker and tunnel are stopped.
        Assert-Ordinary $program $true;Assert-Ordinary $backup
        $original=$wsh.CreateShortcut($backup)
        if($original.TargetPath -ine $ps -or $original.Arguments -notmatch $oldPattern){throw 'SHORTCUT_BACKUP_REVIEW'}
        $unchanged=$true
        foreach($name in $files){
            $src=Join-Path $PSScriptRoot $name;$dest=Join-Path $program $name
            if(-not(Same-File $src $dest)){$unchanged=$false}
        }
        if(-not $unchanged){
            $life=[Threading.Mutex]::new($false,('Local\PoB-Lab-Managed-'+$sid+'-Lifecycle'));$lifeHeld=$false
            $workerMutex=$null;$workerHeld=$false
            try{
                try{$lifeHeld=$life.WaitOne(0)}catch [Threading.AbandonedMutexException]{$lifeHeld=$true}
                if(-not $lifeHeld){throw 'LAUNCHER_BUSY'}
                try{
                    $workerMutex=[Threading.Mutex]::OpenExisting('Local\PoB-Lab-Managed-'+$sid+'-Worker')
                    try{$workerHeld=$workerMutex.WaitOne(0)}catch [Threading.AbandonedMutexException]{$workerHeld=$true}
                    if(-not $workerHeld){throw 'PROGRAM_WORKER_RUNNING'}
                }catch [Threading.WaitHandleCannotBeOpenedException]{}
                if(@(Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object {$_.LocalPort -eq 8765}).Count -ne 0){throw 'PROGRAM_LISTENER_RUNNING'}
                if(@(Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object {$_.CommandLine -match $newPattern}).Count -ne 0){throw 'CLOSE_OLD_LAUNCHER'}
                $state=Join-Path $env:LOCALAPPDATA 'PoB-CI-Host'
                $marker=Join-Path $state 'managed-lifecycle.enabled'
                Assert-Ordinary $state $true;Assert-Ordinary $marker
                if([IO.File]::ReadAllText($marker) -cne ('pob-managed-v1'+[char]10)){throw 'MANAGED_ENROLLMENT_REQUIRED'}
                if(Test-Path -LiteralPath (Join-Path $state 'mcp-admission.epoch')){throw 'PROGRAM_MCP_EPOCH_REVIEW'}
                # Only the known PoB tunnel is relevant; do not touch another tunnel.
                $idPath=Join-Path $root 'pob-tunnel-id.txt';Assert-Ordinary $idPath
                $id=[IO.File]::ReadAllText($idPath).Trim()
                if($id -cnotmatch '^tunnel_[A-Za-z0-9_]{20,100}$'){throw 'POB_TUNNEL_ID_REVIEW'}
                $pattern='(?:^|\s)--control-plane\.tunnel-id(?:\s+|=)"?'+[regex]::Escape($id)+'"?(?:\s|$)'
                if(@(Get-CimInstance Win32_Process -Filter "Name='tunnel-client.exe'" | Where-Object {$_.CommandLine -cmatch $pattern}).Count -ne 0){throw 'POB_LEGACY_TUNNEL_RUNNING'}
                . (Join-Path $PSScriptRoot 'ManagedUpdate.ps1')
                $previous=Install-PobStoppedProgram $PSScriptRoot $program $files {
                    param($stage)
                    & $ps -NoProfile -ExecutionPolicy RemoteSigned -File (Join-Path $stage 'ManagedPoBLauncher.ps1') -Action Preflight
                    if($LASTEXITCODE -ne 0){throw 'PROGRAM_STAGE_PREFLIGHT_FAILED'}
                }
                # Keep the shortcut pointing to the same program path.
                Write-Host ('POB_MANAGED_PROGRAM_UPDATED; previous program retained at '+$previous)
                return
            }finally{
                if($workerHeld){$workerMutex.ReleaseMutex()};if($null -ne $workerMutex){$workerMutex.Dispose()}
                if($lifeHeld){$life.ReleaseMutex()};$life.Dispose()
            }
        }
        & $ps -NoProfile -ExecutionPolicy RemoteSigned -File $newLauncher -Action Enroll -ApprovedRevision $ApprovedRevision
        if($LASTEXITCODE -ne 0){throw 'MANAGED_ENROLL_FAILED'}
        Write-Host 'POB_MANAGED_PROGRAM_ALREADY_CURRENT; runtime not started'
        return
    }
    if(-not(Test-Path -LiteralPath $program)){New-Item -ItemType Directory -Path $program | Out-Null}
    Assert-Ordinary $program $true
    foreach($name in $files){
        $src=Join-Path $PSScriptRoot $name;$dest=Join-Path $program $name
        Assert-Ordinary $src
        if(-not(Test-Path -LiteralPath $dest)){[IO.File]::Copy($src,$dest,$false)}
        if(-not(Same-File $src $dest)){throw 'PROGRAM_EXISTING_BYTES_REVIEW'}
    }
    if(-not(Test-Path -LiteralPath $backup)){[IO.File]::Copy($shortcut,$backup,$false)}
    if(-not(Same-File $shortcut $backup)){throw 'SHORTCUT_BACKUP_REVIEW'}
    # All legacy gateway/tunnel windows must be stopped just once before
    # enrolling. The installed controller checks the actual listener and DB.
    & $ps -NoProfile -ExecutionPolicy RemoteSigned -File $newLauncher -Action Enroll -ApprovedRevision $ApprovedRevision
    if($LASTEXITCODE -ne 0){throw 'MANAGED_ENROLL_FAILED'}
    $temp=Join-Path (Split-Path -Parent $shortcut) ('PoB Lab.managed-'+[guid]::NewGuid().ToString('N')+'.lnk')
    try{
        [IO.File]::Copy($backup,$temp,$false)
        $next=$wsh.CreateShortcut($temp)
        $next.TargetPath=$ps
        $next.Arguments='-NoProfile -ExecutionPolicy RemoteSigned -File "'+$newLauncher+'" -Action Menu'
        $next.WorkingDirectory=$program
        $next.Description='PoB Lab managed local launcher'
        $next.Save()
        $read=$wsh.CreateShortcut($temp)
        if($read.TargetPath -ine $ps -or $read.Arguments -cne $next.Arguments){throw 'SHORTCUT_STAGE_REVIEW'}
        [IO.File]::Replace($temp,$shortcut,($temp+'.previous.bak'))
        $actual=$wsh.CreateShortcut($shortcut)
        if($actual.Arguments -cne $next.Arguments){throw 'SHORTCUT_UPDATE_UNVERIFIED'}
    }catch{
        # Existing backup is retained. Only if the new worker is safely
        # stopped may enrollment be removed. Never start or kill a worker.
        & $ps -NoProfile -ExecutionPolicy RemoteSigned -File $newLauncher -Action Unenroll -ApprovedRevision $ApprovedRevision
        if($LASTEXITCODE -ne 0){throw 'PROGRAM_RECOVERY_REQUIRED'}
        $restore=Join-Path (Split-Path -Parent $shortcut) ('PoB Lab.restore-'+[guid]::NewGuid().ToString('N')+'.lnk')
        [IO.File]::Copy($backup,$restore,$false)
        [IO.File]::Replace($restore,$shortcut,($restore+'.failed.bak'))
        if(-not(Same-File $backup $shortcut)){throw 'PROGRAM_RECOVERY_REQUIRED'}
        throw 'PROGRAM_INSTALL_ROLLED_BACK'
    }
    Write-Host 'POB_MANAGED_LAUNCHER_INSTALLED; existing credentials and queue retained; runtime not started'
}finally{if($held){$m.ReleaseMutex()};$m.Dispose()}
