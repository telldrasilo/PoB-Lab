<#
.SYNOPSIS
  List saved PoB XML builds or capture a LOCAL read-only headless baseline.
.DESCRIPTION
  Without -BuildPath, lists likely saved XML locations without opening builds.
  With -BuildPath, loads the selected XML in an isolated headless Lua process,
  computes a numerical baseline and writes only a metadata/stats report to
  ignored workspace/parity. Does NOT edit the XML or automatically approve PoB.
.EXAMPLE
  powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\scripts\capture-parity.ps1
.EXAMPLE
  powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\scripts\capture-parity.ps1 -BuildPath 'C:\Users\user\Documents\Path of Building\Builds\Example.xml'
#>
[CmdletBinding()]
param(
  [string]$BuildPath = '',
  [string]$SearchRoot = '',
  [switch]$Experiments,
  [switch]$Inventory,
  [switch]$GemTrials
)

$ErrorActionPreference = 'Stop'
if (([int][bool]$Experiments + [int][bool]$Inventory + [int][bool]$GemTrials) -gt 1) {
  throw 'Choose exactly one optional mode: -Experiments, -Inventory, or -GemTrials'
}
$project = Split-Path -Parent $PSScriptRoot

if (($Experiments -or $Inventory -or $GemTrials) -and [string]::IsNullOrWhiteSpace($BuildPath)) {
  throw 'Optional experiment/inventory modes require an explicit -BuildPath; no build is selected automatically'
}

if ([string]::IsNullOrWhiteSpace($BuildPath)) {
  $candidateRoots = New-Object System.Collections.Generic.List[string]
  if ($SearchRoot) {
    $candidateRoots.Add($SearchRoot)
  } else {
    $documents = [Environment]::GetFolderPath('MyDocuments')
    if ($documents) {
      $candidateRoots.Add((Join-Path $documents 'Path of Building\Builds'))
      $candidateRoots.Add((Join-Path $documents 'Path of Building Community\Builds'))
    }
    if ($env:USERPROFILE) {
      $candidateRoots.Add((Join-Path $env:USERPROFILE 'Documents\Path of Building\Builds'))
    }
    if ($env:OneDrive) {
      $candidateRoots.Add((Join-Path $env:OneDrive 'Documents\Path of Building\Builds'))
    }
  }
  $found = @()
  foreach ($dir in ($candidateRoots | Select-Object -Unique)) {
    if (-not (Test-Path -LiteralPath $dir -PathType Container)) { continue }
    $found += @(Get-ChildItem -LiteralPath $dir -Filter '*.xml' -File -Recurse -ErrorAction Stop |
      Where-Object { ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0 })
  }
  $results = @($found | Sort-Object FullName -Unique | Sort-Object LastWriteTime -Descending | Select-Object -First 30)
  Write-Host '=== Saved Path of Building XML files (names only; no build opened) ==='
  if ($results.Count -eq 0) {
    Write-Host 'No XML found in the standard Documents locations.'
    Write-Host 'Pass -SearchRoot <your PoB Builds directory> or -BuildPath <full XML path>.'
  } else {
    foreach ($file in $results) {
      Write-Host ("{0:yyyy-MM-dd HH:mm} | {1} | {2}" -f $file.LastWriteTime, $file.Length, $file.FullName)
    }
  }
  Write-Host 'To capture one baseline, rerun with -BuildPath "<exact path>.xml".'
  return
}

$resolved = Resolve-Path -LiteralPath $BuildPath -ErrorAction Stop
$source = $resolved.ProviderPath
$fileInfo = Get-Item -LiteralPath $source -ErrorAction Stop
if (-not ($fileInfo -is [System.IO.FileInfo]) -or
    ($fileInfo.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0 -or
    $fileInfo.Extension.ToLowerInvariant() -ne '.xml' -or
    $fileInfo.Length -gt 5MB) {
  throw 'BuildPath must be a regular non-reparse XML file under 5 MiB'
}

$vendor = Join-Path $project 'vendor'
$engine = Join-Path $vendor 'PathOfBuilding'
$upstream = Join-Path $vendor 'pob-mcp'
$luaCli = Join-Path $vendor 'lua-cli\luajit.exe'
$engineSrc = Join-Path $engine 'src'
$compat = Join-Path $project 'scripts\lua\headless-compat.lua'
$script = Join-Path $project $(if ($Experiments) {'scripts\run-experiments.mjs'} elseif ($Inventory) {'scripts\inspect-inventory.mjs'} elseif ($GemTrials) {'scripts\measure-gem-trials.mjs'} else {'scripts\capture-parity.mjs'})
$lock = Get-Content -LiteralPath (Join-Path $project 'docs\UPSTREAM_LOCK.json') -Encoding UTF8 -Raw | ConvertFrom-Json

foreach ($needed in @($luaCli,$compat,$script,
  (Join-Path $engineSrc 'HeadlessWrapper.lua'),
  (Join-Path $upstream 'build\pobLuaBridge.js'))) {
  if (-not (Test-Path -LiteralPath $needed -PathType Leaf)) {
    throw "Missing required local component: $needed"
  }
}

$shaEngine = (& git -C $engine rev-parse HEAD).Trim()
if ($LASTEXITCODE -ne 0 -or $shaEngine -ne $lock.pob_engine.commit) { throw 'Unpinned PoB engine: stop' }
$shaMcp = (& git -C $upstream rev-parse HEAD).Trim()
if ($LASTEXITCODE -ne 0 -or $shaMcp -ne $lock.pob_mcp.commit) { throw 'Unpinned pob-mcp: stop' }
$luaStamp = (Get-Content -LiteralPath (Join-Path $vendor 'lua-cli\source-commit.txt') -Raw).Trim()
if ($luaStamp -ne $lock.luajit.commit) { throw 'Unpinned LuaJIT CLI: stop' }

# Process-local environment and scratch directory; nothing changes in Windows
# permanent PATH, the user's PoB installation, or their original Builds folder.
$scratch = Join-Path ([System.IO.Path]::GetTempPath()) (
  'poblab-real-parity-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $scratch -Force | Out-Null
$parityRoot = Join-Path $project $(if ($Experiments) {'workspace\experiments'} elseif ($Inventory) {'workspace\inventory'} elseif ($GemTrials) {'workspace\gem-trials'} else {'workspace\parity'})
New-Item -ItemType Directory -Path $parityRoot -Force | Out-Null
$output = Join-Path $parityRoot (
  $(if ($Experiments) {'experiments-'} elseif ($Inventory) {'inventory-'} elseif ($GemTrials) {'gem-trials-'} else {'baseline-'}) + [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssfffZ') +
  '-' + [guid]::NewGuid().ToString('N').Substring(0,8) + '.json')

$env:POB_PATH = $engineSrc
$env:POB_CMD = $luaCli
$env:POBLAB_UPSTREAM_ROOT = $upstream
$env:POE_TRADE_ENABLED = 'false'
$env:POB_LUA_ENABLED = 'true'
$env:POB_TIMEOUT_MS = '90000'
$env:POB_DIRECTORY = $scratch
$env:LUA_INIT = '@' + $compat
$env:Path = "$(Split-Path -Parent $luaCli);$(Join-Path $engine 'runtime');$env:Path"
Remove-Item Env:\POB_ARGS -ErrorAction SilentlyContinue
Remove-Item Env:\POE_SESSION_ID -ErrorAction SilentlyContinue

try {
  Write-Host $(if ($Experiments) {'=== Isolated PoB one-variable experiments ==='} elseif ($Inventory) {'=== Structured read-only PoB build audit ==='} elseif ($GemTrials) {'=== Independent gem-level and quality measurements ==='} else {'=== Read-only PoB real-build baseline ==='})
  Write-Host "Build selected: $($fileInfo.Name)"
  Write-Host $(if ($Experiments) {'Testing independent disposable build copies using pinned PoB...'} elseif ($Inventory) {'Reading tree, gems, equipped slots and candidate evidence using pinned PoB...'} elseif ($GemTrials) {'Measuring observed gem hypotheses in new headless sessions; no user XML will be saved...'} else {'Calculating headless statistics using pinned PoB...'})
  Push-Location $upstream
  try {
    & node.exe $script $source $output
    if ($LASTEXITCODE -ne 0) { throw "LOCAL_HEADLESS_RUN_FAILED (exit $LASTEXITCODE)" }
  } finally { Pop-Location }
} finally {
  Remove-Item -LiteralPath $scratch -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host 'This report is local-only (workspace/ is ignored by Git).'
Write-Host $(if ($Experiments) {'Experiments are technical tests, not build recommendations. GUI parity for variants remains unverified.'} elseif ($Inventory) {'Inventory candidates are hypotheses only. Do not share private report (it includes item raw mod text).'} elseif ($GemTrials) {'Gem trial deltas are technical only: CWDT/trigger-link functionality and upgrade feasibility require separate checks.'} else {'GUI parity is still unverified. Match the same saved XML, skill/part, spec, item set and enemy configuration in desktop Path of Building.'})
