#requires -Version 5.1
#requires -RunAsAdministrator
# SPDX-License-Identifier: GPL-3.0-only
# Owner-local connection to an existing installation. No install, task change,
# gateway stop/start, source checkout, shared queue update or VM invocation.
[CmdletBinding()]
param(
    [ValidateSet('Check','Enroll')][string]$Action='Check',
    [switch]$EnableAutoSync
)
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$state=Join-Path $env:LOCALAPPDATA 'PoB-CI-Host'
$program=Join-Path $env:LOCALAPPDATA 'McpLaunchers\PoB-Lab-Managed'
$ps='C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe'
$node='C:\Program Files\nodejs\node.exe'
$git='C:\Program Files\Git\cmd\git.exe'
$base='C:\Program Files\VM-CI'
$data='C:\ProgramData\VM-CI'
$ref='refs/heads/research/poe2-engine'
$runtime='D:\PoB-Lab-Git'
$helper=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\ci\connect-pob-vm-ci.mjs'))
$utf8=[Text.UTF8Encoding]::new($false,$true)

function Assert-Ordinary([string]$Path,[bool]$Directory=$false){
    if(-not [IO.Path]::IsPathRooted($Path) -or [IO.Path]::GetFullPath($Path) -ine $Path){throw 'VM_CI_PATH_UNVERIFIED'}
    $item=Get-Item -LiteralPath $Path -Force
    if([bool]$item.PSIsContainer -ne $Directory -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $item.FullName -ine $Path){throw 'VM_CI_PATH_UNVERIFIED'}
    for($parent=Split-Path -Parent $Path;$parent;){
        $p=Get-Item -LiteralPath $parent -Force
        if(-not $p.PSIsContainer -or ($p.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'VM_CI_PATH_UNVERIFIED'}
        $next=Split-Path -Parent $parent;if($next -eq $parent){break};$parent=$next
    }
}
function Assert-SharedAcl([string]$Path,[bool]$Directory=$false,[bool]$Protected=$false){
    Assert-Ordinary $Path $Directory
    $acl=Get-Acl -LiteralPath $Path
    if(($Protected -and -not $acl.AreAccessRulesProtected) -or
       $acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -notin @($sid,'S-1-5-18','S-1-5-32-544')){throw 'VM_CI_SHARED_ACL_UNVERIFIED'}
    $usable=@{}
    foreach($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){
        $id=$rule.IdentityReference.Value
        if($rule.AccessControlType -ne 'Allow' -or $id -notin @('S-1-5-18','S-1-5-32-544') -or
           $rule.PropagationFlags -ne 'None'){throw 'VM_CI_SHARED_ACL_UNVERIFIED'}
        if(($rule.FileSystemRights -band [Security.AccessControl.FileSystemRights]::FullControl) -eq [Security.AccessControl.FileSystemRights]::FullControl){$usable[$id]=$true}
        if($Directory -and ($rule.InheritanceFlags -band 3) -ne 3){throw 'VM_CI_SHARED_ACL_UNVERIFIED'}
    }
    if(-not $usable['S-1-5-18'] -or -not $usable['S-1-5-32-544']){throw 'VM_CI_SHARED_ACL_UNVERIFIED'}
}
function Assert-OwnState{
    Assert-Ordinary $state $true
    $acl=Get-Acl -LiteralPath $state
    if(-not $acl.AreAccessRulesProtected -or $acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -notin @($sid,'S-1-5-18','S-1-5-32-544')){throw 'VM_CI_PRIVATE_STATE_UNVERIFIED'}
    $usable=$false
    foreach($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){
        if($rule.AccessControlType -ne 'Allow'){continue}
        if($rule.IdentityReference.Value -ne $sid){throw 'VM_CI_PRIVATE_STATE_UNVERIFIED'}
        if(($rule.FileSystemRights -band [Security.AccessControl.FileSystemRights]::FullControl) -eq [Security.AccessControl.FileSystemRights]::FullControl -and
           ($rule.InheritanceFlags -band 3) -eq 3 -and $rule.PropagationFlags -eq 'None'){$usable=$true}
    }
    if(-not $usable){throw 'VM_CI_PRIVATE_STATE_UNVERIFIED'}
}
function Assert-OwnFile([string]$Path){
    Assert-Ordinary $Path
    $acl=Get-Acl -LiteralPath $Path;$usable=$false
    if($acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -notin @($sid,'S-1-5-18','S-1-5-32-544')){throw 'VM_CI_PRIVATE_STATE_UNVERIFIED'}
    foreach($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){
        if($rule.AccessControlType -ne 'Allow'){continue}
        if($rule.IdentityReference.Value -ne $sid){throw 'VM_CI_PRIVATE_STATE_UNVERIFIED'}
        if(($rule.FileSystemRights -band [Security.AccessControl.FileSystemRights]::FullControl) -eq [Security.AccessControl.FileSystemRights]::FullControl -and $rule.PropagationFlags -eq 'None'){$usable=$true}
    }
    if(-not $usable){throw 'VM_CI_PRIVATE_STATE_UNVERIFIED'}
}
function Read-Small([string]$Path,[long]$Limit=65536){
    Assert-Ordinary $Path
    $length=(Get-Item -LiteralPath $Path -Force).Length
    if($length -lt 1 -or $length -gt $Limit){throw 'VM_CI_RECORD_UNVERIFIED'}
    return [IO.File]::ReadAllText($Path,$utf8)
}
function Exact-Keys($Value,[string[]]$Keys){
    return ($null -ne $Value -and @($Value.PSObject.Properties).Count -eq $Keys.Count -and @($Keys | Where-Object {-not $Value.PSObject.Properties[$_]}).Count -eq 0)
}
function Hash([string]$Path){Assert-Ordinary $Path;return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()}
function Assert-Hash([string]$Path,[string]$Expected){
    if($Expected -cnotmatch '^[A-Fa-f0-9]{64}$' -or (Hash $Path) -cne $Expected.ToLowerInvariant()){throw 'VM_CI_PIN_UNVERIFIED'}
}

function Get-Connection{
    if([Environment]::OSVersion.Platform -ne 'Win32NT' -or [IO.Path]::GetFullPath($env:ProgramData) -ine 'C:\ProgramData' -or
       [IO.Path]::GetFullPath($env:SystemRoot) -ine 'C:\Windows'){throw 'VM_CI_HOST_UNVERIFIED'}
    Assert-OwnState
    Assert-SharedAcl $base $true $true;Assert-SharedAcl $data $true $true
    $task=Get-ScheduledTask -TaskPath '\' -TaskName 'VM-CI-Owner' -ErrorAction Stop
    if(@($task).Count -ne 1 -or $task.TaskName -cne 'VM-CI-Owner' -or $task.TaskPath -cne '\' -or
       @($task.Actions).Count -ne 1 -or $task.Actions[0].Execute -ine $ps -or
       -not $task.Settings.Enabled -or $task.State -eq 'Disabled' -or
       $task.Principal.RunLevel -ne 'Highest' -or $task.Principal.LogonType -ne 'Interactive'){throw 'VM_CI_TASK_UNVERIFIED'}
    $owner=$task.Principal.UserId
    if($owner -notmatch '^S-1-'){$owner=([Security.Principal.NTAccount]::new($owner)).Translate([Security.Principal.SecurityIdentifier]).Value}
    if($owner -cne $sid){throw 'VM_CI_OWNER_MISMATCH'}
    $pattern='^-NoProfile -NonInteractive -WindowStyle Hidden -File "C:\\Program Files\\VM-CI\\([a-f0-9]{40})\\platform\\local-ci\\VM-CI\.ps1" -Action Worker$'
    if($task.Actions[0].Arguments -cnotmatch $pattern){throw 'VM_CI_TASK_UNVERIFIED'}
    $revision=$Matches[1];$release=Join-Path $base $revision
    if($task.Actions[0].WorkingDirectory -ine $release){throw 'VM_CI_TASK_UNVERIFIED'}
    Assert-SharedAcl $release $true
    $manifestPath=Join-Path $release 'release.json';$bindingsPath=Join-Path $release 'bindings.json'
    $entry=Join-Path $release 'platform\local-ci\VM-CI.ps1'
    foreach($path in @($manifestPath,$bindingsPath,$entry,(Join-Path $data 'queue.sqlite'))){Assert-SharedAcl $path}
    $manifest=Read-Small $manifestPath | ConvertFrom-Json
    if(-not (Exact-Keys $manifest @('owner','revision','adapter','files','node','git','pob','lf')) -or
       $manifest.owner -cne $sid -or $manifest.revision -cne $revision -or $manifest.adapter -cnotmatch '^[a-f0-9]{40}$' -or
       -not (Exact-Keys $manifest.pob @('path','hash')) -or @($manifest.files.PSObject.Properties).Count -lt 2 -or
       @($manifest.files.PSObject.Properties).Count -gt 128){throw 'VM_CI_RELEASE_UNVERIFIED'}
    $launcher=Join-Path $program 'ManagedPoBLauncher.ps1'
    if($manifest.pob.path -ine $launcher){throw 'VM_CI_LAUNCHER_UNVERIFIED'}
    Assert-Hash $bindingsPath $manifest.files.'bindings.json'
    Assert-Hash $entry $manifest.files.'platform/local-ci/VM-CI.ps1'
    Assert-Hash $node $manifest.node;Assert-Hash $git $manifest.git;Assert-Hash $launcher $manifest.pob.hash
    $raw=Read-Small $bindingsPath
    if(-not $raw.TrimStart().StartsWith('[')){throw 'VM_CI_BINDING_UNVERIFIED'}
    $bindings=@($raw | ConvertFrom-Json)
    if($bindings.Count -lt 1 -or $bindings.Count -gt 32){throw 'VM_CI_BINDING_UNVERIFIED'}
    $selected=@($bindings | Where-Object {$_.project -ceq 'pob' -and $_.ref -ceq $ref})
    if($selected.Count -ne 1 -or -not (Exact-Keys $selected[0] @('project','path','ref'))){throw 'VM_CI_BINDING_UNVERIFIED'}
    $source=$selected[0].path
    if($source -isnot [string] -or $source -match '["\x00-\x1f]' -or $source.EndsWith('\') -or
       $source -ieq $runtime -or $source.StartsWith($runtime+'\',[StringComparison]::OrdinalIgnoreCase) -or
       $runtime.StartsWith($source+'\',[StringComparison]::OrdinalIgnoreCase)){throw 'VM_CI_SOURCE_UNVERIFIED'}
    Assert-Ordinary $source $true;Assert-Ordinary (Join-Path $source '.git') $true
    Assert-Ordinary $helper
    return [ordered]@{releaseRevision=$revision;releaseSha256=(Hash $manifestPath);bindingsSha256=(Hash $bindingsPath)
        controllerSha256=(Hash $entry);nodeSha256=(Hash $node);gitSha256=(Hash $git);launcherSha256=(Hash $launcher)
        ownerSid=$sid;sourceRoot=$source;autoSync=[bool]$EnableAutoSync;expectedFingerprint=$null}
}

function Assert-GatewayStopped{
    Assert-OwnState
    if((Read-Small (Join-Path $state 'managed-lifecycle.enabled') 32) -cne ('pob-managed-v1'+[char]10) -or
       (Test-Path -LiteralPath (Join-Path $state 'ci-admission.epoch'))){throw 'VM_CI_GATEWAY_NOT_STOPPED'}
    $worker=$null;$held=$false
    try{
        try{$worker=[Threading.Mutex]::OpenExisting('Local\PoB-Lab-Managed-'+$sid+'-Worker')}
        catch [Threading.WaitHandleCannotBeOpenedException]{}
        if($null -ne $worker){
            try{$held=$worker.WaitOne(0)}catch [Threading.AbandonedMutexException]{$held=$true}
            if(-not $held){throw 'VM_CI_GATEWAY_NOT_STOPPED'}
        }
    }finally{if($held){$worker.ReleaseMutex()};if($null -ne $worker){$worker.Dispose()}}
    if(@(Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object {$_.LocalPort -eq 8765}).Count -ne 0){throw 'VM_CI_GATEWAY_NOT_STOPPED'}
    $tunnel=(Read-Small (Join-Path $env:LOCALAPPDATA 'McpLaunchers\pob-tunnel-id.txt') 256).Trim()
    if($tunnel -cnotmatch '^tunnel_[A-Za-z0-9_]{20,100}$' -or
       $tunnel -cin @('tunnel_6aec2600a9d481919b095000ad179ef3','tunnel_6aed5e8bd66c8191a5d736962537ed86')){throw 'VM_CI_GATEWAY_UNVERIFIED'}
    $pattern='(?:^|\s)--control-plane\.tunnel-id(?:\s+|=)"?'+[regex]::Escape($tunnel)+'"?(?:\s|$)'
    foreach($process in @(Get-CimInstance Win32_Process -Filter "Name='tunnel-client.exe'")){
        if(-not $process.CommandLine -or $process.CommandLine -cmatch $pattern){throw 'VM_CI_GATEWAY_NOT_STOPPED'}
    }
}
function Invoke-Helper([string]$Operation,$Connection){
    # Only fixed argv; the validated descriptor is bounded JSON on stdin.
    $pi=[Diagnostics.ProcessStartInfo]::new()
    $pi.FileName=$node;$pi.Arguments='--no-warnings "'+$helper+'" '+$Operation
    $pi.WorkingDirectory=Split-Path -Parent $helper;$pi.UseShellExecute=$false;$pi.CreateNoWindow=$true
    $pi.RedirectStandardInput=$true;$pi.RedirectStandardOutput=$true;$pi.RedirectStandardError=$true
    $keep=@('SystemRoot','WINDIR','SystemDrive','ComSpec','TEMP','TMP','USERPROFILE','LOCALAPPDATA','APPDATA','ProgramFiles','ProgramFiles(x86)','ProgramW6432','ProgramData','PATHEXT','USERNAME','USERDOMAIN','COMPUTERNAME','HOMEDRIVE','HOMEPATH','NUMBER_OF_PROCESSORS','PROCESSOR_ARCHITECTURE','OS')
    foreach($key in @($pi.EnvironmentVariables.Keys)){if($key -notin $keep){$pi.EnvironmentVariables.Remove($key)}}
    $pi.EnvironmentVariables['PATH']='C:\Program Files\nodejs;C:\Program Files\Git\cmd;C:\Windows\System32;C:\Windows'
    $pi.EnvironmentVariables['PSModulePath']='C:\Program Files\WindowsPowerShell\Modules;C:\Windows\System32\WindowsPowerShell\v1.0\Modules'
    $p=[Diagnostics.Process]::Start($pi)
    if($null -eq $p){throw 'VM_CI_HELPER_UNVERIFIED'}
    try{
        $stdout=$p.StandardOutput.ReadToEndAsync();$stderr=$p.StandardError.ReadToEndAsync()
        $inputJson=$Connection | ConvertTo-Json -Compress -Depth 4
        if($utf8.GetByteCount($inputJson) -gt 8192){throw 'VM_CI_HELPER_UNVERIFIED'}
        $inputBytes=$utf8.GetBytes($inputJson)
        $p.StandardInput.BaseStream.Write($inputBytes,0,$inputBytes.Length);$p.StandardInput.Close()
        if(-not $p.WaitForExit(60000)){
            # Both helper operations are read-only. Even an unconfirmed exit
            # cannot publish config after the parent releases its locks.
            try{$p.Kill()}catch{}
            if(-not $p.WaitForExit(5000)){throw 'VM_CI_HELPER_EXIT_UNVERIFIED'}
            throw 'VM_CI_HELPER_TIMEOUT'
        }
        if(-not [Threading.Tasks.Task]::WaitAll([Threading.Tasks.Task[]]@($stdout,$stderr),5000) -or
           $stdout.Result.Length -gt 8192 -or $stderr.Result.Length -gt 8192){throw 'VM_CI_HELPER_UNVERIFIED'}
        $result=$stdout.Result | ConvertFrom-Json
        if($p.ExitCode -ne 0){
            if($result.status -ceq 'BLOCKED' -and $result.reason -cmatch '^(VM_CI_[A-Z_]+|SOURCE_BRANCH_CHECKED_OUT|CI_BUSY_OR_RECOVERY|CI_LIFECYCLE_STATE_REVIEW)$'){throw $result.reason}
            throw 'VM_CI_HELPER_UNVERIFIED'
        }
        $expected=if($Operation -ceq 'Prepare'){'READY_TO_ENROLL'}else{'CHECKED_NOT_ACTIVE'}
        if($result.status -cne $expected -or $result.fingerprint -cnotmatch '^[a-f0-9]{64}$'){throw 'VM_CI_HELPER_UNVERIFIED'}
        return $result
    }finally{$p.Dispose()}
}
function Config-Text($Config){
    if(-not (Exact-Keys $Config @('version','registrationId','sourceRoot','gitExecutable','gitSha256','autoSync'))){throw 'VM_CI_CONFIG_UNVERIFIED'}
    return ([ordered]@{version=$Config.version;registrationId=$Config.registrationId;sourceRoot=$Config.sourceRoot
        gitExecutable=$Config.gitExecutable;gitSha256=$Config.gitSha256;autoSync=$Config.autoSync} | ConvertTo-Json -Compress)
}
function Publish-Config($Config){
    # Only this synchronous parent writes. Both named mutexes are still held.
    Assert-OwnState;Assert-GatewayStopped
    $path=Join-Path $state 'vm-ci.json';$text=Config-Text $Config
    if($utf8.GetByteCount($text) -gt 4095){throw 'VM_CI_CONFIG_UNVERIFIED'}
    if(Test-Path -LiteralPath $path){
        Assert-OwnFile $path
        if((Config-Text (Read-Small $path 4096 | ConvertFrom-Json)) -cne $text){throw 'VM_CI_CONFIG_EXISTS'}
        return 'IDENTICAL'
    }
    $temporary=Join-Path $state ('vm-ci-'+[guid]::NewGuid().ToString('N')+'.tmp');$stream=$null;$created=$false
    try{
        $security=[Security.AccessControl.FileSecurity]::new()
        $identity=[Security.Principal.SecurityIdentifier]::new($sid)
        $security.SetOwner($identity);$security.SetAccessRuleProtection($true,$false)
        $security.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($identity,'FullControl','Allow'))
        # The new file receives its private DACL at creation, before its bytes.
        $stream=[IO.FileStream]::new($temporary,[IO.FileMode]::CreateNew,[Security.AccessControl.FileSystemRights]::FullControl,
            [IO.FileShare]::None,4096,[IO.FileOptions]::WriteThrough,$security)
        $created=$true;$bytes=$utf8.GetBytes($text+[char]10)
        $stream.Write($bytes,0,$bytes.Length);$stream.Flush($true);$stream.Dispose();$stream=$null
        Assert-OwnState;Assert-OwnFile $temporary;Assert-GatewayStopped
        if((Read-Small $temporary 4096) -cne ($text+[char]10)){throw 'VM_CI_CONFIG_UNVERIFIED'}
        # Same directory/volume, atomic move, and the two-argument overload
        # fails if dest already exists. Never replace or delete an old config.
        try{[IO.File]::Move($temporary,$path)}catch{
            if(Test-Path -LiteralPath $path){throw 'VM_CI_CONFIG_EXISTS'}
            throw
        }
        Assert-OwnFile $path
        if((Read-Small $path 4096) -cne ($text+[char]10)){throw 'VM_CI_CONFIG_UNVERIFIED'}
        return 'CREATED'
    }finally{
        if($null -ne $stream){$stream.Dispose()}
        if($created -and (Test-Path -LiteralPath $temporary)){Remove-Item -LiteralPath $temporary -ErrorAction Stop}
    }
}

$programMutex=$null;$lifecycleMutex=$null;$programHeld=$false;$lifecycleHeld=$false
try{
    $connection=Get-Connection
    $checked=Invoke-Helper 'Check' $connection
    if($Action -ceq 'Check'){$checked | ConvertTo-Json -Compress;return}
    $programMutex=[Threading.Mutex]::new($false,('Local\PoB-Lab-Managed-'+$sid+'-Program'))
    try{$programHeld=$programMutex.WaitOne(0)}catch [Threading.AbandonedMutexException]{$programHeld=$true}
    if(-not $programHeld){throw 'VM_CI_PROGRAM_BUSY'}
    $lifecycleMutex=[Threading.Mutex]::new($false,('Local\PoB-Lab-Managed-'+$sid+'-Lifecycle'))
    try{$lifecycleHeld=$lifecycleMutex.WaitOne(0)}catch [Threading.AbandonedMutexException]{$lifecycleHeld=$true}
    if(-not $lifecycleHeld){throw 'VM_CI_LIFECYCLE_BUSY'}
    Assert-GatewayStopped
    $current=Get-Connection
    if(($current | ConvertTo-Json -Compress) -cne ($connection | ConvertTo-Json -Compress)){throw 'VM_CI_CHECK_CHANGED'}
    $current.expectedFingerprint=$checked.fingerprint
    Assert-GatewayStopped
    $prepared=Invoke-Helper 'Prepare' $current
    if($prepared.fingerprint -cne $checked.fingerprint){throw 'VM_CI_CHECK_CHANGED'}
    if(((Get-Connection) | ConvertTo-Json -Compress) -cne ($connection | ConvertTo-Json -Compress)){throw 'VM_CI_CHECK_CHANGED'}
    $configStatus=Publish-Config $prepared.config
    $after=Invoke-Helper 'Check' $connection
    if($after.fingerprint -cne $checked.fingerprint -or $after.configStatus -cne 'IDENTICAL'){throw 'VM_CI_CHECK_CHANGED'}
    Assert-GatewayStopped
    [pscustomobject]@{status='ENROLLED_NOT_ACTIVE';configStatus=$configStatus;registrationId=$after.registrationId
        sourceRevision=$after.sourceRevision;autoSync=$after.autoSync;sharedAccess='READ_ONLY';runtime='UNCHANGED';activation='NOT_RUN'} | ConvertTo-Json -Compress
}catch{
    $reason=$_.Exception.Message
    if($reason -cnotmatch '^(VM_CI_[A-Z_]+|SOURCE_BRANCH_CHECKED_OUT|CI_BUSY_OR_RECOVERY|CI_LIFECYCLE_STATE_REVIEW)$'){$reason='VM_CI_ENROLLMENT_UNVERIFIED'}
    [pscustomobject]@{status='BLOCKED';reason=$reason} | ConvertTo-Json -Compress
    exit 1
}finally{
    if($lifecycleHeld){$lifecycleMutex.ReleaseMutex()};if($null -ne $lifecycleMutex){$lifecycleMutex.Dispose()}
    if($programHeld){$programMutex.ReleaseMutex()};if($null -ne $programMutex){$programMutex.Dispose()}
}
