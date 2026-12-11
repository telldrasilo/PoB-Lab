# SPDX-License-Identifier: GPL-3.0-only
# Local transaction core; adapters are internal launcher functions, never RPC.
function Get-PobPoE2Profile($Record) {
    $property=$Record.PSObject.Properties['poe2Imports']
    # Records written by the previous controller describe the PoE1 profile.
    if($null -eq $property){return $false}
    if($property.Value -isnot [bool]){throw 'WORKER_PROFILE_REVIEW'}
    return $property.Value
}
function Resolve-PobRequestedProfile([bool]$Requested,$Record) {
    if($null -eq $Record){return $Requested}
    $active=Get-PobPoE2Profile $Record
    # A different opt-in requires an explicit stopped transition. Ordinary
    # Start/Restart/Update keeps an already enabled profile, including rollback.
    if($Requested -and -not $active){throw 'WORKER_PROFILE_MISMATCH'}
    return $active
}
function Wait-PobRpcDrain(
    [scriptblock]$Observe,
    [bool]$PoE2Imports,
    [scriptblock]$Now={ [double][Diagnostics.Stopwatch]::GetTimestamp()/[Diagnostics.Stopwatch]::Frequency },
    [scriptblock]$Pause={ Start-Sleep -Milliseconds 250 }
) {
    # The opt-in transport has fixed bounds: body 15s + VM 120s + probe 15s
    # + inspection 240s + close grace 5s = 395s. Reserve 25s for local work.
    # No request, config file or RPC can supply a timeout or cancel a scope.
    $limit=if($PoE2Imports){420}else{60}
    $started=& $Now
    while($true){
        $elapsed=(& $Now)-$started
        if([double]::IsNaN($elapsed) -or [double]::IsInfinity($elapsed) -or $elapsed -lt 0){throw 'RPC_DRAIN_CLOCK_UNVERIFIED'}
        if($elapsed -ge $limit){throw 'RPC_DRAIN_TIMEOUT'}
        $h=& $Observe
        if($null -eq $h -or $h.admission -cnotin @('OPEN','CLOSED') -or
           ($h.activeRpc -isnot [int] -and $h.activeRpc -isnot [long]) -or $h.activeRpc -lt 0 -or $h.activeRpc -gt 8){throw 'POB_MAINTENANCE_UNVERIFIED'}
        if($h.admission -ceq 'CLOSED' -and $h.activeRpc -eq 0){return}
        & $Pause
    }
}
function Invoke-PobReviewedUpdate([string]$Target) {
    if($Target -cnotmatch '^[a-f0-9]{40}$'){throw 'APPROVED_FULL_SHA_REQUIRED'}
    $old=Get-PobRevision
    if($old -ceq $Target){Write-Host 'ALREADY_AT_APPROVED_REVISION';return}
    $r=[ordered]@{version=1;attempt_id=[guid]::NewGuid().ToString('N');previous_sha=$old;target_sha=$Target;actual_sha=$old;started_at=[DateTime]::UtcNow.ToString('o');finished_at=$null;stage='PREFLIGHT';status='IN_PROGRESS';rollback='NOT_RUN';readiness='NOT_RUN';reason=$null;tests=$null;protected_unchanged='NOT_RUN'}
    $snapshot=$null;$stopped=$false;$changed=$false;$restart=$false
    Write-PobUpdateReceipt $r
    try {
        Assert-PobUpdateCandidate $old $Target
        $restart=Test-PobWorker
        $r.stage='STOP';Write-PobUpdateReceipt $r
        Stop-PobWorker
        $stopped=$true
        $snapshot=Get-PobProtectedSnapshot
        if((Get-PobRevision) -cne $old){throw 'UPDATE_HEAD_CHANGED'}
        $r.stage='CHECKOUT';Write-PobUpdateReceipt $r
        $changed=$true
        Set-PobRevision $Target
        $r.actual_sha=Get-PobRevision
        if($r.actual_sha -cne $Target){throw 'UPDATE_HEAD_MISMATCH'}
        $r.stage='TESTS';Write-PobUpdateReceipt $r
        $r.tests=Test-PobRuntime
        if((Get-PobProtectedSnapshot) -cne $snapshot){$r.protected_unchanged='FAIL';throw 'UPDATE_PROTECTED_CHANGED'}
        $r.protected_unchanged='PASS'
        $r.stage='START';Write-PobUpdateReceipt $r
        if($restart){
            $r.readiness=Start-PobWorker
            if($r.readiness -cnotin @('LOCAL_READY','TRANSPORT_STARTED')){throw 'UPDATE_START_UNVERIFIED'}
        }else{$r.readiness='STOPPED'}
        $r.status='OFFLINE_PASS';$r.stage='COMPLETE';$r.rollback='NOT_NEEDED'
    }catch{
        $failure=$_.Exception.Message
        # Receipt is an allowlist, not raw native error output.
        $r.reason=if($failure -cmatch '^[A-Z_]{1,80}$'){$failure}else{'UPDATE_OPERATION_FAILED'}
        $r.status=if($failure -match 'TIMEOUT|UNVERIFIED|HEAD_CHANGED'){'RECOVERY_REQUIRED'}else{'FAILED'}
        if(-not $stopped -and $r.stage -ceq 'STOP'){
            if($failure -ceq 'CI_BUSY_OR_RECOVERY'){$r.status='DEFERRED'}
            else{$r.status='RECOVERY_REQUIRED'}
        }
        if($changed){
            try{
                # Never attempt a rollback across an uncertain exit, a
                # surviving worker, dirty checkout or altered private data.
                if($failure -match 'TIMEOUT|UNVERIFIED|PROTECTED_CHANGED'){throw 'UPDATE_ROLLBACK_UNSAFE'}
                Assert-PobStopped
                if((Get-PobProtectedSnapshot) -cne $snapshot){throw 'UPDATE_ROLLBACK_UNSAFE'}
                $now=Get-PobRevision
                if($now -cnotin @($Target,$old)){throw 'UPDATE_UNKNOWN_HEAD'}
                Set-PobRevision $old
                if((Get-PobRevision) -cne $old -or (Get-PobProtectedSnapshot) -cne $snapshot){throw 'UPDATE_ROLLBACK_UNSAFE'}
                $r.rollback='RESTORED';$r.actual_sha=$old
                if($restart){
                    $r.readiness=Start-PobWorker
                    if($r.readiness -cnotin @('LOCAL_READY','TRANSPORT_STARTED')){throw 'UPDATE_RESTORE_UNVERIFIED'}
                }else{$r.readiness='STOPPED'}
            }catch{$r.rollback='FAILED';$r.status='RECOVERY_REQUIRED'}
        }elseif($stopped -and $restart){
            try{
                if($null -eq $snapshot){throw 'UPDATE_SNAPSHOT_UNVERIFIED'}
                Assert-PobStopped
                if((Get-PobProtectedSnapshot) -cne $snapshot){throw 'UPDATE_PROTECTED_CHANGED'}
                if((Get-PobRevision) -cne $old){throw 'UPDATE_UNKNOWN_HEAD'}
                $r.readiness=Start-PobWorker
                if($r.readiness -cnotin @('LOCAL_READY','TRANSPORT_STARTED')){throw 'UPDATE_RESTORE_UNVERIFIED'}
            }catch{$r.status='RECOVERY_REQUIRED'}
        }
    }
    try{$r.actual_sha=Get-PobRevision}catch{$r.actual_sha=$null;$r.status='RECOVERY_REQUIRED'}
    $r.finished_at=[DateTime]::UtcNow.ToString('o')
    Write-PobUpdateReceipt $r
    Write-Host ('UPDATE '+$r.status+'; rollback='+$r.rollback+'; readiness='+$r.readiness)
}


# Stage and verify the three program files before replacing the stopped
# program. Keep the complete previous directory; do not touch runtime/state.
function Install-PobStoppedProgram([string]$Source,[string]$Program,[string[]]$Files,[scriptblock]$VerifyStage){
    $parent=Split-Path -Parent $Program
    $suffix=[guid]::NewGuid().ToString('N')
    $stage=Join-Path $parent ('PoB-Lab-Managed.stage-'+$suffix)
    $previous=Join-Path $parent ('PoB-Lab-Managed.previous-'+$suffix)
    [IO.Directory]::CreateDirectory($stage) | Out-Null
    foreach($name in $Files){
        $src=Join-Path $Source $name;$dest=Join-Path $stage $name
        [IO.File]::Copy($src,$dest,$false)
        if((Get-FileHash -LiteralPath $src -Algorithm SHA256).Hash -cne (Get-FileHash -LiteralPath $dest -Algorithm SHA256).Hash){
            throw 'PROGRAM_STAGE_MISMATCH'
        }
    }
    & $VerifyStage $stage | Out-Host
    [IO.Directory]::Move($Program,$previous)
    try{
        [IO.Directory]::Move($stage,$Program)
    }catch{
        [IO.Directory]::Move($previous,$Program)
        throw
    }
    return $previous
}
