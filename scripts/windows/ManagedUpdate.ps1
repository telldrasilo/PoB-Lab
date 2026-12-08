# SPDX-License-Identifier: GPL-3.0-only
# Local transaction core; adapters are internal launcher functions, never RPC.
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
