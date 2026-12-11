# SPDX-License-Identifier: GPL-3.0-only
# Internal transaction core for one reviewed diagnostics migration. The fixed
# Windows entrypoint supplies these local adapters; none are RPC parameters.
function Assert-Ordinary([string]$Path,[bool]$Directory=$false){
    $item=Get-Item -LiteralPath $Path -Force
    if([bool]$item.PSIsContainer -ne $Directory -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'DIAGNOSTICS_PATH_REVIEW'}
    $parent=Split-Path -Parent $item.FullName
    while($parent){
        $p=Get-Item -LiteralPath $parent -Force
        if(-not $p.PSIsContainer -or ($p.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'DIAGNOSTICS_PATH_REVIEW'}
        $next=Split-Path -Parent $parent;if($next -eq $parent){break};$parent=$next
    }
}
function Assert-Private([string]$Path,[bool]$Directory=$false){
    Assert-Ordinary $Path $Directory
    $acl=Get-Acl -LiteralPath $Path
    $trusted=@($sid,'S-1-5-18','S-1-5-32-544')
    if($acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -cnotin $trusted){throw 'DIAGNOSTICS_PRIVATE_PATH_REQUIRED'}
    foreach($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){
        if($rule.AccessControlType -eq [Security.AccessControl.AccessControlType]::Allow -and
           ($rule.PropagationFlags -band [Security.AccessControl.PropagationFlags]::InheritOnly) -eq 0 -and
           $rule.IdentityReference.Value -cnotin $trusted){throw 'DIAGNOSTICS_PRIVATE_PATH_REQUIRED'}
    }
}
function Read-Bytes([string]$Path,[int]$Limit=16384){
    Assert-Ordinary $Path
    $stream=[IO.File]::Open($Path,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)
    try{
        if($stream.Length -lt 0 -or $stream.Length -gt $Limit){throw 'DIAGNOSTICS_FILE_LIMIT'}
        $bytes=New-Object byte[] ([int]$stream.Length);$offset=0
        while($offset -lt $bytes.Length){$n=$stream.Read($bytes,$offset,$bytes.Length-$offset);if($n -le 0){throw 'DIAGNOSTICS_FILE_UNVERIFIED'};$offset+=$n}
        if($stream.ReadByte() -ne -1){throw 'DIAGNOSTICS_FILE_UNVERIFIED'}
        return ,$bytes
    }finally{$stream.Dispose()}
}
function Sha([byte[]]$Bytes){
    $h=[Security.Cryptography.SHA256]::Create()
    try{return ([BitConverter]::ToString($h.ComputeHash($Bytes))).Replace('-','').ToLowerInvariant()}finally{$h.Dispose()}
}
function File-Hash([string]$Path){
    if(-not(Test-Path -LiteralPath $Path)){return 'ABSENT'}
    Assert-Ordinary $Path
    return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
}
# PowerShell converts $null to an empty string for a string parameter.
# Pass a real null backup path to both File.Replace overloads.
function Write-Bytes([string]$Path,[byte[]]$Bytes,[string]$Expected='ABSENT'){
    $parent=Split-Path -Parent $Path;Assert-Private $parent $true
    if((File-Hash $Path) -cne $Expected){throw 'DIAGNOSTICS_FILE_CAS_FAILED'}
    $temporary=Join-Path $parent ('dx-write-'+[guid]::NewGuid().ToString('N')+'.tmp')
    try{
        $stream=[IO.File]::Open($temporary,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
        try{$stream.Write($Bytes,0,$Bytes.Length);$stream.Flush($true)}finally{$stream.Dispose()}
        Assert-Private $temporary
        if((File-Hash $Path) -cne $Expected){throw 'DIAGNOSTICS_FILE_CAS_FAILED'}
        if($Expected -ceq 'ABSENT'){[IO.File]::Move($temporary,$Path)}else{[IO.File]::Replace($temporary,$Path,[NullString]::Value)}
        if((File-Hash $Path) -cne (Sha $Bytes)){throw 'DIAGNOSTICS_FILE_WRITE_UNVERIFIED'}
    }finally{if(Test-Path -LiteralPath $temporary){Remove-Item -LiteralPath $temporary -Force}}
}
# This one non-secret configuration retains the installed launcher's ordinary
# local-path contract. Its existing ACL is observed, never admitted as private
# or rewritten. The state/secret writer above retains its separate private gate.
function Get-PobDiagnosticsConfigurationSecurity{
    $result=[ordered]@{}
    foreach($role in @('CONFIG_FILE','CONFIG_DIRECTORY')){
        $path=if($role -ceq 'CONFIG_FILE'){$configPath}else{Split-Path -Parent $configPath}
        try{
            Assert-Ordinary $path ($role -ceq 'CONFIG_DIRECTORY')
            $acl=Get-Acl -LiteralPath $path
            $result[$role]=[pscustomobject]@{
                owner=$acl.GetOwner([Security.Principal.SecurityIdentifier]).Value
                group=$acl.GetGroup([Security.Principal.SecurityIdentifier]).Value
                dacl=$acl.GetSecurityDescriptorSddlForm([Security.AccessControl.AccessControlSections]::Access)
            }
        }catch{
            $script:configurationDiagnostic=[ordered]@{role=$role;changeMask=0}
            throw
        }
    }
    return $result
}
function Assert-PobDiagnosticsConfigurationSecurity($Expected){
    $actual=Get-PobDiagnosticsConfigurationSecurity
    foreach($role in @('CONFIG_FILE','CONFIG_DIRECTORY')){
        $mask=0
        if($actual[$role].owner -cne $Expected[$role].owner){$mask=$mask -bor 1}
        if($actual[$role].group -cne $Expected[$role].group){$mask=$mask -bor 2}
        if($actual[$role].dacl -cne $Expected[$role].dacl){$mask=$mask -bor 4}
        if($mask){
            # Bounded role/component evidence only; no SID, ACL text or path.
            $script:configurationDiagnostic=[ordered]@{role=$role;changeMask=$mask}
            throw 'DIAGNOSTICS_CONFIG_METADATA_CAS_FAILED'
        }
    }
}
function Write-PobDiagnosticsConfigurationBytes([byte[]]$Bytes,[string]$Expected,$Security,[switch]$Probe){
    if($Expected -cnotmatch '^[a-f0-9]{64}$' -or $Bytes.Length -gt 16384){throw 'DIAGNOSTICS_HOST_CONFIG_REVIEW'}
    $script:configurationDiagnostic=$null
    Assert-PobDiagnosticsConfigurationSecurity $Security
    if((File-Hash $configPath) -cne $Expected){
        $script:configurationDiagnostic=[ordered]@{role='CONFIG_FILE';changeMask=8}
        throw 'DIAGNOSTICS_FILE_CAS_FAILED'
    }
    $parent=Split-Path -Parent $configPath
    $temporary=Join-Path $parent ('dx-config-'+[guid]::NewGuid().ToString('N')+'.tmp')
    $created=$false;$dispatched=$false;$complete=$false
    try{
        $acl=[IO.File]::GetAccessControl($configPath)
        # Apply the existing descriptor at CreateNew, before any bytes. This
        # changes no existing ACL. Probe exercises this same creator before Stop.
        try{
            $stream=[IO.FileStream]::new($temporary,[IO.FileMode]::CreateNew,
              [Security.AccessControl.FileSystemRights]::Modify,[IO.FileShare]::None,
              4096,[IO.FileOptions]::None,$acl)
        }catch{
            $script:configurationDiagnostic=[ordered]@{role='CONFIG_TEMPORARY';changeMask=0}
            throw 'DIAGNOSTICS_CONFIG_CREATOR_REVIEW'
        }
        $created=$true
        try{if(-not $Probe){$stream.Write($Bytes,0,$Bytes.Length)};$stream.Flush($true)}finally{$stream.Dispose()}
        Assert-Ordinary $temporary
        $tempAcl=Get-Acl -LiteralPath $temporary
        $mask=0
        if($tempAcl.GetOwner([Security.Principal.SecurityIdentifier]).Value -cne $Security.CONFIG_FILE.owner){$mask=$mask -bor 1}
        if($tempAcl.GetGroup([Security.Principal.SecurityIdentifier]).Value -cne $Security.CONFIG_FILE.group){$mask=$mask -bor 2}
        if($mask){
            $script:configurationDiagnostic=[ordered]@{role='CONFIG_TEMPORARY';changeMask=$mask}
            throw 'DIAGNOSTICS_CONFIG_CREATOR_REVIEW'
        }
        Assert-PobDiagnosticsConfigurationSecurity $Security
        if((File-Hash $configPath) -cne $Expected){
            $script:configurationDiagnostic=[ordered]@{role='CONFIG_FILE';changeMask=8}
            throw 'DIAGNOSTICS_FILE_CAS_FAILED'
        }
        if(-not $Probe){
            $dispatched=$true
            # Do not ignore metadata merge failures or fall back to Move.
            [IO.File]::Replace($temporary,$configPath,[NullString]::Value,$false)
            Assert-PobDiagnosticsConfigurationSecurity $Security
            if((File-Hash $configPath) -cne (Sha $Bytes)){throw 'DIAGNOSTICS_CONFIG_WRITE_UNVERIFIED'}
        }
        $complete=$true
    }catch{
        # ReplaceFile can partly change names even when it reports an error.
        # Preserve the gate and any remaining temporary for explicit recovery.
        if($dispatched){throw 'DIAGNOSTICS_CONFIG_WRITE_UNVERIFIED'}
        throw
    }finally{
        if($created -and (-not $dispatched -or $complete) -and (Test-Path -LiteralPath $temporary)){
            try{Assert-Ordinary $temporary;[IO.File]::Delete($temporary)}catch{throw 'DIAGNOSTICS_CONFIG_TEMP_UNVERIFIED'}
        }
    }
    try{
        Assert-PobDiagnosticsConfigurationSecurity $Security
        if($Probe -and (File-Hash $configPath) -cne $Expected){throw 'DIAGNOSTICS_FILE_CAS_FAILED'}
    }catch{if($dispatched){throw 'DIAGNOSTICS_CONFIG_WRITE_UNVERIFIED'};throw}
}
function Json-Bytes($Value){return ,$utf8.GetBytes(($Value | ConvertTo-Json -Compress -Depth 8))}
function Read-Json([string]$Path,[int]$Limit=16384){
    $text=$utf8.GetString((Read-Bytes $Path $Limit))
    if($text.Length -and $text[0] -eq [char]0xfeff){$text=$text.Substring(1)}
    return $text | ConvertFrom-Json
}
function Read-Configuration{
    $text=$utf8.GetString((Read-Bytes $configPath 16384))
    if($text.Length -and $text[0] -eq [char]0xfeff){$text=$text.Substring(1)}
    # Only the existing scalar configuration is supported. Do not round-trip
    # unknown/deep values or silently accept duplicate/escaped property names.
    $names='vmId|mac|hostKeyAlias|publicCampaignEnabled|publicEndgameEnabled|readDiagnosticsEnabled'
    $member='"(?:'+$names+')"\s*:\s*(?:"[A-Za-z0-9.-]+"|true|false)'
    if($text -cnotmatch ('\A\s*\{\s*'+$member+'(?:\s*,\s*'+$member+')*\s*\}\s*\z')){throw 'DIAGNOSTICS_HOST_CONFIG_REVIEW'}
    $keys=@([regex]::Matches($text,('"('+ $names +')"\s*:')) | ForEach-Object {$_.Groups[1].Value})
    if(@($keys | Sort-Object -Unique).Count -ne $keys.Count){throw 'DIAGNOSTICS_HOST_CONFIG_REVIEW'}
    $value=$text | ConvertFrom-Json
    foreach($key in @('vmId','mac','hostKeyAlias')){if(-not $value.PSObject.Properties[$key]){throw 'DIAGNOSTICS_HOST_CONFIG_REVIEW'}}
    if($value.vmId -cnotmatch '^[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}$' -or $value.mac -cnotmatch '^[A-F0-9]{12}$' -or $value.hostKeyAlias -cnotmatch '^[A-Za-z0-9][A-Za-z0-9.-]{0,127}$'){throw 'DIAGNOSTICS_HOST_CONFIG_REVIEW'}
    foreach($key in @('publicCampaignEnabled','publicEndgameEnabled','readDiagnosticsEnabled')){
        if($value.PSObject.Properties[$key] -and $value.$key -isnot [bool]){throw 'DIAGNOSTICS_HOST_CONFIG_REVIEW'}
    }
    return $value
}
function Get-PobDiagnosticsArchiveArguments([string]$Archive,[string]$Revision){
    if(-not [IO.Path]::IsPathRooted($Archive) -or $Revision -cnotmatch '^[a-f0-9]{40}$'){throw 'DIAGNOSTICS_SOURCE_REVIEW'}
    # Archive invokes Git's working-tree conversion. Pin only this invocation;
    # preserve the installed checkout's own status/checkout line-ending policy.
    return @('-c','core.autocrlf=false','-c','core.eol=lf','archive','--format=tar',('--output='+$Archive),$Revision)
}
function Assert-GuestReceipt([string]$Text){
    if($utf8.GetByteCount($Text) -gt 1024){throw 'DIAGNOSTICS_GUEST_RECEIPT_INVALID'}
    try{$r=$Text | ConvertFrom-Json}catch{throw 'DIAGNOSTICS_GUEST_RECEIPT_INVALID'}
    if($null -eq $r -or $r -is [array]){throw 'DIAGNOSTICS_GUEST_RECEIPT_INVALID'}
    $keys=@('schema','state','dispatcherSha256','helperSha256','previousDispatcherSha256','recordedUtcMs','changed','operation','hostRuntimeChanged')
    if(@($r.PSObject.Properties).Count -ne $keys.Count -or @($keys | Where-Object {-not $r.PSObject.Properties[$_]}).Count -ne 0 -or
       $r.schema -cne 'POB_CI_DIAGNOSTICS_GUEST_INSTALL_V1' -or $r.state -cne 'VERIFIED_INSTALLED' -or
       $r.dispatcherSha256 -cne $guestNew -or $r.helperSha256 -cne $guestHelper -or $r.previousDispatcherSha256 -cne $guestOld -or
       $r.operation -cne 'DIAGNOSTICS_ONLY' -or $r.changed -isnot [bool] -or $r.hostRuntimeChanged -isnot [bool] -or $r.hostRuntimeChanged -ne $false -or
       ($r.recordedUtcMs -isnot [long] -and $r.recordedUtcMs -isnot [int]) -or $r.recordedUtcMs -lt 0 -or $r.recordedUtcMs -gt 9007199254740991){throw 'DIAGNOSTICS_GUEST_RECEIPT_INVALID'}
    $age=(Get-PobDiagnosticsNow)-$r.recordedUtcMs
    if($age -lt -300000 -or $age -gt 1800000){throw 'DIAGNOSTICS_GUEST_RECEIPT_STALE'}
    return $r
}

function Invoke-PobDiagnosticsCommit([string]$Target,$Plan) {
    if($Target -cnotmatch '^[a-f0-9]{40}$' -or $Plan.previousRevision -cnotmatch '^[a-f0-9]{40}$'){
        throw 'DIAGNOSTICS_SOURCE_REVIEW'
    }
    Assert-PobDiagnosticsStoppedIdle
    Assert-PobDiagnosticsProtected $false
    $r=[ordered]@{
        schema='POB_CI_DIAGNOSTICS_HOST_MIGRATION_V1'
        attemptId=$Plan.attemptId
        sourceRevision=$Target
        previousRevision=$Plan.previousRevision
        stage='PREFLIGHT'
        state='IN_PROGRESS'
        reason=$null
        configBeforeSha256=$Plan.configBeforeSha256
        configAfterSha256=$null
        programSha256=$Plan.programSha256
        guestReceiptSha256=$Plan.guestReceiptSha256
        hostRollback='NOT_RUN'
        guestDispatcher='ADDITIVE_INSTALL_RETAINED'
        requestedHostCapabilities=@('CI_DIAGNOSTICS_V1','CI_EXPLICIT_RETRY','MANAGED_REVISION_METADATA')
        installedProgramChanged=$false
        queueChanged=$false
        tests=$null
        startedUtcMs=$Plan.startedUtcMs
        finishedUtcMs=$null
    }
    Write-PobDiagnosticsJournal $r
    # Old launchers already refuse an IN_PROGRESS ordinary update receipt.
    # Its exact original bytes/absence are retained in the private plan. This
    # sentinel is never converted into a fabricated ordinary OFFLINE_PASS.
    Install-PobDiagnosticsSentinel
    $changed=$false;$enabled=$false
    try{
        $r.stage='CHECKOUT';Write-PobDiagnosticsJournal $r
        $changed=$true
        Set-PobDiagnosticsRevision $Target
        if((Get-PobDiagnosticsRevision) -cne $Target){throw 'DIAGNOSTICS_HEAD_UNVERIFIED'}
        $r.stage='TESTS';Write-PobDiagnosticsJournal $r
        $r.tests=Test-PobDiagnosticsRuntime
        Assert-PobDiagnosticsProtected $false
        $r.stage='CONFIG';Write-PobDiagnosticsJournal $r
        $enabled=$true
        $r.configAfterSha256=Enable-PobDiagnosticsConfiguration
        Assert-PobDiagnosticsProtected $true
        $r.stage='GUEST';Write-PobDiagnosticsJournal $r
        Assert-PobDiagnosticsGuest
        Assert-PobDiagnosticsStoppedIdle
        Assert-PobDiagnosticsProtected $true
        if((Get-PobDiagnosticsRevision) -cne $Target){throw 'DIAGNOSTICS_HEAD_UNVERIFIED'}
        # Durable evidence precedes restoring the existing launcher's gate.
        # A crash before the exact CAS restore leaves its sentinel closed.
        $r.stage='COMPLETE';$r.state='VERIFIED_STOPPED'
        $r.finishedUtcMs=Get-PobDiagnosticsNow
        Write-PobDiagnosticsJournal $r
        Restore-PobDiagnosticsSentinel
        return [pscustomobject]$r
    }catch{
        $message=$_.Exception.Message
        $r.reason=if($message -cmatch '^[A-Z_]{1,80}$'){$message}else{'DIAGNOSTICS_OPERATION_FAILED'}
        $r.state='RECOVERY_REQUIRED';$r.finishedUtcMs=Get-PobDiagnosticsNow
        # Unknown process/file outcome cannot authorize a rollback or reopening.
        # A failed CAS also preserves the other writer's receipt unchanged.
        if($message -notmatch 'TIMEOUT|UNVERIFIED|PROTECTED|CAS|RECOVERY'){
            try{
                Assert-PobDiagnosticsStoppedIdle
                Assert-PobDiagnosticsProtected $enabled
                $head=Get-PobDiagnosticsRevision
                if($head -cnotin @($Target,$Plan.previousRevision)){throw 'DIAGNOSTICS_HEAD_UNVERIFIED'}
                $r.stage='ROLLBACK';Write-PobDiagnosticsJournal $r
                if($enabled){Restore-PobDiagnosticsConfiguration}
                if($changed -and $head -cne $Plan.previousRevision){Set-PobDiagnosticsRevision $Plan.previousRevision}
                if((Get-PobDiagnosticsRevision) -cne $Plan.previousRevision){throw 'DIAGNOSTICS_HEAD_UNVERIFIED'}
                Assert-PobDiagnosticsStoppedIdle
                Assert-PobDiagnosticsProtected $false
                $r.hostRollback='RESTORED';$r.state='ROLLED_BACK_STOPPED'
                $r.finishedUtcMs=Get-PobDiagnosticsNow
                Write-PobDiagnosticsJournal $r
                Restore-PobDiagnosticsSentinel
            }catch{
                $r.hostRollback='UNVERIFIED';$r.state='RECOVERY_REQUIRED'
            }
        }
        $r.finishedUtcMs=Get-PobDiagnosticsNow
        Write-PobDiagnosticsJournal $r
        return [pscustomobject]$r
    }
}

# Diagnostic text is evidence only. No parsed field authorizes success, Stop,
# installation, recovery or retry. Only these synthetic labels cross the pipe.
function ConvertTo-DxToken($Value){
    if($null -eq $Value){return 'NONE'}
    if($Value -is [bool]){return $Value.ToString().ToUpperInvariant()}
    if($Value -is [int] -and $Value -ge 0 -and $Value -le 9999){return [string]$Value}
    if($Value -is [string] -and $Value -cin @(
        'NONE','REDACTED','TRUE','FALSE','OLD','NEW','ORIGINAL','OWN','FOREIGN','PASS','FAIL',
        'OFFLINE_PASS','FAILED','RECOVERY_REQUIRED','DEFERRED','RESTORED','STOPPED','LOCAL_READY',
        'VERIFIED_STOPPED','ROLLED_BACK_STOPPED','CONFIG_DIRECTORY','CONFIG_FILE','CONFIG_TEMPORARY',
        'RPC_DRAIN_TIMEOUT','POB_MAINTENANCE_UNVERIFIED','WORKER_PROFILE_REVIEW','WORKER_PROFILE_MISMATCH',
        'CI_BUSY_OR_RECOVERY','VM_NOT_RUNNING','VM_ADDRESS_UNAVAILABLE','VM_ADDRESS_AMBIGUOUS',
        'DIAGNOSTICS_FILE_LIMIT','DIAGNOSTICS_FILE_CAS_FAILED','DIAGNOSTICS_PATH_REVIEW',
        'DIAGNOSTICS_PRIVATE_PATH_REQUIRED','DIAGNOSTICS_HOST_CONFIG_REVIEW','DIAGNOSTICS_CONFIG_METADATA_CAS_FAILED',
        'DIAGNOSTICS_CONFIG_CREATOR_REVIEW','DIAGNOSTICS_CONFIG_TEMP_UNVERIFIED','DIAGNOSTICS_FILE_UNVERIFIED',
        'DIAGNOSTICS_FILE_WRITE_UNVERIFIED','DIAGNOSTICS_HEAD_UNVERIFIED','DIAGNOSTICS_PROCESS_TIMEOUT','DIAGNOSTICS_SOURCE_REVIEW',
        'AMBIGUOUS_FRAME_ACCEPTED','CHECK_DISCLOSURE','FIRST_OR_CLEANUP_LOST','PASS_HAS_FAILURE','PRIVATE_DIAGNOSTIC_LOST',
        'RAW_LABEL_EXPORTED','TEST_FUNCTION_MISSING','TEST_INSTALLER_PARSE_ERROR','UNCLOSED_STREAMS_RECORDED','WRITE_MASKED_FAILURE',
        'DIAGNOSTICS_CONFIG_WRITE_UNVERIFIED','DIAGNOSTICS_GUEST_RECEIPT_INVALID','DIAGNOSTICS_GUEST_RECEIPT_STALE',
        'DIAGNOSTICS_FIXTURE_ORDER_FAILED','DIAGNOSTICS_NATIVE_SYNTAX_FAILED','DIAGNOSTICS_ARCHIVE_FIXTURE_FAILED',
        'DIAGNOSTICS_ARCHIVE_FIXTURE_TIMEOUT','DIAGNOSTICS_DEADLINE_READINESS_FAILED','DIAGNOSTICS_FIXTURE_IDENTITY_FAILED',
        'DIAGNOSTICS_WORKER_DEADLINE_FAILED','DIAGNOSTICS_TEST_DESCENDANT_RETAINED','DIAGNOSTICS_TEST_PIPE_UNVERIFIED',
        'SYNTHETIC_WORKER_START_FAILED','SYNTHETIC_CHILD_IDENTITY_MISMATCH','SYNTHETIC_WORKER_STOP_TIMEOUT',
        'SYNTHETIC_DESCENDANT_NOT_TERMINATED','ASSERTION','METHOD','ACCESS','IO','ARGUMENT','OTHER'
    )){return $Value}
    return 'REDACTED'
}
function Start-DxFixture([string]$Suite){
    $script:dxSuite=$Suite
    $script:dxPhase='PARSE'
    $script:dxPrimary=$null;$script:dxCleanup=$false
    $script:dxComparison=$null
}
function Assert-Equal([string]$Id,$Actual,$Expected,[int]$Line=$MyInvocation.ScriptLineNumber){
    # Transaction adapters can turn an inner assertion into a status. The
    # next assertion must surface the original comparison even on status match.
    if($null -ne $script:dxComparison){throw 'DX_ASSERTION_FAILED'}
    if($Actual -cne $Expected){
        $script:dxComparison=@($Id,$Line,(ConvertTo-DxToken $Expected),(ConvertTo-DxToken $Actual))
        throw 'DX_ASSERTION_FAILED'
    }
}
function Assert-DxRefusal([string]$Id,[scriptblock]$Run,[string]$Reason){
    $seen=$null
    try{& $Run}catch{$seen=$_.Exception.Message}
    Assert-Equal $Id $seen $Reason $MyInvocation.ScriptLineNumber
}
function Save-DxFailure($Record){
    # Called before finally and again at the outer boundary. A rethrow must
    # not manufacture a cleanup fault or overwrite the initial assertion.
    if($script:dxCleanup -or [object]::ReferenceEquals($script:dxPrimary,$Record.Exception)){return}
    $role=if($null -eq $script:dxPrimary){'FIRST'}else{'CLEANUP'}
    $source=[IO.Path]::GetFileName($Record.InvocationInfo.ScriptName)
    $line=[int]$Record.InvocationInfo.ScriptLineNumber
    $case='CALL';$expected='NONE';$actual='NONE'
    $reason=ConvertTo-DxToken $Record.Exception.Message
    if($role -ceq 'FIRST' -and $null -ne $script:dxComparison){
        $case,$line,$expected,$actual=$script:dxComparison
        $source=$script:dxSuite
        $reason='ASSERTION'
    }elseif($reason -ceq 'REDACTED'){
        $reason=if($Record.Exception -is [Management.Automation.MethodInvocationException]){'METHOD'}
          elseif($Record.Exception -is [UnauthorizedAccessException]){'ACCESS'}
          elseif($Record.Exception -is [IO.IOException]){'IO'}
          elseif($Record.Exception -is [ArgumentException]){'ARGUMENT'}else{'OTHER'}
    }
    if($source -cnotin @($script:dxSuite,'DiagnosticsMigration.ps1','ManagedUpdate.ps1','resolve-pob-ci.ps1','Test-DxFailureReport.ps1')){$source='UNKNOWN'}
    if($role -ceq 'FIRST'){$script:dxPrimary=$Record.Exception}else{$script:dxCleanup=$true}
    [Console]::Out.WriteLine((@('DX_FAILURE_V1',$role,$script:dxSuite,$script:dxPhase,$case,$source,$line,$reason,$expected,$actual) -join ' '))
}
function Read-DxFailure([string]$Text){
    $details=[ordered]@{suite='UNKNOWN';diagnostic='UNAVAILABLE'}
    $ends=[regex]::Matches($Text,'(?m)^DX_FAILED_SUITE ([^\r\n]*)\r?$')
    $suites=@('Test-ManagedPoBLauncher.ps1','Test-PobCiDiagnostics.ps1')
    if($ends.Count -ne 1 -or $ends[0].Groups[1].Value -cnotin $suites){return $details}
    $details.suite=$ends[0].Groups[1].Value
    $rows=[regex]::Matches($Text,'(?m)^DX_FAILURE_V1[^\r\n]*\r?$')
    if($rows.Count -notin @(1,2)){return $details}
    $safe=[ordered]@{suite=$details.suite;diagnostic='OBSERVED'}
    $phases=@('PARSE','PROFILE','DRAIN','SUCCESS','STOPPED','BUSY','DRAIN_TIMEOUT','TEST_FAILURE','START_FAILURE',
        'START_TIMEOUT','PROTECTED_CHANGE','WRONG_TARGET','DESCENDANTS','TEST_FAIL','GUEST_FAIL','TEST_TIMEOUT',
        'PROTECTED','CAS','FILES','CONFIG','READ','MODIFY','ARCHIVE','LF','CRLF','BINARY','RECEIPT','NOSTART','DEADLINE','REPORT')
    for($i=0;$i -lt $rows.Count;$i++){
        if($rows[$i].Length -gt 320 -or $rows[$i].Index -ge $ends[0].Index){return $details}
        $f=$rows[$i].Value.TrimEnd().Split(' ')
        if($f.Count -ne 10 -or $f[1] -cne @('FIRST','CLEANUP')[$i] -or $f[2] -cne $details.suite -or
           $f[3] -cnotin $phases -or $f[4] -cnotmatch '^(CALL|[MD][0-9]{3})$' -or
           $f[5] -cnotin @($details.suite,'DiagnosticsMigration.ps1','ManagedUpdate.ps1','resolve-pob-ci.ps1','Test-DxFailureReport.ps1','UNKNOWN') -or
           $f[6] -cnotmatch '^[0-9]{1,5}$'){return $details}
        foreach($v in $f[7..9]){
            if($v -cnotmatch '^[0-9]{1,4}$' -and (ConvertTo-DxToken $v) -cne $v){return $details}
        }
        $safe[$f[1]]=[ordered]@{phase=$f[3];caseId=$f[4];source=$f[5];line=[int]$f[6];reason=$f[7];expected=$f[8];actual=$f[9]}
    }
    return $safe
}
