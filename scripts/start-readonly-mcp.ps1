<#
.SYNOPSIS
  Start the owner's private loopback MCP server in strictly READ-ONLY mode.
.DESCRIPTION
  Checks pinned revisions. Generates a local owner-only secret on first run.
  Never prints it, never changes machine PATH, PoB source or existing tunnels.
  Runs in the foreground. Stop with Ctrl+C. Does NOT start a tunnel.
.EXAMPLE
  powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\scripts\start-readonly-mcp.ps1
#>
[CmdletBinding()]
param([string]$BuildsDir = '',[int]$Port = 8765,[switch]$EnableExperiments,[switch]$EnableImports)
$ErrorActionPreference = 'Stop'
$project=Split-Path -Parent $PSScriptRoot
if($Port -lt 1024 -or $Port -gt 65535){throw 'Invalid local-only port'}
if(-not $BuildsDir){
  $BuildsDir=Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'Path of Building\Builds'
}
$BuildsDir=(Resolve-Path -LiteralPath $BuildsDir -ErrorAction Stop).ProviderPath
if(-not (Test-Path -LiteralPath $BuildsDir -PathType Container)){throw 'Builds directory not found'}
$engine=Join-Path $project 'vendor\PathOfBuilding'
$upstream=Join-Path $project 'vendor\pob-mcp'
$luaCli=Join-Path $project 'vendor\lua-cli\luajit.exe'
$compat=Join-Path $project 'scripts\lua\headless-compat.lua'
$lock=Get-Content -LiteralPath (Join-Path $project 'docs\UPSTREAM_LOCK.json') -Raw -Encoding UTF8 | ConvertFrom-Json
foreach($file in @($luaCli,$compat,(Join-Path $engine 'src\HeadlessWrapper.lua'),
  (Join-Path $upstream 'build\pobLuaBridge.js'),
  (Join-Path $upstream 'lua\vanilla_stdio_bridge.lua'),
  (Join-Path $project 'src\read-engine.mjs'))){
  if(-not (Test-Path -LiteralPath $file -PathType Leaf)){throw "Pinned local component missing: $file"}
}
$shaEngine=(& git -C $engine rev-parse HEAD).Trim()
if($LASTEXITCODE -ne 0 -or $shaEngine -ne $lock.pob_engine.commit){throw 'Unexpected PoB engine commit'}
$shaUpstream=(& git -C $upstream rev-parse HEAD).Trim()
if($LASTEXITCODE -ne 0 -or $shaUpstream -ne $lock.pob_mcp.commit){throw 'Unexpected pob-mcp commit'}
$stamp=Get-Content -LiteralPath (Join-Path $project 'vendor\lua-cli\source-commit.txt') -Raw
if($stamp.Trim() -ne $lock.luajit.commit){throw 'Unexpected LuaJIT commit'}
$secretDir=Join-Path $project 'workspace\secrets'
New-Item -ItemType Directory -Path $secretDir -Force | Out-Null
$secretPath=Join-Path $secretDir 'mcp-authorization.txt'
if(-not (Test-Path -LiteralPath $secretPath)){
  $bytes=New-Object byte[] 48
  $rng=[Security.Cryptography.RandomNumberGenerator]::Create()
  try{$rng.GetBytes($bytes)}finally{$rng.Dispose()}
  $token=[Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+','-').Replace('/','_')
  [IO.File]::WriteAllText($secretPath,"Bearer $token",[Text.Encoding]::ASCII)
  $aclPhase='identity'
  try{
    $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User
    # Windows PowerShell 5.1 can fail to autoload Microsoft.PowerShell.Security.
    # Use native .NET Framework file ACL methods; preserve owner and group.
    $aclPhase='read'
    $acl=[System.IO.File]::GetAccessControl($secretPath)
    $aclPhase='protect'
    $acl.SetAccessRuleProtection($true,$false)
    $aclPhase='rule'
    $rule=[Security.AccessControl.FileSystemAccessRule]::new(
      $sid,[Security.AccessControl.FileSystemRights]::FullControl,
      [Security.AccessControl.AccessControlType]::Allow)
    $aclPhase='apply-rule'
    $acl.AddAccessRule($rule)
    $aclPhase='save'
    [System.IO.File]::SetAccessControl($secretPath,$acl)
  }catch{
    $kind=$_.Exception.GetBaseException().GetType().Name
    $hresult=$_.Exception.GetBaseException().HResult
    $errorId=$_.FullyQualifiedErrorId
    Remove-Item -LiteralPath $secretPath -Force -ErrorAction SilentlyContinue
    throw "Cannot restrict local MCP token file permissions ($aclPhase/$kind/$hresult/$errorId); startup stopped"
  }
}
$acl=[System.IO.File]::GetAccessControl($secretPath)
if(-not $acl.AreAccessRulesProtected){throw 'MCP secret ACL allows inherited permissions; startup stopped'}
$currentUserSid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$ownerSid=$acl.GetOwner([Security.Principal.SecurityIdentifier]).Value
# When a Windows process is elevated, new files may be owned by the
# BUILTIN\Administrators group instead of the individual account.
# This is acceptable only for an elevated administrator, and never
# relaxes the following strict per-ACE read-access audit.
$adminSid='S-1-5-32-544'
$currentPrincipal=[Security.Principal.WindowsPrincipal]::new(
  [Security.Principal.WindowsIdentity]::GetCurrent())
$adminOwnedAndElevated=($ownerSid -eq $adminSid) -and
  $currentPrincipal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if($ownerSid -ne $currentUserSid -and -not $adminOwnedAndElevated){
  throw 'MCP secret must be owned by current user or elevated Administrators'
}
$rules=$acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])
$ownerCanRead=$false
foreach($rule in $rules){
  if($rule.AccessControlType -eq [Security.AccessControl.AccessControlType]::Allow){
    if($rule.IdentityReference.Value -ne $currentUserSid){
      throw 'MCP secret file grants access to another principal'
    }
    if(($rule.FileSystemRights -band [Security.AccessControl.FileSystemRights]::ReadData) -ne 0){
      $ownerCanRead=$true
    }
  }
}
if(-not $ownerCanRead){throw 'MCP secret ACL does not grant current user read access'}
$header=[IO.File]::ReadAllText($secretPath,[Text.Encoding]::ASCII).Trim()
if($header -notmatch '^Bearer [A-Za-z0-9_-]{32,}$'){throw 'Invalid local MCP authorization token format'}
$env:POBLAB_API_TOKEN=$header.Substring(7)
$env:POBLAB_READONLY_MODE='true'
# Explicit process-local opt-in; normal launcher remains read-only.
$env:POBLAB_ENABLE_EXPERIMENTS=if($EnableExperiments){'true'}else{'false'}
$env:POBLAB_ENABLE_IMPORTS=if($EnableImports){'true'}else{'false'}
$env:POBLAB_BUILDS_DIR=$BuildsDir
$env:POBLAB_UPSTREAM_ROOT=$upstream
$env:POB_PATH=Join-Path $engine 'src'
$env:POB_CMD=$luaCli
$env:POBLAB_COMPAT_LOADER=$compat
$env:POB_LUA_ENABLED='true'
$env:POE_TRADE_ENABLED='false'
$env:POB_DIRECTORY=Join-Path $project 'workspace\scratch'
New-Item -ItemType Directory -Force -Path $env:POB_DIRECTORY | Out-Null
$env:POBLAB_APPROVED_ENGINE=''
$env:POBLAB_ALLOWED_ORIGIN='https://chatgpt.com'
$env:POBLAB_PORT=[string]$Port
$env:Path="$(Split-Path -Parent $luaCli);$(Join-Path $engine 'runtime');$env:Path"
Remove-Item Env:\POE_SESSION_ID -ErrorAction SilentlyContinue
Remove-Item Env:\POB_ARGS -ErrorAction SilentlyContinue
Write-Host '=== PoB Lab secure read-only MCP ==='
Write-Host "Loopback endpoint: http://127.0.0.1:$Port/mcp"
Write-Host 'MCP tools: pob_status, pob_list_builds, pob_inspect_build'
if($EnableImports){Write-Host 'Offline supplied build import ENABLED (pob_import_build); no saving or URLs.'}
if($EnableExperiments){Write-Host 'Isolated experiments ENABLED; source writes and raw XML export DISABLED.'}else{Write-Host 'Simulations, item mutations and raw XML export are DISABLED.'}
Write-Host 'Authentication secret remains local in workspace\secrets (ignored by Git).'
Write-Host 'This is NOT a public tunnel. Keep this window open; stop with Ctrl+C.'
& node.exe (Join-Path $project 'src\server.mjs')
if($LASTEXITCODE -ne 0){throw "Read-only MCP process exited with code $LASTEXITCODE"}
