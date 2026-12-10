#requires -Version 5.1
# Synthetic native checks only: no installed paths, VM, SSH or owner database.
[CmdletBinding()]
param()
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'DiagnosticsMigration.ps1')
Start-DxFixture 'Test-PobCiDiagnostics.ps1'
try{
$syntaxFiles=@(Get-ChildItem -LiteralPath $PSScriptRoot -Filter '*.ps1' -File | Sort-Object Name | Select-Object -ExpandProperty FullName)
$syntaxFiles+=@((Join-Path $PSScriptRoot '..\start-readonly-mcp.ps1'),(Join-Path $PSScriptRoot '..\ci\resolve-pob-ci.ps1'))
foreach($file in $syntaxFiles){
    $tokens=$null;$errors=$null
    $null=[Management.Automation.Language.Parser]::ParseFile($file,[ref]$tokens,[ref]$errors)
    if($errors.Count -ne 0){throw 'DIAGNOSTICS_NATIVE_SYNTAX_FAILED'}
}
$script:dxPhase='REPORT'
& (Join-Path $PSScriptRoot 'Test-DxFailureReport.ps1')
$script:dxPhase='PARSE'
function Reset-Fixture([string]$Mode){
    $script:dxPhase=$Mode
    $script:mode=$Mode;$script:head='a'*40;$script:config='OLD';$script:sentinel='ORIGINAL'
    $script:records=@();$script:restores=0;$script:changes=0;$script:clock=10
}
function Assert-PobDiagnosticsStoppedIdle{
    if($script:mode -eq 'BUSY'){throw 'CI_BUSY_OR_RECOVERY'}
}
function Assert-PobDiagnosticsProtected([bool]$Enabled){
    if($script:mode -eq 'PROTECTED' -and $script:head -eq ('b'*40)){throw 'DIAGNOSTICS_PROTECTED_CHANGED'}
    Assert-Equal 'D001' $script:config $(if($Enabled){'NEW'}else{'OLD'})
}
function Write-PobDiagnosticsJournal($Record){
    $script:records+=($Record | ConvertTo-Json -Depth 6 | ConvertFrom-Json)
}
function Install-PobDiagnosticsSentinel{Assert-Equal 'D002' $script:sentinel 'ORIGINAL';$script:sentinel='OWN'}
function Restore-PobDiagnosticsSentinel{
    if($script:mode -eq 'CAS'){$script:sentinel='FOREIGN';throw 'DIAGNOSTICS_SENTINEL_CAS_FAILED'}
    Assert-Equal 'D003' $script:sentinel 'OWN'
    if($script:records[-1].state -cnotin @('VERIFIED_STOPPED','ROLLED_BACK_STOPPED')){throw 'DIAGNOSTICS_FIXTURE_ORDER_FAILED'}
    $script:sentinel='ORIGINAL';$script:restores++
}
function Set-PobDiagnosticsRevision([string]$Value){$script:head=$Value;$script:changes++}
function Get-PobDiagnosticsRevision{return $script:head}
function Test-PobDiagnosticsRuntime{
    if($script:mode -eq 'TEST_FAIL'){throw 'DIAGNOSTICS_TEST_FAILED'}
    if($script:mode -eq 'TEST_TIMEOUT'){throw 'DIAGNOSTICS_PROCESS_TIMEOUT'}
    return @{tests=2;pass=2;fail=0;cancelled=0;skipped=0;todo=0}
}
function Enable-PobDiagnosticsConfiguration{
    if($script:mode -ceq 'CONFIG_PREWRITE'){throw 'DIAGNOSTICS_CONFIG_CREATOR_REVIEW'}
    if($script:mode -ceq 'CONFIG_UNCERTAIN'){throw 'DIAGNOSTICS_CONFIG_WRITE_UNVERIFIED'}
    $script:config='NEW'
    return ('c'*64)
}
function Restore-PobDiagnosticsConfiguration{$script:config='OLD'}
function Assert-PobDiagnosticsGuest{if($script:mode -eq 'GUEST_FAIL'){throw 'DIAGNOSTICS_GUEST_NOT_READY'}}
function Get-PobDiagnosticsNow{$script:clock++;return $script:clock}
$plan=[pscustomobject]@{attemptId='d'*32;previousRevision='a'*40;configBeforeSha256='e'*64;programSha256='f'*64;guestReceiptSha256='1'*64;startedUtcMs=1}
foreach($mode in @('SUCCESS','TEST_FAIL','GUEST_FAIL','CONFIG_PREWRITE','CONFIG_UNCERTAIN','TEST_TIMEOUT','PROTECTED','CAS')){
    Reset-Fixture $mode
    $r=Invoke-PobDiagnosticsCommit ('b'*40) $plan
    if($mode -eq 'SUCCESS'){
        Assert-Equal 'D004' $r.state 'VERIFIED_STOPPED';Assert-Equal 'D005' $script:head ('b'*40)
        Assert-Equal 'D006' $script:config 'NEW';Assert-Equal 'D007' $script:restores 1
    }elseif($mode -in @('TEST_FAIL','GUEST_FAIL','CONFIG_PREWRITE')){
        Assert-Equal 'D008' $r.state 'ROLLED_BACK_STOPPED';Assert-Equal 'D009' $script:head ('a'*40)
        Assert-Equal 'D010' $script:config 'OLD';Assert-Equal 'D011' $script:restores 1
    }else{
        Assert-Equal 'D012' $r.state 'RECOVERY_REQUIRED';Assert-Equal 'D013' $script:head ('b'*40)
        Assert-Equal 'D014' $script:restores 0
        Assert-Equal 'D015' $script:sentinel $(if($mode -eq 'CAS'){'FOREIGN'}else{'OWN'})
    }
    Assert-Equal 'D016' $r.installedProgramChanged $false;Assert-Equal 'D017' $r.queueChanged $false
    Assert-Equal 'D018' @($script:records | Where-Object {$_.state -eq 'OFFLINE_PASS'}).Count 0
}
Reset-Fixture 'BUSY'
$errorCode=$null
try{$null=Invoke-PobDiagnosticsCommit ('b'*40) $plan}catch{$errorCode=$_.Exception.Message}
Assert-Equal 'D019' $errorCode 'CI_BUSY_OR_RECOVERY'
Assert-Equal 'D020' $script:records.Count 0;Assert-Equal 'D021' $script:changes 0;Assert-Equal 'D022' $script:sentinel 'ORIGINAL'
Write-Host 'POB_CI_DIAGNOSTICS_TRANSACTION_FIXTURES_PASS; count=9'

$script:dxPhase='FILES'
$utf8=[Text.UTF8Encoding]::new($false,$true)
$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$fixture=Join-Path ([IO.Path]::GetTempPath()) ('pob-dx-files-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $fixture | Out-Null
try{
    $acl=[Security.AccessControl.DirectorySecurity]::new()
    $acl.SetOwner([Security.Principal.SecurityIdentifier]::new($sid));$acl.SetAccessRuleProtection($true,$false)
    foreach($principal in @($sid,'S-1-5-18','S-1-5-32-544')){
        $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new($principal),'FullControl','ContainerInherit,ObjectInherit','None','Allow'))
    }
    Set-Acl -LiteralPath $fixture -AclObject $acl
    Assert-Private $fixture $true
    $file=Join-Path $fixture 'atomic.json'
    $first=$utf8.GetBytes('first');$second=$utf8.GetBytes('second')
    Write-Bytes $file $first
    Assert-Equal 'D023' (File-Hash $file) (Sha $first)
    Write-Bytes $file $second (Sha $first)
    Assert-Equal 'D024' (File-Hash $file) (Sha $second)
    Assert-DxRefusal 'D025' {Write-Bytes $file $first (Sha $first)} 'DIAGNOSTICS_FILE_CAS_FAILED'
    Assert-Equal 'D026' (File-Hash $file) (Sha $second)
    Assert-DxRefusal 'D027' {Read-Bytes $file 1 | Out-Null} 'DIAGNOSTICS_FILE_LIMIT'
    $target=Join-Path $fixture 'ordinary';$alias=Join-Path $fixture 'alias'
    New-Item -ItemType Directory -Path $target | Out-Null
    New-Item -ItemType Junction -Path $alias -Target $target | Out-Null
    try{Assert-DxRefusal 'D028' {Assert-Ordinary $alias $true} 'DIAGNOSTICS_PATH_REVIEW'}catch{Save-DxFailure $_;throw}finally{[IO.Directory]::Delete($alias)}
    $script:dxPhase='CONFIG'
    $configPath=Join-Path $fixture 'config.json'
    $valid='{"vmId":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa","mac":"00155D000001","hostKeyAlias":"pob-ci","publicCampaignEnabled":true}'
    [IO.File]::WriteAllText($configPath,$valid,$utf8)
    Assert-Equal 'D029' (Read-Configuration).publicCampaignEnabled $true
    foreach($bad in @($valid.Replace('"publicCampaignEnabled":true','"publicCampaignEnabled":"true"'),
      $valid.Replace('"publicCampaignEnabled":true','"publicCampaignEnabled":true,"publicCampaignEnabled":false'),
      $valid.Replace('"publicCampaignEnabled":true','"other":{"value":1}'))){
        [IO.File]::WriteAllText($configPath,$bad,$utf8)
        Assert-DxRefusal 'D030' {Read-Configuration | Out-Null} 'DIAGNOSTICS_HOST_CONFIG_REVIEW'
    }
    # The installed config is non-secret and inherits ordinary directory ACLs.
    # Exercise both public read access and the owner's observed inherited Modify
    # layout. Only these temporary fixtures receive ACL changes.
    foreach($rights in @('ReadAndExecute','Modify')){
        $script:dxPhase=if($rights -ceq 'Modify'){'MODIFY'}else{'READ'}
        $rightsMask=[Security.AccessControl.FileSystemRights]$rights
        $ancestor=Join-Path $fixture ('legacy-'+$rights)
        New-Item -ItemType Directory -Path $ancestor | Out-Null
        $legacyAcl=Get-Acl -LiteralPath $fixture
        $legacyAcl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new(
          [Security.Principal.SecurityIdentifier]::new('S-1-5-11'),$rightsMask,
          'ContainerInherit,ObjectInherit','None','Allow'))
        $legacyAcl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new(
          [Security.Principal.SecurityIdentifier]::new('S-1-5-32-545'),'ReadAndExecute',
          'ContainerInherit,ObjectInherit','None','Allow'))
        Set-Acl -LiteralPath $ancestor -AclObject $legacyAcl
        $directory=Join-Path $ancestor 'secrets'
        New-Item -ItemType Directory -Path $directory | Out-Null
        $configPath=Join-Path $directory 'pob-ci-host.json'
        $before=$utf8.GetBytes($valid)
        $after=$utf8.GetBytes($valid.Replace('"publicCampaignEnabled":true','"publicCampaignEnabled":true,"readDiagnosticsEnabled":true'))
        [IO.File]::WriteAllBytes($configPath,$before)
        $inherited=@((Get-Acl -LiteralPath $configPath).GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier]) |
          Where-Object {$_.IsInherited -and $_.IdentityReference.Value -ceq 'S-1-5-11' -and
            ($_.FileSystemRights -band $rightsMask) -eq $rightsMask})
        Assert-Equal 'D031' ($inherited.Count -gt 0) $true
        # The existing private guard stays strict; this file follows a distinct
        # fixed-config contract rather than a new allowlist for outsider SIDs.
        Assert-DxRefusal 'D032' {Assert-Private $directory $true} 'DIAGNOSTICS_PRIVATE_PATH_REQUIRED'
        Assert-DxRefusal 'D033' {Assert-Private $configPath} 'DIAGNOSTICS_PRIVATE_PATH_REQUIRED'
        $security=Get-PobDiagnosticsConfigurationSecurity
        $securityHash=Sha (Json-Bytes $security)
        Write-PobDiagnosticsConfigurationBytes ([byte[]]@()) (Sha $before) $security -Probe
        Assert-Equal 'D034' (File-Hash $configPath) (Sha $before)
        Assert-Equal 'D035' (Sha (Json-Bytes (Get-PobDiagnosticsConfigurationSecurity))) $securityHash
        Write-PobDiagnosticsConfigurationBytes $after (Sha $before) $security
        Assert-Equal 'D036' (Read-Configuration).readDiagnosticsEnabled $true
        Assert-Equal 'D037' (Sha (Json-Bytes (Get-PobDiagnosticsConfigurationSecurity))) $securityHash
        Write-PobDiagnosticsConfigurationBytes $before (Sha $after) $security
        Assert-Equal 'D038' (File-Hash $configPath) (Sha $before)
        Assert-Equal 'D039' (Sha (Json-Bytes (Get-PobDiagnosticsConfigurationSecurity))) $securityHash
        Assert-DxRefusal 'D040' {Write-PobDiagnosticsConfigurationBytes $after (Sha $after) $security} 'DIAGNOSTICS_FILE_CAS_FAILED'
        Assert-Equal 'D041' $script:configurationDiagnostic.role 'CONFIG_FILE'
        Assert-Equal 'D042' $script:configurationDiagnostic.changeMask 8
        Assert-Equal 'D043' (File-Hash $configPath) (Sha $before)
        Assert-Equal 'D044' @(Get-ChildItem -LiteralPath $directory -Filter 'dx-config-*.tmp').Count 0
        if($rights -ceq 'Modify'){
            # A real Windows sharing refusal occurs only at Replace: read/CAS
            # still succeeds, but this handle deliberately grants no Delete share.
            $held=[IO.File]::Open($configPath,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)
            try{
                Assert-DxRefusal 'D045' {Write-PobDiagnosticsConfigurationBytes $after (Sha $before) $security} 'DIAGNOSTICS_CONFIG_WRITE_UNVERIFIED'
            }catch{Save-DxFailure $_;throw}finally{$held.Dispose()}
            Assert-Equal 'D046' (File-Hash $configPath) (Sha $before)
            Assert-Equal 'D047' (Sha (Json-Bytes (Get-PobDiagnosticsConfigurationSecurity))) $securityHash
            Assert-Equal 'D048' @(Get-ChildItem -LiteralPath $directory -Filter 'dx-config-*.tmp').Count 1
        }

        $parentAcl=Get-Acl -LiteralPath $directory
        $changedAcl=Get-Acl -LiteralPath $directory
        $changedAcl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new(
          [Security.Principal.SecurityIdentifier]::new('S-1-5-32-545'),'ReadAttributes','Allow'))
        Set-Acl -LiteralPath $directory -AclObject $changedAcl
        Assert-DxRefusal 'D049' {Write-PobDiagnosticsConfigurationBytes $after (Sha $before) $security} 'DIAGNOSTICS_CONFIG_METADATA_CAS_FAILED'
        Assert-Equal 'D050' $script:configurationDiagnostic.role 'CONFIG_DIRECTORY'
        Assert-Equal 'D051' $script:configurationDiagnostic.changeMask 4
        Set-Acl -LiteralPath $directory -AclObject $parentAcl
        $changedAcl=Get-Acl -LiteralPath $configPath
        $changedAcl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new(
          [Security.Principal.SecurityIdentifier]::new('S-1-5-32-545'),'ReadAttributes','Allow'))
        Set-Acl -LiteralPath $configPath -AclObject $changedAcl
        Assert-DxRefusal 'D052' {Write-PobDiagnosticsConfigurationBytes $after (Sha $before) $security} 'DIAGNOSTICS_CONFIG_METADATA_CAS_FAILED'
        Assert-Equal 'D053' $script:configurationDiagnostic.role 'CONFIG_FILE'
        Assert-Equal 'D054' $script:configurationDiagnostic.changeMask 4
        Assert-Equal 'D055' (File-Hash $configPath) (Sha $before)
    }
    Write-Host 'POB_CI_DIAGNOSTICS_LEGACY_CONFIG_FIXTURES_OK'

    # Exercise the exact archive argv used by the installer against a tiny
    # disposable repository. Git's owner/global configuration is neither read
    # as fixture policy nor changed; only this repository sets autocrlf=true.
    $script:dxPhase='ARCHIVE'
    $archiveRoot=Join-Path $fixture 'archive-fixture'
    $archiveRepository=Join-Path $archiveRoot 'repository'
    $archiveHooks=Join-Path $archiveRoot 'empty-hooks'
    $archiveBad=Join-Path $archiveRoot 'converted'
    $archiveGood=Join-Path $archiveRoot 'exact'
    foreach($path in @($archiveRoot,$archiveRepository,$archiveHooks,$archiveBad,$archiveGood)){
        New-Item -ItemType Directory -Path $path | Out-Null
    }
    $archiveGlobalConfig=Join-Path $archiveRoot 'empty-git-config'
    [IO.File]::WriteAllBytes($archiveGlobalConfig,[byte[]]@())
    $archiveGit=(Get-Command git.exe -CommandType Application | Select-Object -First 1).Source
    $archiveTar=Join-Path $env:SystemRoot 'System32\tar.exe'
    function Invoke-DxArchiveFixture([ValidateSet('Git','Tar')][string]$Kind,[string[]]$Argv){
        $start=[Diagnostics.ProcessStartInfo]::new()
        $start.FileName=if($Kind -ceq 'Git'){$archiveGit}else{$archiveTar}
        if($Kind -ceq 'Git'){
            $Argv=@('-c',('core.hooksPath='+$archiveHooks),'-c','core.fsmonitor=false',
              '-c',('core.attributesFile='+$archiveGlobalConfig),'-c','gc.auto=0',
              '-c','commit.gpgsign=false','-c','user.name=PoB diagnostics fixture',
              '-c','user.email=fixture@example.invalid')+$Argv
        }
        foreach($arg in $Argv){if($arg -match '["\x00-\x1f]' -or $arg.EndsWith('\')){throw 'DIAGNOSTICS_ARCHIVE_FIXTURE_FAILED'}}
        $start.Arguments=(@($Argv | ForEach-Object {'"'+$_+'"'}) -join ' ')
        $start.WorkingDirectory=$archiveRepository;$start.UseShellExecute=$false;$start.CreateNoWindow=$true
        $start.RedirectStandardInput=$true;$start.RedirectStandardOutput=$true;$start.RedirectStandardError=$true
        foreach($key in @($start.EnvironmentVariables.Keys)){if($key -like 'GIT_*'){$start.EnvironmentVariables.Remove($key)}}
        $start.EnvironmentVariables['GIT_CONFIG_NOSYSTEM']='1'
        $start.EnvironmentVariables['GIT_CONFIG_GLOBAL']=$archiveGlobalConfig
        $start.EnvironmentVariables['GIT_ATTR_NOSYSTEM']='1'
        $start.EnvironmentVariables['GIT_TERMINAL_PROMPT']='0'
        $process=[Diagnostics.Process]::Start($start)
        try{
            $process.StandardInput.Close()
            $out=$process.StandardOutput.ReadToEndAsync();$err=$process.StandardError.ReadToEndAsync()
            if(-not $process.WaitForExit(10000) -or -not [Threading.Tasks.Task]::WaitAll([Threading.Tasks.Task[]]@($out,$err),5000)){
                throw 'DIAGNOSTICS_ARCHIVE_FIXTURE_TIMEOUT'
            }
            if($process.ExitCode -ne 0 -or $out.Result.Length -gt 4096 -or $err.Result.Length -gt 4096){throw 'DIAGNOSTICS_ARCHIVE_FIXTURE_FAILED'}
            return $out.Result.Trim()
        }catch{Save-DxFailure $_;throw}finally{
            if(-not $process.HasExited){try{$process.Kill();$null=$process.WaitForExit(5000)}catch{}}
            $process.Dispose()
        }
    }
    $null=Invoke-DxArchiveFixture 'Git' @('init',('--template='+$archiveHooks))
    [IO.File]::WriteAllBytes((Join-Path $archiveRepository 'lf.txt'),$utf8.GetBytes("alpha`nbeta`n"))
    [IO.File]::WriteAllBytes((Join-Path $archiveRepository 'crlf.txt'),$utf8.GetBytes("alpha`r`nbeta`r`n"))
    [IO.File]::WriteAllBytes((Join-Path $archiveRepository 'binary.bin'),[byte[]]@(0,10,13,255,65))
    $null=Invoke-DxArchiveFixture 'Git' @('-c','core.autocrlf=false','add','--','lf.txt','crlf.txt','binary.bin')
    $null=Invoke-DxArchiveFixture 'Git' @('commit','-m','fixed archive fixture')
    $revision=Invoke-DxArchiveFixture 'Git' @('rev-parse','HEAD')
    $null=Invoke-DxArchiveFixture 'Git' @('config','--local','core.autocrlf','true')
    $localConfig=Join-Path $archiveRepository '.git\config'
    $localConfigHash=File-Hash $localConfig
    $badArchive=Join-Path $archiveRoot 'converted.tar'
    $goodArchive=Join-Path $archiveRoot 'exact.tar'
    $null=Invoke-DxArchiveFixture 'Git' @('archive','--format=tar',('--output='+$badArchive),$revision)
    $null=Invoke-DxArchiveFixture 'Tar' @('-xf',$badArchive,'-C',$archiveBad)
    $expectedLf=Invoke-DxArchiveFixture 'Git' @('rev-parse',($revision+':lf.txt'))
    $convertedLf=Invoke-DxArchiveFixture 'Git' @('hash-object','--no-filters','--',(Join-Path $archiveBad 'lf.txt'))
    Assert-Equal 'D056' ($convertedLf -cne $expectedLf) $true
    $null=Invoke-DxArchiveFixture 'Git' (Get-PobDiagnosticsArchiveArguments $goodArchive $revision)
    $null=Invoke-DxArchiveFixture 'Tar' @('-xf',$goodArchive,'-C',$archiveGood)
    foreach($name in @('lf.txt','crlf.txt','binary.bin')){
        $script:dxPhase=switch($name){'lf.txt'{'LF'};'crlf.txt'{'CRLF'};'binary.bin'{'BINARY'}}
        $expected=Invoke-DxArchiveFixture 'Git' @('rev-parse',($revision+':'+$name))
        $actual=Invoke-DxArchiveFixture 'Git' @('hash-object','--no-filters','--',(Join-Path $archiveGood $name))
        Assert-Equal 'D057' $actual $expected
    }
    Assert-Equal 'D058' (Invoke-DxArchiveFixture 'Git' @('config','--local','--get','core.autocrlf')) 'true'
    Assert-Equal 'D059' (File-Hash $localConfig) $localConfigHash
    Assert-Equal 'D060' (File-Hash $archiveGlobalConfig) (Sha ([byte[]]@()))
    Write-Host 'POB_CI_DIAGNOSTICS_ARCHIVE_FIXTURE_OK'

    $script:dxPhase='RECEIPT'
    $guestOld='1'*64;$guestNew='2'*64;$guestHelper='3'*64;$script:clock=2000000
    $receipt=[ordered]@{schema='POB_CI_DIAGNOSTICS_GUEST_INSTALL_V1';state='VERIFIED_INSTALLED';dispatcherSha256=$guestNew;helperSha256=$guestHelper;previousDispatcherSha256=$guestOld;recordedUtcMs=2000000;changed=$true;operation='MANAGED_VM_CI_DIAGNOSTICS_ONLY';hostRuntimeChanged=$false}
    $null=Assert-GuestReceipt ($receipt | ConvertTo-Json -Compress)
    $receipt.helperSha256='4'*64
    Assert-DxRefusal 'D061' {Assert-GuestReceipt ($receipt | ConvertTo-Json -Compress) | Out-Null} 'DIAGNOSTICS_GUEST_RECEIPT_INVALID'
    $receipt.helperSha256=$guestHelper;$receipt.recordedUtcMs=1
    Assert-DxRefusal 'D062' {Assert-GuestReceipt ($receipt | ConvertTo-Json -Compress) | Out-Null} 'DIAGNOSTICS_GUEST_RECEIPT_STALE'
}catch{Save-DxFailure $_;throw}finally{if(Test-Path -LiteralPath $fixture){Remove-Item -LiteralPath $fixture -Recurse -Force}}

$script:dxPhase='NOSTART'
# Native PowerShell executes the real NoStart branch against local function
# fixtures. A VM cmdlet, Start-VM and any wait are unreachable in these cases.
$global:PobDxVmState='Running';$global:PobDxAddresses=@('172.20.1.5')
$global:PobDxStarts=0;$global:PobDxSleeps=0
function Get-VM{[CmdletBinding()]param([guid]$Id) return [pscustomobject]@{Name='PoB-CI';State=$global:PobDxVmState}}
function Get-VMNetworkAdapter{[CmdletBinding()]param([string]$VMName) return [pscustomobject]@{MacAddress='00155D000001';SwitchName='Default Switch';IPAddresses=$global:PobDxAddresses}}
function Get-NetNeighbor{[CmdletBinding()]param([string]$AddressFamily,[string]$InterfaceAlias) return @()}
function Start-VM{[CmdletBinding()]param([Parameter(ValueFromPipeline)]$VM) $global:PobDxStarts++;throw 'UNEXPECTED_VM_START'}
function Start-Sleep{param([int]$Seconds,[int]$Milliseconds) $global:PobDxSleeps++;throw 'UNEXPECTED_VM_WAIT'}
try{
    $resolver=Join-Path $PSScriptRoot '..\ci\resolve-pob-ci.ps1'
    Assert-Equal 'D063' (& $resolver -VmId ([guid]'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa') -Mac '00155D000001' -NoStart) '172.20.1.5'
    foreach($value in @('Off','Starting')){
        $global:PobDxVmState=$value
        Assert-DxRefusal 'D064' {& $resolver -VmId ([guid]'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa') -Mac '00155D000001' -NoStart | Out-Null} 'VM_NOT_RUNNING'
    }
    $global:PobDxVmState='Running';$global:PobDxAddresses=@()
    Assert-DxRefusal 'D065' {& $resolver -VmId ([guid]'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa') -Mac '00155D000001' -NoStart | Out-Null} 'VM_ADDRESS_UNAVAILABLE'
    $global:PobDxAddresses=@('172.20.1.5','172.20.1.6')
    Assert-DxRefusal 'D066' {& $resolver -VmId ([guid]'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa') -Mac '00155D000001' -NoStart | Out-Null} 'VM_ADDRESS_AMBIGUOUS'
    Assert-Equal 'D067' $global:PobDxStarts 0;Assert-Equal 'D068' $global:PobDxSleeps 0
}catch{Save-DxFailure $_;throw}finally{
    Remove-Variable PobDxVmState,PobDxAddresses,PobDxStarts,PobDxSleeps -Scope Global -ErrorAction SilentlyContinue
}
Write-Host 'POB_CI_DIAGNOSTICS_FILE_AND_NOSTART_FIXTURES_OK'

$script:dxPhase='DEADLINE'
# Exercise the actual new wrapper's independent deadline with an owned child
# and grandchild. No caller-selected executable or command is admitted.
$ps=Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$worker=$null;$tree=$null;$leaf=$null
try{
    $start=[Diagnostics.ProcessStartInfo]::new()
    $start.FileName=$ps
    $start.Arguments='-NoProfile -ExecutionPolicy RemoteSigned -File "'+(Join-Path $PSScriptRoot 'PobDiagnosticsTestWorker.ps1')+'" -Kind DeadlineFixture'
    $start.UseShellExecute=$false;$start.CreateNoWindow=$true
    $start.RedirectStandardInput=$true;$start.RedirectStandardOutput=$true;$start.RedirectStandardError=$true
    $worker=[Diagnostics.Process]::Start($start);$worker.StandardInput.Close()
    $line=$worker.StandardOutput.ReadLineAsync();$errors=$worker.StandardError.ReadToEndAsync()
    if(-not $line.Wait(10000) -or $null -eq $line.Result -or $line.Result.Length -gt 1024){throw 'DIAGNOSTICS_DEADLINE_READINESS_FAILED'}
    $record=$line.Result | ConvertFrom-Json
    $tree=[Diagnostics.Process]::GetProcessById([int]$record.pid)
    $leaf=[Diagnostics.Process]::GetProcessById([int]$record.childPid)
    if($tree.StartTime.ToUniversalTime().Ticks.ToString() -cne $record.ticks -or $leaf.StartTime.ToUniversalTime().Ticks.ToString() -cne $record.childTicks){throw 'DIAGNOSTICS_FIXTURE_IDENTITY_FAILED'}
    $null=$tree.Handle;$null=$leaf.Handle
    $remaining=$worker.StandardOutput.ReadToEndAsync()
    if(-not $worker.WaitForExit(10000) -or $worker.ExitCode -ne 124){throw 'DIAGNOSTICS_WORKER_DEADLINE_FAILED'}
    if(-not $tree.WaitForExit(5000) -or -not $leaf.WaitForExit(5000)){throw 'DIAGNOSTICS_TEST_DESCENDANT_RETAINED'}
    if(-not [Threading.Tasks.Task]::WaitAll([Threading.Tasks.Task[]]@($remaining,$errors),5000) -or $remaining.Result -ne '' -or $errors.Result -ne ''){throw 'DIAGNOSTICS_TEST_PIPE_UNVERIFIED'}
    Write-Host 'POB_CI_DIAGNOSTICS_TEST_DEADLINE_CLEANUP_OK'
}catch{Save-DxFailure $_;throw}finally{
    foreach($process in @($worker,$tree,$leaf)){
        if($null -ne $process){
            if(-not $process.HasExited){try{$process.Kill();$null=$process.WaitForExit(5000)}catch{}}
            $process.Dispose()
        }
    }
}
}catch{
    Save-DxFailure $_
    exit 1
}
