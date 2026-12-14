<#
.SYNOPSIS
  Prepare and qualify the fixed PoE2 Windows research runtime, never deploy it.
.DESCRIPTION
  Use only an explicitly approved disposable Windows x64 checkout/environment
  with Node 22.13+, Git, tar and an existing x64 MSVC Developer PowerShell.
  No owner mounts or credentials. Prepare downloads only existing fixed pins;
  Qualify requires external network isolation and does not change networking.
  HostedPublic is a distinct, fixed 1.0 public-data CI scope on a disposable
  GitHub-hosted runner; it never asserts the disconnected qualification.
  Run each phase in a dedicated powershell.exe process, not dot-sourced.
#>
[CmdletBinding(DefaultParameterSetName='Offline')]
param(
  [Parameter(Mandatory=$true)][ValidateSet('Prepare','Qualify')][string]$Phase,
  [Parameter(Mandatory=$true)][ValidatePattern('^[0-9a-f]{40}$')][string]$ExpectedRevision,
  [Parameter(Mandatory=$true,ParameterSetName='Offline')][switch]$IsolatedEnvironmentConfirmed,
  [Parameter(Mandatory=$true,ParameterSetName='HostedPublic')][switch]$HostedPublic,
  [switch]$Migration10,
  [ValidateSet('all','early','late')][string]$Shard='all'
)
$ErrorActionPreference='Stop'
if($MyInvocation.InvocationName -eq '.' -or (-not $HostedPublic -and -not $IsolatedEnvironmentConfirmed)){throw 'POB2_WIN_ISOLATION_REQUIRED'}
if($Shard -ne 'all' -and (-not $HostedPublic -or -not $Migration10)){throw 'POB2_WIN_SHARD_HOSTED_ONLY'}
if(-not [Environment]::Is64BitProcess -or $env:OS -ne 'Windows_NT'){throw 'POB2_WIN_X64_REQUIRED'}
$root=Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
# These CI facts prevent accidental use of the hosted-only entry; they are
# not a sandbox or authorization to run it with owner data.
if($HostedPublic){
    if(-not $Migration10 -or $env:GITHUB_ACTIONS -cne 'true' -or
       $env:RUNNER_ENVIRONMENT -cne 'github-hosted' -or
       $env:GITHUB_REPOSITORY -cne 'telldrasilo/PoB-Lab' -or
       -not $env:GITHUB_WORKSPACE -or
       [IO.Path]::GetFullPath($root).TrimEnd('\') -ine [IO.Path]::GetFullPath($env:GITHUB_WORKSPACE).TrimEnd('\')){
        throw 'POB2_WIN_HOSTED_PUBLIC_REQUIRED'
    }
}
$git=(Get-Command git.exe -CommandType Application | Select-Object -First 1).Source
$node=(Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
$tar=(Get-Command tar.exe -CommandType Application | Select-Object -First 1).Source
function Invoke-Checked([string]$Exe,[string[]]$Arguments){
    & $Exe @Arguments
    if($LASTEXITCODE -ne 0){throw 'POB2_WIN_COMMAND_FAILED'}
}
function Assert-OrdinaryDirectory([string]$Path){
    $item=Get-Item -LiteralPath $Path -Force
    if(-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)){
        throw 'POB2_WIN_SOURCE_MISMATCH'
    }
}
function Assert-CleanHead([string]$Path,[string]$Revision){
    Assert-OrdinaryDirectory $Path
    $head=(& $git -C $Path rev-parse HEAD)
    if($LASTEXITCODE -ne 0 -or $head -cne $Revision){throw 'POB2_WIN_SOURCE_MISMATCH'}
    $dirty=@(& $git -C $Path status --porcelain)
    if($LASTEXITCODE -ne 0 -or $dirty.Count -ne 0){throw 'POB2_WIN_SOURCE_MISMATCH'}
}
Assert-CleanHead $root $ExpectedRevision
# Fixed existing research pins; tested against the existing receipt constants.
$pins=@(
    @{ Name='pob'; Url='https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2.git'; Sha='7d6f530cbdab20389ff8bc6ba97a37ac27f74e41' },
    @{ Name='jit'; Url='https://github.com/LuaJIT/LuaJIT.git'; Sha='2460b3ff93a1c955de3d62cfc825de7d68dc272e' },
    @{ Name='utf'; Url='https://github.com/starwing/luautf8.git'; Sha='1bb70d45208d4033dcc75efee968be70534dd3ab' }
)
$workspaceName='workspace\poe2-win-qualification'
$entry='run-public-windows.mjs'
if($Migration10){
    $pins[0].Sha='9a094f80853e72e5ca4a71530363dd5ea478dcb0'
    $workspaceName='workspace\poe2-win-migration-1_0'
    $entry='migration-1_0-windows.mjs'
}
$work=Join-Path (Join-Path $root $workspaceName) $ExpectedRevision
$sources=Join-Path $work 'sources'
if($Phase -eq 'Prepare'){
    if(Test-Path -LiteralPath $work){throw 'POB2_WIN_WORK_EXISTS'}
    New-Item -ItemType Directory -Path $sources | Out-Null
    $env:GIT_CONFIG_NOSYSTEM='1'
    $env:GIT_TERMINAL_PROMPT='0'
    foreach($pin in $pins){
        $dest=Join-Path $sources $pin.Name
        Invoke-Checked $git @('init','-q',$dest)
        Invoke-Checked $git @('-C',$dest,'-c','credential.helper=','-c','core.hooksPath=/dev/null','fetch','-q','--depth=1',$pin.Url,$pin.Sha)
        Invoke-Checked $git @('-C',$dest,'-c','core.autocrlf=false','-c','core.hooksPath=/dev/null','checkout','-q','--detach','FETCH_HEAD')
        Assert-CleanHead $dest $pin.Sha
    }
    if($HostedPublic){
        $dest=Join-Path $work 'pob'
        $knight='76a451c47424c483ed5efb1e90d8ce1db524119a'
        Invoke-Checked $git @('init','-q',$dest)
        Invoke-Checked $git @('-C',$dest,'-c','credential.helper=','-c','core.hooksPath=/dev/null','fetch','-q','--depth=1',$pins[0].Url,$knight)
        Invoke-Checked $git @('-C',$dest,'read-tree',$knight)
    }
    Write-Output 'POB2_WIN_FIXED_SOURCES_READY; calculations=NOT_RUN'
    return
}
# External isolation is the real boundary; refuse an observed active
# non-loopback adapter as an additional check, never disable host networking.
if(-not $HostedPublic){
    $active=@([Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() |
        Where-Object {$_.OperationalStatus -eq 'Up' -and $_.NetworkInterfaceType -ne 'Loopback'})
    if($active.Count -ne 0){throw 'POB2_WIN_NETWORK_PRESENT'}
}
Assert-OrdinaryDirectory $work
Assert-OrdinaryDirectory $sources
foreach($pin in $pins){Assert-CleanHead (Join-Path $sources $pin.Name) $pin.Sha}
if($env:VSCMD_ARG_TGT_ARCH -notin @('x64','amd64')){throw 'POB2_WIN_MSVC_X64_REQUIRED'}
$cl=(Get-Command cl.exe -CommandType Application | Select-Object -First 1).Source
$null=Get-Command link.exe -CommandType Application
# Reuse existing Job Object supervisor; dedicated process exits on error.
# This controls process lifetime, NOT network or filesystem sandboxing.
Add-Type -Path (Join-Path $root 'scripts\windows\PoBWorkerJob.cs')
[PoBLab.WorkerJob]::AttachCurrentWorker()
if(-not [PoBLab.WorkerJob]::Contains($PID)){throw 'POB2_WIN_JOB_REQUIRED'}
$build=Join-Path $work 'build'
$template=Join-Path $work 'template'
$native=Join-Path $work 'native'
foreach($dir in @($build,$template,$native)){
    if(Test-Path -LiteralPath $dir){throw 'POB2_WIN_WORK_EXISTS'}
}
New-Item -ItemType Directory -Path $build,$template,$native | Out-Null
# Archive from the verified Git object, not a modified working tree.
function Expand-Pinned([hashtable]$Pin,[string]$Destination){
    $archive=Join-Path $build ($Pin.Name+'.tar')
    # git archive applies checkout EOL conversion for text=auto; retain exact blobs.
    Invoke-Checked $git @('-C',(Join-Path $sources $Pin.Name),'-c','core.autocrlf=false','-c','core.eol=lf','archive','--format=tar',('--output='+$archive),$Pin.Sha)
    Invoke-Checked $tar @('-xf',$archive,'-C',$Destination)
}
$jitBuild=Join-Path $build 'jit'
$utfBuild=Join-Path $build 'utf'
New-Item -ItemType Directory -Path $jitBuild,$utfBuild | Out-Null
Expand-Pinned $pins[0] $template
# Fail before compiling if the fixed migration source bytes differ.
if($Migration10){Invoke-Checked $node @((Join-Path $PSScriptRoot 'migration-1_0-evidence.mjs'),'source',$template,$pins[0].Sha)}
Expand-Pinned $pins[1] $jitBuild
Expand-Pinned $pins[2] $utfBuild
$jitSrc=Join-Path $jitBuild 'src'
Push-Location $jitSrc
try { Invoke-Checked $env:ComSpec @('/d','/c','msvcbuild.bat') }
finally { Pop-Location }
foreach($name in @('luajit.exe','lua51.dll','lua51.lib')){
    $path=Join-Path $jitSrc $name
    if(-not (Test-Path -LiteralPath $path -PathType Leaf) -or (Get-Item -LiteralPath $path).Length -eq 0){
        throw 'POB2_WIN_RUNTIME_BUILD_FAILED'
    }
}
# lutf8lib.c defines LUA_LIB. Do NOT define LUA_BUILD_AS_DLL for the
# external module; link matching LuaJIT import library and explicitly
# export luaopen_utf8 under MSVC. No bundled GUI DLL fallback.
Push-Location $utfBuild
try {
    Invoke-Checked $cl @('/nologo','/O2','/MD','/LD',('/I'+$jitSrc),
        'lutf8lib.c',(Join-Path $jitSrc 'lua51.lib'),'/link','/EXPORT:luaopen_utf8',
        ('/OUT:'+(Join-Path $native 'lua-utf8.dll')))
} finally { Pop-Location }
foreach($name in @('luajit.exe','lua51.dll')){
    Copy-Item -LiteralPath (Join-Path $jitSrc $name) -Destination (Join-Path $native $name)
}
if(-not (Test-Path -LiteralPath (Join-Path $native 'lua-utf8.dll') -PathType Leaf)){
    throw 'POB2_WIN_RUNTIME_BUILD_FAILED'
}
# Fixed child entry; proof requires real Windows native observations.
$env:POB2_WIN_QUALIFICATION=$ExpectedRevision
try {
    $arguments=@((Join-Path $PSScriptRoot $entry),$ExpectedRevision)
    if($HostedPublic){$arguments+='--hosted-public'}
    if($Shard -ne 'late'){Invoke-Checked $node $arguments}
    if($HostedPublic){
        Invoke-Checked $node @((Join-Path $PSScriptRoot 'knight-qualification.mjs'),$work,$ExpectedRevision,$Shard)
    }
} finally { Remove-Item Env:\POB2_WIN_QUALIFICATION -ErrorAction SilentlyContinue }
