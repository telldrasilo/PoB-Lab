#requires -Version 5.1
# Dedicated contained test worker only. No caller executable, argv or root.
[CmdletBinding()]
param([Parameter(Mandatory)][ValidateSet('SourceCheck','Unit','NativeChecks','StreamCheck','StreamLeaf','DeadlineFixture','FixtureTree','FixtureLeaf')][string]$Kind)
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
if([Environment]::OSVersion.Platform -ne [PlatformID]::Win32NT){throw 'DIAGNOSTICS_WINDOWS_REQUIRED'}
if($Kind -ceq 'StreamLeaf'){
    # Only the leaf emits these three lines. Use both output APIs used by
    # the real fixtures and prove stderr is distinct from stdout.
    Write-Host 'POB_DX_HOST_LINE'
    [Console]::Error.WriteLine('POB_DX_ERROR_LINE')
    [Console]::Out.WriteLine('POB_DX_OUTPUT_LINE')
    exit 0
}
if($Kind -ceq 'FixtureLeaf'){[Threading.Thread]::Sleep(15000);[Environment]::Exit(0)}
$root=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$ps=Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$node=(Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
Add-Type -Path (Join-Path $PSScriptRoot 'PoBWorkerJob.cs')
[PoBLab.WorkerJob]::AttachCurrentWorker()
$clock=[Diagnostics.Stopwatch]::StartNew()
$limit=switch -CaseSensitive ($Kind){'SourceCheck'{120};'Unit'{300};'NativeChecks'{180};'StreamCheck'{15};'DeadlineFixture'{5};'FixtureTree'{10};default{throw 'DIAGNOSTICS_WORKER_KIND'}}
function Start-FixedTest([string]$Exe,[string[]]$Arguments){
    foreach($arg in $Arguments){if($arg -match '["\x00-\x1f]' -or $arg.EndsWith('\')){throw 'DIAGNOSTICS_WORKER_ARGUMENT'}}
    $start=[Diagnostics.ProcessStartInfo]::new()
    $start.FileName=$Exe;$start.Arguments=(@($Arguments | ForEach-Object {'"'+$_+'"'}) -join ' ')
    $start.UseShellExecute=$false;$start.CreateNoWindow=$true;$start.WorkingDirectory=$root
    # CreateNoWindow does not guarantee inheritance of the installer's
    # redirected handles. Use explicit pipes within the same non-breakaway Job.
    $start.RedirectStandardInput=$true
    $start.RedirectStandardOutput=$true
    $start.RedirectStandardError=$true
    $child=[Diagnostics.Process]::Start($start)
    if($null -eq $child -or -not [PoBLab.WorkerJob]::Contains($child.Id)){throw 'DIAGNOSTICS_TEST_MEMBERSHIP_FAILED'}
    $child.StandardInput.Close()
    return $child
}
function Wait-FixedTest($Child){
    # Forward bytes as they arrive. The nested deadline fixture must publish
    # readiness while it is still alive. The installer owns both byte caps.
    $stdout=[Console]::OpenStandardOutput()
    $stderr=[Console]::OpenStandardError()
    if([object]::ReferenceEquals($stdout,[IO.Stream]::Null) -or
       [object]::ReferenceEquals($stderr,[IO.Stream]::Null)){throw 'DIAGNOSTICS_TEST_OUTPUT_UNAVAILABLE'}
    $a=$Child.StandardOutput.BaseStream.CopyToAsync($stdout)
    $b=$Child.StandardError.BaseStream.CopyToAsync($stderr)
    while($true){
        if($clock.Elapsed.TotalSeconds -ge $limit){[Environment]::Exit(124)}
        if($a.IsFaulted -or $b.IsFaulted -or $a.IsCanceled -or $b.IsCanceled){throw 'DIAGNOSTICS_TEST_PIPE_UNVERIFIED'}
        if($Child.HasExited -and $a.Status -eq [Threading.Tasks.TaskStatus]::RanToCompletion -and
           $b.Status -eq [Threading.Tasks.TaskStatus]::RanToCompletion){break}
        [Threading.Thread]::Sleep(20)
    }
    # Only a closed pair may precede a suite or scope marker. On faults the
    # outer handler exits 125 without waiting on a possibly blocked pipe.
    $code=$Child.ExitCode
    $Child.Dispose()
    return $code
}
function Exit-FixedTest([int]$Code){
    [Console]::Out.WriteLine('POB_CI_DIAGNOSTICS_TEST_SCOPE_CLOSING '+$Code)
    [Console]::Out.Flush()
    [Environment]::Exit($Code)
}
try{
    if($Kind -ceq 'StreamCheck'){
        $child=Start-FixedTest $ps @('-NoProfile','-ExecutionPolicy','RemoteSigned','-File',$PSCommandPath,'-Kind','StreamLeaf')
        Exit-FixedTest (Wait-FixedTest $child)
    }
    if($Kind -ceq 'SourceCheck'){
        $child=Start-FixedTest $node @('--check','scripts/ci/check-pob-ci-diagnostics.mjs')
        $code=Wait-FixedTest $child
        if($code -ne 0){Exit-FixedTest $code}
        $child=Start-FixedTest $node @('scripts/check-source.mjs')
        Exit-FixedTest (Wait-FixedTest $child)
    }
    if($Kind -ceq 'Unit'){
        $tests=@(foreach($directory in @('tests','research/poe2')){
            Get-ChildItem -LiteralPath (Join-Path $root $directory) -Filter '*.test.mjs' -File | Sort-Object Name | ForEach-Object {$directory+'/'+$_.Name}
        })
        if($tests.Count -eq 0){throw 'DIAGNOSTICS_TESTS_MISSING'}
        $child=Start-FixedTest $node (@('--test','--test-reporter=tap')+$tests)
        Exit-FixedTest (Wait-FixedTest $child)
    }
    if($Kind -ceq 'NativeChecks'){
        foreach($name in @('Test-ManagedPoBLauncher.ps1','Test-PobCiDiagnostics.ps1')){
            $child=Start-FixedTest $ps @('-NoProfile','-ExecutionPolicy','RemoteSigned','-File',(Join-Path $PSScriptRoot $name))
            $code=Wait-FixedTest $child
            if($code -ne 0){
                [Console]::Out.WriteLine('DX_FAILED_SUITE '+$name)
                Exit-FixedTest $code
            }
        }
        Exit-FixedTest 0
    }
    if($Kind -ceq 'DeadlineFixture'){
        $child=Start-FixedTest $ps @('-NoProfile','-ExecutionPolicy','RemoteSigned','-File',$PSCommandPath,'-Kind','FixtureTree')
        $null=Wait-FixedTest $child
        throw 'DIAGNOSTICS_DEADLINE_FIXTURE_UNVERIFIED'
    }
    if($Kind -ceq 'FixtureTree'){
        $child=Start-FixedTest $ps @('-NoProfile','-ExecutionPolicy','RemoteSigned','-File',$PSCommandPath,'-Kind','FixtureLeaf')
        $me=[Diagnostics.Process]::GetCurrentProcess()
        try{
            [Console]::Out.WriteLine((@{pid=$me.Id;ticks=$me.StartTime.ToUniversalTime().Ticks.ToString();childPid=$child.Id;childTicks=$child.StartTime.ToUniversalTime().Ticks.ToString()} | ConvertTo-Json -Compress))
            [Console]::Out.Flush()
        }finally{$me.Dispose()}
        [Environment]::Exit((Wait-FixedTest $child))
    }
}catch{
    [Console]::Error.WriteLine('DIAGNOSTICS_TEST_WORKER_FAILED')
    [Environment]::Exit(125)
}
