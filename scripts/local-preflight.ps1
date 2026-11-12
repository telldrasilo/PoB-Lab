$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
Write-Host "Node: $(node --version)"
if ($LASTEXITCODE -ne 0) { throw 'Node.js 22+ required' }
node --test tests/*.test.mjs
if ($LASTEXITCODE -ne 0) { throw 'Preflight tests failed' }
Write-Host 'Static tests passed. Engine and tunnel still require separate smoke tests.'
Write-Host 'Configure POBLAB_* and run: node src/server.mjs'
