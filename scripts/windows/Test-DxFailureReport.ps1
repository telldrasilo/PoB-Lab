#requires -Version 5.1
# Synthetic streams only. Exercise the installer's exact decision functions,
# without running the entrypoint, a worker, a VM or a real private-state write.
[CmdletBinding()]
param()
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'DiagnosticsMigration.ps1')
$tokens=$null;$errors=$null
$ast=[Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'Install-PobCiDiagnostics.ps1'),[ref]$tokens,[ref]$errors)
if($errors.Count){throw 'TEST_INSTALLER_PARSE_ERROR'}
foreach($fn in @('Invoke-TestWorker','Save-TestDiagnostic','Read-TestStreams')){
    $match=@($ast.FindAll({param($node) $node -is [Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -ceq $fn},$false))
    if($match.Count -ne 1){throw 'TEST_FUNCTION_MISSING'}
    . ([scriptblock]::Create($match[0].Extent.Text))
}
$state=$PSScriptRoot;$ps='SYNTHETIC';$Action='Check';$ApprovedRevision='a'*40
$utf8=[Text.UTF8Encoding]::new($false,$true)
function Assert-Ordinary{}
function Invoke-Fixed{if($script:timeout){throw 'DIAGNOSTICS_PROCESS_TIMEOUT'};return $script:sample}
function Write-Bytes($Path,$Bytes){
    if($script:writeFault){throw 'SYNTHETIC_WRITE_FAILURE'}
    $script:private=$utf8.GetString($Bytes) | ConvertFrom-Json
}
function Test-Outcome([string]$Text,[int]$Code,[string]$Expected,[string]$Kind='NativeChecks',[string]$ErrorText=(('s'*5000)+'PRIVATE_TEXT')){
    $script:testDiagnostic=$null;$script:private=$null
    $raw=$utf8.GetBytes($Text);$err=$utf8.GetBytes($ErrorText)
    if($script:badBytes){$err[0]=255}
    $script:sample=Read-TestStreams $Code $raw $raw.Length $err $err.Length
    $seen='PASS'
    try{$null=Invoke-TestWorker $PSScriptRoot $Kind}catch{$seen=$_.Exception.Message}
    if($seen -cne $Expected){throw ('CHECK_OUTCOME_MISMATCH '+$seen)}
    if(($script:testDiagnostic | ConvertTo-Json -Depth 6 -Compress) -cmatch 'PRIVATE_TEXT'){throw 'CHECK_DISCLOSURE'}
}
$timeout=$false;$writeFault=$false;$badBytes=$false;$nl=[Environment]::NewLine
$failure='DIAGNOSTICS_TEST_FAILED';$unknown='DIAGNOSTICS_TEST_SCOPE_UNVERIFIED'
$close='POB_CI_DIAGNOSTICS_TEST_SCOPE_CLOSING '
# Replay the exact CRLF stream seen on 1593239. Worker-only output cannot
# identify the failing child assertion, even with a valid completion record.
$workerOnly="DX_FAILED_SUITE Test-PobCiDiagnostics.ps1`r`n"+$close+"1`r`n"
Test-Outcome $workerOnly 1 $failure 'NativeChecks' ''
if($testDiagnostic.stdoutChars -ne 84 -or $testDiagnostic.stderrChars -ne 0 -or
   $private.out.sha256 -cne 'd2acaf7be305d91fc572a6460dfa85acade82e538bcd5ac977efdcc9a50aed3e' -or
   $testDiagnostic.native.diagnostic -cne 'UNAVAILABLE'){throw 'PRIVATE_DIAGNOSTIC_LOST'}
$missing='DIAGNOSTICS_TEST_STREAM_UNVERIFIED'
foreach($newline in @("`n","`r`n")){
    $sentinel='POB_DX_ERROR_LINE'+$newline
    $closed=$close+'0'+$newline
    $stream='POB_DX_HOST_LINE'+$newline+'POB_DX_OUTPUT_LINE'+$newline+$closed
    Test-Outcome $stream 0 'PASS' 'StreamCheck' $sentinel
    Test-Outcome $closed 0 $missing 'StreamCheck' ''
    if($testDiagnostic.stdoutVerified -or $testDiagnostic.stderrVerified){throw 'AMBIGUOUS_FRAME_ACCEPTED'}
    Test-Outcome $stream 0 $missing 'StreamCheck' ''
    if(-not $testDiagnostic.stdoutVerified -or $testDiagnostic.stderrVerified){throw 'AMBIGUOUS_FRAME_ACCEPTED'}
    Test-Outcome $closed 0 $missing 'StreamCheck' $sentinel
    if($testDiagnostic.stdoutVerified -or -not $testDiagnostic.stderrVerified){throw 'AMBIGUOUS_FRAME_ACCEPTED'}
    Test-Outcome ($sentinel+$stream) 0 $missing 'StreamCheck' ''
    Test-Outcome $stream 0 $missing 'StreamCheck' ($sentinel+$sentinel)
    Test-Outcome ($stream+$closed) 0 $unknown 'StreamCheck' $sentinel
    Test-Outcome $stream 1 $unknown 'StreamCheck' $sentinel
}
foreach($suite in @('Test-PobCiDiagnostics.ps1','Test-ManagedPoBLauncher.ps1')){
    $id=if($suite -ceq 'Test-PobCiDiagnostics.ps1'){'D900'}else{'M900'}
    Start-DxFixture $suite
    $script:dxPhase='REPORT'
    $before=[Console]::Out;$writer=[IO.StringWriter]::new()
    try{
        [Console]::SetOut($writer)
        try{
            try{
                try{
                    try{Assert-Equal $id 'PRIVATE_TEXT' 7}catch{$converted='FAILED'}
                    Assert-Equal 'D901' $converted 'FAILED'
                }
                catch{Save-DxFailure $_;throw}
                finally{throw 'PRIVATE_TEXT'}
            }catch{Save-DxFailure $_;throw}
        }catch{Save-DxFailure $_}
    }finally{[Console]::SetOut($before);$writer.Dispose()}
    $frame=$writer.ToString()
    if($frame -cmatch 'PRIVATE_TEXT'){throw 'RAW_LABEL_EXPORTED'}
    $end='DX_FAILED_SUITE '+$suite+$nl
    $body=$frame+$end+$close+'1'+$nl
    Test-Outcome $body 1 $failure
    $native=$testDiagnostic.native
    if($native.suite -cne $suite -or $native.FIRST.caseId -cne $id -or $native.FIRST.phase -cne 'REPORT' -or
       $native.FIRST.line -le 0 -or $native.FIRST.expected -cne '7' -or $native.FIRST.actual -cne 'REDACTED' -or
       $native.CLEANUP.reason -cne 'OTHER'){throw 'FIRST_OR_CLEANUP_LOST'}
    if($private.err.tail.Length -ne 4096 -or $private.code -ne 1 -or $private.out.tail -cne $body){throw 'PRIVATE_DIAGNOSTIC_LOST'}
    foreach($bad in @(($frame+$body),($end+$body),$body.Replace('REDACTED','PRIVATE_TEXT'),($end+$close+'1'))){
        Test-Outcome $bad 1 $failure
        if($testDiagnostic.native.diagnostic -cne 'UNAVAILABLE'){throw 'AMBIGUOUS_FRAME_ACCEPTED'}
    }
    $badBytes=$true
    Test-Outcome $body 1 $unknown
    if($testDiagnostic.native.FIRST.caseId -cne $id -or $private.err.bytes -ne 5012 -or
       [Convert]::FromBase64String($private.err.base64).Length -ne 4096){throw 'PRIVATE_DIAGNOSTIC_LOST'}
    Test-Outcome ($close+'0') 0 $unknown
    $badBytes=$false
    $writeFault=$true
    Test-Outcome $body 1 $failure
    if($testDiagnostic.record -cne 'WRITE_FAILED' -or $testDiagnostic.native.FIRST.caseId -cne $id){throw 'WRITE_MASKED_FAILURE'}
    $writeFault=$false
    Test-Outcome $frame 1 $unknown
    Test-Outcome ($body+$close+'1') 1 $unknown
    Test-Outcome ($body+'trailing') 1 $unknown
    Test-Outcome $body 0 $unknown
    Test-Outcome ($frame+$end+$close+'0') 0 $unknown
}
foreach($code in @(124,125)){Test-Outcome ($close+$code) $code $unknown}
$timeout=$true
Test-Outcome ($close+'0') 0 $unknown
if($testDiagnostic.record -cne 'NO_COMPLETE_STREAMS'){throw 'UNCLOSED_STREAMS_RECORDED'}
$timeout=$false
Test-Outcome ($close+'0') 0 'PASS'
if($null -ne $testDiagnostic){throw 'PASS_HAS_FAILURE'}
Write-Host 'POB_CI_DIAGNOSTICS_REPORT_FIXTURES_OK'
