<#
.SYNOPSIS
  Connect already-running PoB Lab MCP using Graphite's installed tunnel-client
  and proven local stdio HTTP bridge.
.DESCRIPTION
  Reuses existing Graphite tunnel-client run --mcp.command mechanism.
  Does not modify or stop existing Graphite/WoW services.
  Requires a separate PoB tunnel ID and local CONTROL_PLANE_API_KEY.
#>
[CmdletBinding()]
param(
  [string]$TunnelId = $env:POBLAB_TUNNEL_ID,
  [string]$ClientExe = 'D:\Graphite\tunnel-client\tunnel-client.exe',
  [string]$BridgeScript = 'D:\Graphite\plot-architect\site\scripts\mcp-local-stdio.mjs',
  [int]$Port = 8765,
  [switch]$EnableExperiments,
  [switch]$EnableImports,
  [switch]$EnableLocalCi
)
$ErrorActionPreference='Stop'
$project=Split-Path -Parent $PSScriptRoot
$knownGraphiteId='tunnel_6aec2600a9d481919b095000ad179ef3'
$knownWowId='tunnel_6aed5e8bd66c8191a5d736962537ed86'
if($TunnelId -notmatch '^tunnel_[A-Za-z0-9_]{20,100}$'){
  throw 'POBLAB_TUNNEL_ID required (separate PoB tunnel, not Graphite)'
}
if($TunnelId -eq $knownGraphiteId -or $TunnelId -eq $knownWowId){
  throw 'Refusing to reuse existing Graphite/WoW tunnel ID'
}
if($Port -lt 1024 -or $Port -gt 65535){throw 'Invalid local PoB MCP port'}
if(-not [IO.Path]::IsPathRooted($ClientExe) -or
   -not (Test-Path -LiteralPath $ClientExe -PathType Leaf)){
  throw 'Installed Graphite tunnel-client missing (do not download replacement)'
}
if(-not [IO.Path]::IsPathRooted($BridgeScript) -or
   -not (Test-Path -LiteralPath $BridgeScript -PathType Leaf)){
  throw 'Graphite MCP bridge missing (do not modify Graphite)'
}
$control=$env:CONTROL_PLANE_API_KEY
if($control -notmatch '^sk-\S{30,}$'){
  throw 'CONTROL_PLANE_API_KEY missing or invalid; load locally as in Graphite'
}
$secretPath=Join-Path $project 'workspace\secrets\mcp-authorization.txt'
if(-not(Test-Path -LiteralPath $secretPath -PathType Leaf)){
  throw 'PoB MCP token missing; start scripts\start-readonly-mcp.ps1 first'
}
$tokenLine=[IO.File]::ReadAllText($secretPath,[Text.Encoding]::ASCII).Trim()
if($tokenLine -notmatch '^Bearer ([A-Za-z0-9_-]{32,})$'){throw 'PoB local token invalid'}
$token=$Matches[1]
$url="http://127.0.0.1:$Port/mcp"
# Preflight the actual authenticated endpoint before exposing it.
$payload='{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'
try {
  $result=Invoke-RestMethod -Uri $url -Method Post -ContentType 'application/json' -Headers @{Authorization=$tokenLine} -Body $payload -TimeoutSec 10 -ErrorAction Stop
  $names=@($result.result.tools | ForEach-Object {$_.name})
  . (Join-Path $PSScriptRoot 'lib\tunnel-tool-catalog.ps1')
  $expected=Assert-PobTunnelToolCatalog -Names $names -EnableExperiments:$EnableExperiments -EnableImports:$EnableImports -EnableLocalCi:$EnableLocalCi
}catch{
  throw 'PoB loopback MCP preflight failed; confirm read-only server is running'
}
# The Graphite bridge expects GRAPHITE_LOCAL_MCP_URL/TOKEN by contract.
# These variables are scoped to this child; they do NOT touch running Graphite.
$env:GRAPHITE_LOCAL_MCP_URL=$url
$env:GRAPHITE_LOCAL_MCP_TOKEN=$token
# Do not inherit unrelated tunnel profile/override values.
Remove-Item Env:\TUNNEL_CLIENT_PROFILE -ErrorAction SilentlyContinue
Remove-Item Env:\TUNNEL_CLIENT_PROFILE_FILE -ErrorAction SilentlyContinue
Remove-Item Env:\TUNNEL_CLIENT_CONFIG -ErrorAction SilentlyContinue
Remove-Item Env:\MCP_SERVER_URL -ErrorAction SilentlyContinue
Remove-Item Env:\MCP_COMMAND -ErrorAction SilentlyContinue
$launchBridge=$BridgeScript
if(-not $PSBoundParameters.ContainsKey('BridgeScript') -and $names -ccontains 'pob_design_poe2_build'){
  $launchBridge=Join-Path $project 'scripts\poe2-tunnel-stdio.mjs'
  if(-not (Test-Path -LiteralPath $launchBridge -PathType Leaf)){
    throw 'PoE2 Build Lab bridge missing'
  }
}
$bridge=[IO.Path]::GetFullPath($launchBridge).Replace('\','/')
if($bridge -match '\s' -or $bridge.Contains('"') -or $bridge.Contains("'")){
  throw 'Unsupported Graphite bridge path; must not contain whitespace or quotes'
}
# On Windows PowerShell 5.1, nested quotation inside one native argv argument
# may be stripped. The existing known Graphite path has no whitespace.
$mcpCommand='node ' + $bridge
Write-Host '=== PoB Lab via EXISTING Graphite tunnel-client ==='
Write-Host 'Reusing installed tunnel client and unmodified Graphite MCP bridge.'
Write-Host ('Target: authenticated 127.0.0.1 MCP (' + $expected + ').')
Write-Host 'Existing Graphite/WoW tunnels are not modified.'
Write-Host 'No tokens or control-plane credentials will be printed.'
Write-Host 'Keep both windows open; Ctrl+C stops only this tunnel.'
& $ClientExe run --control-plane.tunnel-id $TunnelId --mcp.command $mcpCommand
if($LASTEXITCODE -ne 0){throw "Tunnel-client exited with code $LASTEXITCODE"}
