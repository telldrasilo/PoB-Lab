<#
.SYNOPSIS
  Real, local headless Path of Building smoke test; no user builds touched.
.DESCRIPTION
  Runs pinned ianderse/pob-mcp upstream's bridge smoke against pinned stock
  PoB source and local LuaJIT CLI. Optional -Full also runs the upstream MCP
  integration smoke. Both use fixtures and temporary working state.
  Does not start a persistent server/tunnel or approve the engine.
#>
[CmdletBinding()]
param([switch]$Full)

$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$lockPath = Join-Path $project 'docs\UPSTREAM_LOCK.json'
$lock = Get-Content -LiteralPath $lockPath -Raw -Encoding UTF8 | ConvertFrom-Json

$engine = Join-Path $project 'vendor\PathOfBuilding'
$engineSrc = Join-Path $engine 'src'
$upstream = Join-Path $project 'vendor\pob-mcp'
$luaCli = Join-Path $project 'vendor\lua-cli\luajit.exe'
$runtime = Join-Path $engine 'runtime'
$fixture = Join-Path $upstream 'example-build.xml'
$bridgeTest = Join-Path $upstream 'tests\smoke\bridge.mjs'
$coreTest = Join-Path $project 'scripts\verify-headless-core.mjs'
$mcpTest = Join-Path $upstream 'tests\smoke\mcp.mjs'
$entry = Join-Path $upstream 'build\index.js'

Write-Host '=== PoB Lab: real headless engine smoke ==='

foreach ($file in @(
  $luaCli, (Join-Path $engineSrc 'HeadlessWrapper.lua'),
  $entry, $fixture, $bridgeTest, $mcpTest, $coreTest
)) {
  if (-not (Test-Path -LiteralPath $file -PathType Leaf)) {
    throw "Missing prerequisite: $file"
  }
}

$actualEngine = (& git -C $engine rev-parse HEAD).Trim()
if ($LASTEXITCODE -ne 0 -or $actualEngine -ne $lock.pob_engine.commit) {
  throw "PoB engine revision differs from UPSTREAM_LOCK.json"
}
$actualMcp = (& git -C $upstream rev-parse HEAD).Trim()
if ($LASTEXITCODE -ne 0 -or $actualMcp -ne $lock.pob_mcp.commit) {
  throw "pob-mcp revision differs from UPSTREAM_LOCK.json"
}

$stampFile = Join-Path $project 'vendor\lua-cli\source-commit.txt'
if (-not (Test-Path -LiteralPath $stampFile)) { throw 'Missing LuaJIT provenance stamp' }
$stamp = (Get-Content -LiteralPath $stampFile -Raw).Trim()
if ($stamp -ne $lock.luajit.commit) {
  throw 'LuaJIT revision does not match UPSTREAM_LOCK.json'
}

$nodeVersion = (& node.exe --version)
if ($LASTEXITCODE -ne 0) { throw 'Node.js executable not found' }
Write-Host "Node: $nodeVersion"
Write-Host "PoB: $actualEngine"
Write-Host "pob-mcp: $actualMcp"
Write-Host "LuaJIT: $stamp"

# Keep all environment changes inside this child PowerShell process.
# Windows native DLL loader needs PoB runtime for modules.
$env:POB_PATH = $engineSrc
$env:POB_CMD = $luaCli
$env:POB_LUA_ENABLED = 'true'
$env:POE_TRADE_ENABLED = 'false'
$env:POB_TIMEOUT_MS = '90000'
$env:POB_DEBUG = 'false'
$env:POB_REPO_ROOT = $upstream
# The pinned stock PoB uses a SimpleGraphic "#@" first-line marker in a
# handful of Lua files. Standard LuaJIT does not parse it. LUA_INIT loads
# our narrow, read-only compatibility loader before upstream's bridge.
$compatLoader = Join-Path $project 'scripts\lua\headless-compat.lua'
if (-not (Test-Path -LiteralPath $compatLoader -PathType Leaf)) {
  throw "Missing headless compatibility loader: $compatLoader"
}
$env:LUA_INIT = '@' + $compatLoader
# Upstream tests/smoke/bridge.mjs spawns "luajit" by command name,
# ignoring POB_CMD. Add the project-local LuaJIT directory only in this
# child shell's PATH, never to the machine-wide PATH.
$luaBin = Split-Path -Parent $luaCli
$env:Path = "$luaBin;$runtime;$env:Path"
& node.exe (Join-Path $project 'scripts\check-luajit-on-path.mjs')
if ($LASTEXITCODE -ne 0) {
  throw 'LOCAL_LUAJIT_SPAWN_FAILED; engine not approved'
}
# Verify the shim end-to-end on tiny synthetic entrypoints before trying
# the real engine. This test never reads or patches PoB source files.
& node.exe (Join-Path $project 'scripts\test-headless-header.mjs')
if ($LASTEXITCODE -ne 0) {
  throw 'POB_HEADER_COMPAT_FAILED; engine not approved'
}
Remove-Item Env:\POB_ARGS -ErrorAction SilentlyContinue
Remove-Item Env:\POE_SESSION_ID -ErrorAction SilentlyContinue

# The upstream smoke fixtures are not the user's Builds folder.
# Avoid ever pointing POB_DIRECTORY at the user's originals for testing.
$buildsScratch = Join-Path ([System.IO.Path]::GetTempPath()) (
  'poblab-smoke-builds-' + [guid]::NewGuid().ToString('N')
)
New-Item -Path $buildsScratch -ItemType Directory -Force | Out-Null
$env:POB_DIRECTORY = $buildsScratch

Push-Location $upstream
try {
  Write-Host 'Running PoB Lab bounded core smoke against real headless PoB...'
  & node.exe $coreTest
  $bridgeCode = $LASTEXITCODE
  if ($bridgeCode -ne 0) {
    throw "HEADLESS_BRIDGE_FAILED (exit $bridgeCode). Review preceding diagnostics. Engine not approved."
  }
  Write-Host 'RESULT: HEADLESS_BRIDGE_SMOKE_PASSED'
  Write-Host 'Running targeted item and batch simulation acceptance against real PoB...'
  & node.exe (Join-Path $project 'scripts\verify-item-simulation.mjs')
  if ($LASTEXITCODE -ne 0) { throw 'ITEM_SIMULATION_ACCEPTANCE_FAILED; do not enable experiments' }

  if ($Full) {
    Write-Host 'Running full upstream MCP integration smoke...'
    & node.exe (Join-Path $project 'scripts\verify-upstream-mcp.mjs')
    $mcpCode = $LASTEXITCODE
    if ($mcpCode -ne 0) {
      throw "MCP_INTEGRATION_SMOKE_FAILED (exit $mcpCode). Engine not approved."
    }
    Write-Host 'RESULT: HEADLESS_MCP_SMOKE_PASSED'
  }
} finally {
  Pop-Location
  Remove-Item -LiteralPath $buildsScratch -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Host 'Real headless calculations tested against pinned fixture.'
Write-Host 'PoB GUI numerical parity is NOT verified; leave POBLAB_APPROVED_ENGINE unset.'
