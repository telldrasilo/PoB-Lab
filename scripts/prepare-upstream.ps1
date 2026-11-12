# Prepares exact pinned external sources; safe to re-run.
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
$root = (Get-Location).Path
$lock = Get-Content -Raw -Encoding utf8 '.\docs\UPSTREAM_LOCK.json' | ConvertFrom-Json
$vendor = Join-Path $root 'vendor'
New-Item -Path $vendor -ItemType Directory -Force | Out-Null
. (Join-Path $PSScriptRoot 'vendor-checkout.ps1')

$mcpArgs = @{ Directory = (Join-Path $vendor 'pob-mcp'); Remote = $lock.pob_mcp.url; Commit = $lock.pob_mcp.commit }
$mcp = Ensure-PinnedCheckout @mcpArgs
Write-Host "pob-mcp pinned: $($lock.pob_mcp.commit)"

$engineArgs = @{ Directory = (Join-Path $vendor 'PathOfBuilding'); Remote = $lock.pob_engine.url; Commit = $lock.pob_engine.commit }
$engine = Ensure-PinnedCheckout @engineArgs
Write-Host "PathOfBuilding pinned: $($lock.pob_engine.commit)"

Push-Location $mcp
try {
  # Use npm.cmd to avoid PowerShell execution-policy interference with npm.ps1.
  & npm.cmd ci --ignore-scripts
  if ($LASTEXITCODE -ne 0) { throw 'npm ci failed' }
  & npm.cmd run build
  if ($LASTEXITCODE -ne 0) { throw 'upstream build failed' }
} finally { Pop-Location }

Write-Host 'Pinned upstream source and pob-mcp build prepared.'
Write-Host "POBLAB_UPSTREAM_ENTRY=$(Join-Path $mcp 'build\index.js')"
Write-Host "POB_PATH=$(Join-Path $engine 'src')"
Write-Host 'Next: verify a compatible Lua CLI and GUI parity. Leave POBLAB_APPROVED_ENGINE blank.'
