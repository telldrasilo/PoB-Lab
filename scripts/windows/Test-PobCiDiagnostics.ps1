#requires -Version 5.1
# Synthetic native checks only: no installed paths, VM, SSH or owner database.
[CmdletBinding()]
param()
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$syntaxFiles=@(Get-ChildItem -LiteralPath $PSScriptRoot -Filter '*.ps1' -File | Sort-Object Name | Select-Object -ExpandProperty FullName)
$syntaxFiles+=@((Join-Path $PSScriptRoot '..\start-readonly-mcp.ps1'),(Join-Path $PSScriptRoot '..\ci\resolve-pob-ci.ps1'))
foreach($file in $syntaxFiles){
    $tokens=$null;$errors=$null
    $null=[Management.Automation.Language.Parser]::ParseFile($file,[ref]$tokens,[ref]$errors)
    if($errors.Count -ne 0){throw 'DIAGNOSTICS_NATIVE_SYNTAX_FAILED'}
}
. (Join-Path $PSScriptRoot 'DiagnosticsMigration.ps1')
function Assert-Equal($Actual,$Expected){if($Actual -cne $Expected){throw 'DIAGNOSTICS_FIXTURE_FAILED'}}
function Reset-Fixture([string]$Mode){
    $script:mode=$Mode;$script:head='a'*40;$script:config='OLD';$script:sentinel='ORIGINAL'
    $script:records=@();$script:restores=0;$script:changes=0;$script:clock=10
}
function Assert-PobDiagnosticsStoppedIdle{
    if($script:mode -eq 'BUSY'){throw 'CI_BUSY_OR_RECOVERY'}
}
function Assert-PobDiagnosticsProtected([bool]$Enabled){
    if($script:mode -eq 'PROTECTED' -and $script:head -eq ('b'*40)){throw 'DIAGNOSTICS_PROTECTED_CHANGED'}
    Assert-Equal $script:config $(if($Enabled){'NEW'}else{'OLD'})
}
function Write-PobDiagnosticsJournal($Record){
    $script:records+=($Record | ConvertTo-Json -Depth 6 | ConvertFrom-Json)
}
function Install-PobDiagnosticsSentinel{Assert-Equal $script:sentinel 'ORIGINAL';$script:sentinel='OWN'}
function Restore-PobDiagnosticsSentinel{
    if($script:mode -eq 'CAS'){$script:sentinel='FOREIGN';throw 'DIAGNOSTICS_SENTINEL_CAS_FAILED'}
    Assert-Equal $script:sentinel 'OWN'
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
function Enable-PobDiagnosticsConfiguration{$script:config='NEW';return ('c'*64)}
function Restore-PobDiagnosticsConfiguration{$script:config='OLD'}
function Assert-PobDiagnosticsGuest{if($script:mode -eq 'GUEST_FAIL'){throw 'DIAGNOSTICS_GUEST_NOT_READY'}}
function Get-PobDiagnosticsNow{$script:clock++;return $script:clock}
$plan=[pscustomobject]@{attemptId='d'*32;previousRevision='a'*40;configBeforeSha256='e'*64;programSha256='f'*64;guestReceiptSha256='1'*64;startedUtcMs=1}
foreach($mode in @('SUCCESS','TEST_FAIL','GUEST_FAIL','TEST_TIMEOUT','PROTECTED','CAS')){
    Reset-Fixture $mode
    $r=Invoke-PobDiagnosticsCommit ('b'*40) $plan
    if($mode -eq 'SUCCESS'){
        Assert-Equal $r.state 'VERIFIED_STOPPED';Assert-Equal $script:head ('b'*40)
        Assert-Equal $script:config 'NEW';Assert-Equal $script:restores 1
    }elseif($mode -in @('TEST_FAIL','GUEST_FAIL')){
        Assert-Equal $r.state 'ROLLED_BACK_STOPPED';Assert-Equal $script:head ('a'*40)
        Assert-Equal $script:config 'OLD';Assert-Equal $script:restores 1
    }else{
        Assert-Equal $r.state 'RECOVERY_REQUIRED';Assert-Equal $script:head ('b'*40)
        Assert-Equal $script:restores 0
        Assert-Equal $script:sentinel $(if($mode -eq 'CAS'){'FOREIGN'}else{'OWN'})
    }
    Assert-Equal $r.installedProgramChanged $false;Assert-Equal $r.queueChanged $false
    Assert-Equal @($script:records | Where-Object {$_.state -eq 'OFFLINE_PASS'}).Count 0
}
Reset-Fixture 'BUSY'
$errorCode=$null
try{$null=Invoke-PobDiagnosticsCommit ('b'*40) $plan}catch{$errorCode=$_.Exception.Message}
Assert-Equal $errorCode 'CI_BUSY_OR_RECOVERY'
Assert-Equal $script:records.Count 0;Assert-Equal $script:changes 0;Assert-Equal $script:sentinel 'ORIGINAL'
Write-Host 'POB_CI_DIAGNOSTICS_TRANSACTION_FIXTURES_PASS; count=7'

function Assert-DxRefusal([scriptblock]$Run,[string]$Reason){
    $seen=$null;try{& $Run}catch{$seen=$_.Exception.Message}
    Assert-Equal $seen $Reason
}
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
    Assert-Equal (File-Hash $file) (Sha $first)
    Write-Bytes $file $second (Sha $first)
    Assert-Equal (File-Hash $file) (Sha $second)
    Assert-DxRefusal {Write-Bytes $file $first (Sha $first)} 'DIAGNOSTICS_FILE_CAS_FAILED'
    Assert-Equal (File-Hash $file) (Sha $second)
    Assert-DxRefusal {Read-Bytes $file 1 | Out-Null} 'DIAGNOSTICS_FILE_LIMIT'
    $target=Join-Path $fixture 'ordinary';$alias=Join-Path $fixture 'alias'
    New-Item -ItemType Directory -Path $target | Out-Null
    New-Item -ItemType Junction -Path $alias -Target $target | Out-Null
    try{Assert-DxRefusal {Assert-Ordinary $alias $true} 'DIAGNOSTICS_PATH_REVIEW'}finally{[IO.Directory]::Delete($alias)}
    $configPath=Join-Path $fixture 'config.json'
    $valid='{"vmId":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa","mac":"00155D000001","hostKeyAlias":"pob-ci","publicCampaignEnabled":true}'
    [IO.File]::WriteAllText($configPath,$valid,$utf8)
    Assert-Equal (Read-Configuration).publicCampaignEnabled $true
    foreach($bad in @($valid.Replace('"publicCampaignEnabled":true','"publicCampaignEnabled":"true"'),
      $valid.Replace('"publicCampaignEnabled":true','"publicCampaignEnabled":true,"publicCampaignEnabled":false'),
      $valid.Replace('"publicCampaignEnabled":true','"other":{"value":1}'))){
        [IO.File]::WriteAllText($configPath,$bad,$utf8)
        Assert-DxRefusal {Read-Configuration | Out-Null} 'DIAGNOSTICS_HOST_CONFIG_REVIEW'
    }
    # The installed config is non-secret and inherits ordinary directory ACLs.
    # Exercise both public read access and the owner's observed inherited Modify
    # layout. Only these temporary fixtures receive ACL changes.
    foreach($rights in @('ReadAndExecute','Modify')){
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
        Assert-Equal ($inherited.Count -gt 0) $true
        # The existing private guard stays strict; this file follows a distinct
        # fixed-config contract rather than a new allowlist for outsider SIDs.
        Assert-DxRefusal {Assert-Private $directory $true} 'DIAGNOSTICS_PRIVATE_PATH_REQUIRED'
        Assert-DxRefusal {Assert-Private $configPath} 'DIAGNOSTICS_PRIVATE_PATH_REQUIRED'
        $security=Get-PobDiagnosticsConfigurationSecurity
        $securityHash=Sha (Json-Bytes $security)
        Write-PobDiagnosticsConfigurationBytes ([byte[]]@()) (Sha $before) $security -Probe
        Assert-Equal (File-Hash $configPath) (Sha $before)
        Assert-Equal (Sha (Json-Bytes (Get-PobDiagnosticsConfigurationSecurity))) $securityHash
        Write-PobDiagnosticsConfigurationBytes $after (Sha $before) $security
        Assert-Equal (Read-Configuration).readDiagnosticsEnabled $true
        Assert-Equal (Sha (Json-Bytes (Get-PobDiagnosticsConfigurationSecurity))) $securityHash
        Write-PobDiagnosticsConfigurationBytes $before (Sha $after) $security
        Assert-Equal (File-Hash $configPath) (Sha $before)
        Assert-Equal (Sha (Json-Bytes (Get-PobDiagnosticsConfigurationSecurity))) $securityHash
        Assert-DxRefusal {Write-PobDiagnosticsConfigurationBytes $after (Sha $after) $security} 'DIAGNOSTICS_FILE_CAS_FAILED'
        Assert-Equal $script:configurationDiagnostic.role 'CONFIG_FILE'
        Assert-Equal $script:configurationDiagnostic.changeMask 8
        Assert-Equal (File-Hash $configPath) (Sha $before)
        Assert-Equal @(Get-ChildItem -LiteralPath $directory -Filter 'dx-config-*.tmp').Count 0
        if($rights -ceq 'Modify'){
            # A real Windows sharing refusal occurs only at Replace: read/CAS
            # still succeeds, but this handle deliberately grants no Delete share.
            $held=[IO.File]::Open($configPath,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)
            try{
                Assert-DxRefusal {Write-PobDiagnosticsConfigurationBytes $after (Sha $before) $security} 'DIAGNOSTICS_CONFIG_WRITE_UNVERIFIED'
            }finally{$held.Dispose()}
            Assert-Equal (File-Hash $configPath) (Sha $before)
            Assert-Equal (Sha (Json-Bytes (Get-PobDiagnosticsConfigurationSecurity))) $securityHash
            Assert-Equal @(Get-ChildItem -LiteralPath $directory -Filter 'dx-config-*.tmp').Count 1
        }

        $parentAcl=Get-Acl -LiteralPath $directory
        $changedAcl=Get-Acl -LiteralPath $directory
        $changedAcl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new(
          [Security.Principal.SecurityIdentifier]::new('S-1-5-32-545'),'ReadAttributes','Allow'))
        Set-Acl -LiteralPath $directory -AclObject $changedAcl
        Assert-DxRefusal {Write-PobDiagnosticsConfigurationBytes $after (Sha $before) $security} 'DIAGNOSTICS_CONFIG_METADATA_CAS_FAILED'
        Assert-Equal $script:configurationDiagnostic.role 'CONFIG_DIRECTORY'
        Assert-Equal $script:configurationDiagnostic.changeMask 4
        Set-Acl -LiteralPath $directory -AclObject $parentAcl
        $changedAcl=Get-Acl -LiteralPath $configPath
        $changedAcl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new(
          [Security.Principal.SecurityIdentifier]::new('S-1-5-32-545'),'ReadAttributes','Allow'))
        Set-Acl -LiteralPath $configPath -AclObject $changedAcl
        Assert-DxRefusal {Write-PobDiagnosticsConfigurationBytes $after (Sha $before) $security} 'DIAGNOSTICS_CONFIG_METADATA_CAS_FAILED'
        Assert-Equal $script:configurationDiagnostic.role 'CONFIG_FILE'
        Assert-Equal $script:configurationDiagnostic.changeMask 4
        Assert-Equal (File-Hash $configPath) (Sha $before)
    }
    Write-Host 'POB_CI_DIAGNOSTICS_LEGACY_CONFIG_FIXTURES_OK'
    $guestOld='1'*64;$guestNew='2'*64;$guestHelper='3'*64;$script:clock=2000000
    $receipt=[ordered]@{schema='POB_CI_DIAGNOSTICS_GUEST_INSTALL_V1';state='VERIFIED_INSTALLED';dispatcherSha256=$guestNew;helperSha256=$guestHelper;previousDispatcherSha256=$guestOld;recordedUtcMs=2000000;changed=$true;operation='DIAGNOSTICS_ONLY';hostRuntimeChanged=$false}
    $null=Assert-GuestReceipt ($receipt | ConvertTo-Json -Compress)
    $receipt.helperSha256='4'*64
    Assert-DxRefusal {Assert-GuestReceipt ($receipt | ConvertTo-Json -Compress) | Out-Null} 'DIAGNOSTICS_GUEST_RECEIPT_INVALID'
    $receipt.helperSha256=$guestHelper;$receipt.recordedUtcMs=1
    Assert-DxRefusal {Assert-GuestReceipt ($receipt | ConvertTo-Json -Compress) | Out-Null} 'DIAGNOSTICS_GUEST_RECEIPT_STALE'
}finally{if(Test-Path -LiteralPath $fixture){Remove-Item -LiteralPath $fixture -Recurse -Force}}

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
    Assert-Equal (& $resolver -VmId ([guid]'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa') -Mac '00155D000001' -NoStart) '172.20.1.5'
    foreach($value in @('Off','Starting')){
        $global:PobDxVmState=$value
        Assert-DxRefusal {& $resolver -VmId ([guid]'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa') -Mac '00155D000001' -NoStart | Out-Null} 'VM_NOT_RUNNING'
    }
    $global:PobDxVmState='Running';$global:PobDxAddresses=@()
    Assert-DxRefusal {& $resolver -VmId ([guid]'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa') -Mac '00155D000001' -NoStart | Out-Null} 'VM_ADDRESS_UNAVAILABLE'
    $global:PobDxAddresses=@('172.20.1.5','172.20.1.6')
    Assert-DxRefusal {& $resolver -VmId ([guid]'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa') -Mac '00155D000001' -NoStart | Out-Null} 'VM_ADDRESS_AMBIGUOUS'
    Assert-Equal $global:PobDxStarts 0;Assert-Equal $global:PobDxSleeps 0
}finally{
    Remove-Variable PobDxVmState,PobDxAddresses,PobDxStarts,PobDxSleeps -Scope Global -ErrorAction SilentlyContinue
}
Write-Host 'POB_CI_DIAGNOSTICS_FILE_AND_NOSTART_FIXTURES_OK'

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
}finally{
    foreach($process in @($worker,$tree,$leaf)){
        if($null -ne $process){
            if(-not $process.HasExited){try{$process.Kill();$null=$process.WaitForExit(5000)}catch{}}
            $process.Dispose()
        }
    }
}
