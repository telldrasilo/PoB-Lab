$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
$root = (Get-Location).Path
$lock = Get-Content -Raw -Encoding utf8 '.\docs\UPSTREAM_LOCK.json' | ConvertFrom-Json
$vendor = Join-Path $root 'vendor'
New-Item -Path $vendor -ItemType Directory -Force | Out-Null
function Ensure-Checkout($name, $url, $sha) {
  $dir = Join-Path $vendor $name
  if (-not (Test-Path $dir)) {
    & git clone --no-checkout $url $dir
    if ($LASTEXITCODE -ne 0) { throw "clone failed: $name" }
  }
  if (-not (Test-Path (Join-Path $dir '.git'))) { throw "Not a Git checkout: $dir" }
  $dirty = @(& git -C $dir status --porcelain)
  if ($LASTEXITCODE -ne 0) { throw "git status failed: $name" }
  if ($dirty.Count -gt 0) { throw "Local upstream changes detected: $dir; refusing checkout" }
  & git -C $dir fetch origin $sha
  if ($LASTEXITCODE -ne 0) { throw "fetch failed: $name" }
  & git -C $dir switch --detach $sha
  if ($LASTEXITCODE -ne 0) { throw "checkout failed: $name" }
  Write-Host "$name pinned to $sha"
  return $dir
}
$mcp = Ensure-Checkout 'pob-mcp' $lock.pob_mcp.url $lock.pob_mcp.commit
$engine = Ensure-Checkout 'PathOfBuilding' $lock.pob_engine.url $lock.pob_engine.commit
Push-Location $mcp
try {
  & npm ci --ignore-scripts
  if ($LASTEXITCODE -ne 0) { throw 'npm ci failed' }
  & npm run build
  if ($LASTEXITCODE -ne 0) { throw 'upstream build failed' }
} finally { Pop-Location }
Write-Host 'Pinned source and MCP build prepared.'
Write-Host "POBLAB_UPSTREAM_ENTRY=$mcp\build\index.js"
Write-Host "POB_PATH=$engine\src"
Write-Host 'Next: verify a compatible Lua CLI and GUI parity. Leave POBLAB_APPROVED_ENGINE blank.'
