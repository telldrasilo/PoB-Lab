<#
.SYNOPSIS
  Build an official, source-pinned LuaJIT CLI using Windows MSVC.
.DESCRIPTION
  Does not alter the installed Path of Building, PATH, other servers or tunnel.
  Compiles a temporary source copy, syntax-checks PoB and installs only into
  vendor/lua-cli. Does not approve the calculation engine.
#>
[CmdletBinding()]
param([switch]$SkipPoBCheck)

$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
Set-Location $project
$vendor = Join-Path $project 'vendor'
$lock = Get-Content -Raw -Encoding UTF8 (Join-Path $project 'docs\UPSTREAM_LOCK.json') | ConvertFrom-Json
if (-not $lock.luajit -or -not $lock.luajit.url -or -not $lock.luajit.commit) {
  throw 'Missing pinned official LuaJIT revision in UPSTREAM_LOCK.json'
}
$sourceDir = Join-Path $vendor 'LuaJIT'
$runtimeDir = Join-Path $vendor 'lua-cli'
$mainLua = Join-Path $vendor 'PathOfBuilding\src\Modules\Main.lua'
New-Item -ItemType Directory -Path $vendor -Force | Out-Null
. (Join-Path $PSScriptRoot 'vendor-checkout.ps1')

$sourceArgs = @{ Directory=$sourceDir; Remote=$lock.luajit.url; Commit=$lock.luajit.commit }
$null = Ensure-PinnedCheckout @sourceArgs
$actualSha = (& git -C $sourceDir rev-parse HEAD).Trim()
if ($LASTEXITCODE -ne 0 -or $actualSha -ne $lock.luajit.commit) {
  throw 'LuaJIT checkout does not match pinned revision'
}

if (-not $SkipPoBCheck -and -not (Test-Path -LiteralPath $mainLua -PathType Leaf)) {
  throw 'Pinned PoB source missing; run prepare-upstream.ps1 first'
}

function Assert-LuaSyntax {
  param([string]$Exe, [switch]$RequireModules)

  if (-not (Test-Path -LiteralPath $Exe -PathType Leaf)) {
    throw "LuaJIT CLI not found: $Exe"
  }
  & $Exe -e 'local n=1; n+=2; assert(n==3)'
  if ($LASTEXITCODE -ne 0) {
    throw 'LuaJIT does not support compound assignment correctly'
  }

  # -b is implemented by jit.bcsave, which is a Lua module rather than part
  # of the executable. The build-tree CLI has no installed modules yet.
  $moduleRoot = Join-Path (Split-Path -Parent $Exe) 'lua'
  $hasModules = Test-Path -LiteralPath (Join-Path $moduleRoot 'jit\bcsave.lua') -PathType Leaf
  if ($RequireModules -and -not $hasModules) {
    throw 'LuaJIT package is missing lua\jit\bcsave.lua'
  }

  $oldLuaPath = [Environment]::GetEnvironmentVariable('LUA_PATH','Process')
  try {
    if ($hasModules) {
      # Explicit module discovery independent of shell working directory or
      # user-wide Lua installations. The previous LUA_PATH is restored below.
      $env:LUA_PATH = (Join-Path $moduleRoot '?.lua') + ';' +
        (Join-Path $moduleRoot '?\init.lua') + ';;'
      # Windows PowerShell 5.1 strips embedded double quotes in native -e
      # arguments. The resulting Lua "require(jit.bcsave)" sends nil rather
      # than a string. Execute a temporary Lua file instead of inline -e.
      $moduleProbe = Join-Path ([System.IO.Path]::GetTempPath()) (
        'poblab-lua-modules-' + [guid]::NewGuid().ToString('N') + '.lua'
      )
      try {
        Set-Content -LiteralPath $moduleProbe -Encoding ASCII -Value @'
assert(require("jit.bcsave"))
assert(require("jit.dump"))
'@
        & $Exe $moduleProbe
        if ($LASTEXITCODE -ne 0) {
          throw 'LuaJIT cannot load the packaged jit.* modules'
        }
      } finally {
        Remove-Item -LiteralPath $moduleProbe -Force -ErrorAction SilentlyContinue
      }
    }
    if (-not $SkipPoBCheck) {
      # Compile only, do not execute a potentially complex PoB module.
      # loadfile is available without jit.bcsave, so this also works before
      # the modules have been packaged.
      $checkScript = Join-Path ([System.IO.Path]::GetTempPath()) (
        'poblab-lua-syntax-' + [guid]::NewGuid().ToString('N') + '.lua'
      )
      $bytecode = Join-Path ([System.IO.Path]::GetTempPath()) (
        'poblab-main-' + [guid]::NewGuid().ToString('N') + '.bc'
      )
      try {
        Set-Content -LiteralPath $checkScript -Encoding ASCII -Value @'
local chunk, err = loadfile(arg[1])
if not chunk then error(err) end
'@
        & $Exe $checkScript $mainLua
        if ($LASTEXITCODE -ne 0) {
          throw 'LuaJIT cannot parse pinned PoB Modules/Main.lua'
        }
        if ($hasModules) {
          # The installed CLI should also support bytecode generation.
          & $Exe -b $mainLua $bytecode
          if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $bytecode -PathType Leaf)) {
            throw 'LuaJIT bytecode export failed with packaged jit.bcsave'
          }
        }
      } finally {
        Remove-Item -LiteralPath $checkScript -Force -ErrorAction SilentlyContinue
        Remove-Item -LiteralPath $bytecode -Force -ErrorAction SilentlyContinue
      }
    }
  } finally {
    if ($null -eq $oldLuaPath) {
      Remove-Item Env:\LUA_PATH -ErrorAction SilentlyContinue
    } else {
      $env:LUA_PATH = $oldLuaPath
    }
  }
}

$installedCli = Join-Path $runtimeDir 'luajit.exe'
$stampFile = Join-Path $runtimeDir 'source-commit.txt'
if (Test-Path -LiteralPath $runtimeDir) {
  if (-not ((Test-Path -LiteralPath $stampFile) -and (Test-Path -LiteralPath $installedCli))) {
    throw "Unrecognized LuaJIT runtime exists; refusing overwrite: $runtimeDir"
  }
  $stamp = (Get-Content -LiteralPath $stampFile -Raw -Encoding ASCII).Trim()
  if ($stamp -ne $lock.luajit.commit) { throw 'Installed LuaJIT revision differs; refusing overwrite' }
  Assert-LuaSyntax -Exe $installedCli -RequireModules
  Write-Host "RESULT: LUAJIT_CLI_READY"
  Write-Host "POB_CMD=$installedCli"
  Write-Host 'Existing pinned CLI was verified; engine initialization and GUI parity still unverified.'
  return
}

# If no MSVC environment is active, find an official VSDevCmd.bat.
$devCmd = ''
if (-not (Get-Command cl.exe -ErrorAction SilentlyContinue)) {
  $vswhere = Join-Path ([Environment]::GetEnvironmentVariable('ProgramFiles(x86)')) 'Microsoft Visual Studio\Installer\vswhere.exe'
  if (-not (Test-Path -LiteralPath $vswhere -PathType Leaf)) {
    throw 'MSVC not configured. Run in Visual Studio Developer PowerShell (x64) or install VS C++ build tools.'
  }
  $installPath = @(& $vswhere -latest -products '*' -requires 'Microsoft.VisualStudio.Component.VC.Tools.x86.x64' -property installationPath |
      Where-Object { $_ }) | Select-Object -First 1
  if (-not $installPath) { throw 'Visual Studio C++ tools not found' }
  $devCmd = Join-Path $installPath 'Common7\Tools\VsDevCmd.bat'
  if (-not (Test-Path -LiteralPath $devCmd)) { throw "VSDevCmd not found: $devCmd" }
}

# Build in an OS temp directory: never produce compiler outputs inside a Git checkout.
$temp = Join-Path ([System.IO.Path]::GetTempPath()) ("poblab-luajit-build-" + [guid]::NewGuid().ToString('N'))
$staging = Join-Path $vendor ('.lua-cli-staging-' + [guid]::NewGuid().ToString('N'))
$batch = Join-Path $temp 'build-luajit.cmd'
try {
  New-Item -ItemType Directory -Path $temp -Force | Out-Null
  Copy-Item -LiteralPath (Join-Path $sourceDir 'src') -Destination (Join-Path $temp 'src') -Recurse
  Copy-Item -LiteralPath (Join-Path $sourceDir 'dynasm') -Destination (Join-Path $temp 'dynasm') -Recurse
  Copy-Item -LiteralPath (Join-Path $sourceDir '.relver') -Destination (Join-Path $temp '.relver')

  $lines = @('@echo off', 'setlocal', 'set VSCMD_SKIP_SENDTELEMETRY=1')
  if ($devCmd) { $lines += 'call "' + $devCmd + '" -arch=amd64 -host_arch=amd64 -no_logo' }
  $lines += 'if errorlevel 1 exit /b 1'
  $lines += 'cd /d "' + (Join-Path $temp 'src') + '"'
  $lines += 'call msvcbuild.bat'
  $lines += 'if not exist luajit.exe exit /b 2'
  $lines += 'if not exist lua51.dll exit /b 3'
  $lines += 'exit /b 0'
  Set-Content -LiteralPath $batch -Value $lines -Encoding ASCII

  Write-Host "Building official LuaJIT at pinned commit $actualSha"
  & cmd.exe /d /c """$batch"""
  if ($LASTEXITCODE -ne 0) { throw "MSVC LuaJIT build failed with exit code $LASTEXITCODE" }

  $buildCli = Join-Path $temp 'src\luajit.exe'
  Assert-LuaSyntax -Exe $buildCli
  New-Item -Path $staging -ItemType Directory -Force | Out-Null
  Copy-Item -LiteralPath $buildCli -Destination (Join-Path $staging 'luajit.exe')
  Copy-Item -LiteralPath (Join-Path $temp 'src\lua51.dll') -Destination (Join-Path $staging 'lua51.dll')
  New-Item -Path (Join-Path $staging 'lua') -ItemType Directory -Force | Out-Null
  Copy-Item -LiteralPath (Join-Path $temp 'src\jit') -Destination (Join-Path $staging 'lua\jit') -Recurse
  Set-Content -LiteralPath (Join-Path $staging 'source-commit.txt') -Value $actualSha -Encoding ASCII
  Assert-LuaSyntax -Exe (Join-Path $staging 'luajit.exe') -RequireModules

  Move-Item -LiteralPath $staging -Destination $runtimeDir
  Write-Host 'RESULT: LUAJIT_CLI_READY'
  Write-Host "POB_CMD=$installedCli"
  Write-Host 'Lua CLI syntax passed. Real PoB calculations and GUI parity are NOT yet verified.'
} finally {
  Remove-Item -LiteralPath $temp -Force -Recurse -ErrorAction SilentlyContinue
  if (Test-Path -LiteralPath $staging) {
    Remove-Item -LiteralPath $staging -Force -Recurse -ErrorAction SilentlyContinue
  }
}
