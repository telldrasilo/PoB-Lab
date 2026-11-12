<#
.SYNOPSIS
  Read-only Windows diagnostic for the headless PoB/Lua runtime.
.DESCRIPTION
  Finds an available LuaJIT CLI and tests whether it can compile the pinned
  PoB Modules/Main.lua. Does not install software, mutate PoB, or enable a
  runtime. A successful syntax check is NOT a headless or GUI-parity pass.
#>
[CmdletBinding()]
param(
  [string]$LuaExe = ''
)
$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$engineRoot = Join-Path $project 'vendor\PathOfBuilding'
$pobSrc = Join-Path $engineRoot 'src'
$mainLua = Join-Path $pobSrc 'Modules\Main.lua'
$runtime = Join-Path $engineRoot 'runtime'
$lockFile = Join-Path $project 'docs\UPSTREAM_LOCK.json'

Write-Host '=== PoB Lab: Windows Lua compatibility preflight ==='
if (-not (Test-Path -LiteralPath $mainLua -PathType Leaf)) {
  throw "Pinned PoB source missing: $mainLua. Run prepare-upstream.ps1 first."
}
if (-not (Test-Path -LiteralPath $lockFile -PathType Leaf)) { throw 'Missing UPSTREAM_LOCK.json' }
$lock = Get-Content -LiteralPath $lockFile -Raw -Encoding UTF8 | ConvertFrom-Json
$actual = (& git -C $engineRoot rev-parse HEAD).Trim()
if ($LASTEXITCODE -ne 0) { throw 'Cannot verify PoB Git revision' }
Write-Host "Expected PoB commit: $($lock.pob_engine.commit)"
Write-Host "Installed PoB commit: $actual"
if ($actual -ne $lock.pob_engine.commit) {
  Write-Warning 'ENGINE_REVISION_MISMATCH: do not run calculations until the source pin is reconciled.'
}
$usesCompound = [bool](Select-String -LiteralPath $mainLua -Pattern '+=' -SimpleMatch -Quiet)
Write-Host "Main.lua has compound assignments: $usesCompound"
Write-Host "Bundled lua51.dll: $(Test-Path -LiteralPath (Join-Path $runtime 'lua51.dll')) (DLL is NOT a standalone command-line interpreter)"

$candidates = New-Object System.Collections.Generic.List[string]
if ($LuaExe) {
  $candidates.Add($LuaExe)
} elseif ($env:POB_CMD) {
  $candidates.Add($env:POB_CMD)
} else {
  $localCLI = Join-Path $project 'vendor\lua-cli\luajit.exe'
  if (Test-Path -LiteralPath $localCLI -PathType Leaf) { $candidates.Add($localCLI) }
  foreach ($commandName in @('luajit.exe','luajit','lua.exe')) {
    $found = Get-Command $commandName -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($found -and $found.Source) { $candidates.Add($found.Source) }
  }
}
if ($candidates.Count -eq 0) {
  Write-Host 'RESULT: NO_LUA_CLI_FOUND'
  Write-Host 'This is expected on many Windows PoB installs. Do not set POBLAB_APPROVED_ENGINE.'
  exit 0
}

$cli = $candidates[0]
$command = Get-Command $cli -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $command) {
  Write-Host "RESULT: LUA_CLI_NOT_FOUND ($cli)"
  exit 0
}
$cliPath = $command.Source
if (-not $cliPath) { $cliPath = $command.Path }
if (-not $cliPath) {
  Write-Host 'RESULT: LUA_CLI_PATH_UNRESOLVED'
  exit 0
}
Write-Host "Candidate CLI: $cliPath"

# Parsing with loadfile does not require jit.bcsave (the source of the
# prior '-b ... unknown luaJIT command' error). It does NOT run Main.lua.
$temp = Join-Path ([System.IO.Path]::GetTempPath()) (
  'poblab-lua-preflight-' + [guid]::NewGuid().ToString('N') + '.lua'
)
Set-Content -LiteralPath $temp -Encoding ASCII -Value @'
local chunk, err = loadfile(arg[1])
if not chunk then error(err) end
'@
$p = New-Object System.Diagnostics.ProcessStartInfo
$p.FileName = $cliPath
$p.Arguments = '"' + $temp + '" "' + $mainLua + '"'
$p.UseShellExecute = $false
$p.CreateNoWindow = $true
$p.RedirectStandardOutput = $true
$p.RedirectStandardError = $true
try {
  $child = [System.Diagnostics.Process]::Start($p)
  if (-not $child.WaitForExit(15000)) {
    try { $child.Kill() } catch { }
    Write-Host 'RESULT: LUA_COMPILATION_TIMEOUT'
    exit 0
  }
  $stderr = $child.StandardError.ReadToEnd()
  $stdout = $child.StandardOutput.ReadToEnd()
  if ($child.ExitCode -eq 0) {
    Write-Host 'RESULT: LUA_SYNTAX_COMPATIBLE'
    Write-Host 'Syntax parsing passed. Engine initialization and PoB GUI parity are STILL UNVERIFIED.'
  } else {
    Write-Host 'RESULT: LUA_SYNTAX_INCOMPATIBLE'
    $details = ($stderr + ' ' + $stdout).Trim()
    if ($details.Length -gt 500) { $details = $details.Substring(0,500) }
    if ($details) { Write-Host "Diagnostic: $details" }
    Write-Host 'Do not set POBLAB_APPROVED_ENGINE.'
  }
} catch {
  Write-Host 'RESULT: LUA_CLI_EXECUTION_FAILED'
  Write-Host 'Candidate did not run or the process could not be started.'
} finally {
  if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp -Force }
}
