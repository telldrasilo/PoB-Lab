# Synthetic Windows-only acceptance. Never touches the actual MCP secret.
$ErrorActionPreference='Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or -not $env:RUNNER_TEMP) {
  throw 'This acceptance script requires dedicated GitHub Actions scratch'
}
. (Join-Path $PSScriptRoot 'lib\create-private-file.ps1')
$root=Join-Path $env:RUNNER_TEMP ('pob-private-file-'+[guid]::NewGuid().ToString('N'))
[IO.Directory]::CreateDirectory($root) | Out-Null
try {
  $path=Join-Path $root 'synthetic.txt'
  $first=[Text.Encoding]::ASCII.GetBytes('SYNTHETIC-FIRST')
  $second=[Text.Encoding]::ASCII.GetBytes('SYNTHETIC-SECOND')
  New-PobPrivateFile -Path $path -Bytes $first
  if ([IO.File]::ReadAllText($path,[Text.Encoding]::ASCII) -ne 'SYNTHETIC-FIRST') {
    throw 'PRIVATE_FILE_CONTENT_MISMATCH'
  }
  $acl=[IO.File]::GetAccessControl($path)
  $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
  if (-not $acl.AreAccessRulesProtected) { throw 'PRIVATE_FILE_ACL_INHERITED' }
  $rules=@($acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier]))
  $allowed=@($rules | Where-Object {$_.AccessControlType -eq [Security.AccessControl.AccessControlType]::Allow})
  if ($allowed.Count -ne 1 -or $allowed[0].IdentityReference.Value -ne $sid -or
      ($allowed[0].FileSystemRights -band [Security.AccessControl.FileSystemRights]::ReadData) -eq 0) {
    throw 'PRIVATE_FILE_ACL_UNEXPECTED'
  }
  $rejected=$false
  try { New-PobPrivateFile -Path $path -Bytes $second }
  catch {
    if ($_.Exception.Message -ne 'PRIVATE_FILE_CREATE_FAILED') { throw }
    $rejected=$true
  }
  if (-not $rejected -or [IO.File]::ReadAllText($path,[Text.Encoding]::ASCII) -ne 'SYNTHETIC-FIRST') {
    throw 'PRIVATE_FILE_COLLISION_OVERWRITE'
  }
  if (([IO.File]::GetAccessControl($path)).GetSecurityDescriptorSddlForm([Security.AccessControl.AccessControlSections]::Access) -ne
      $acl.GetSecurityDescriptorSddlForm([Security.AccessControl.AccessControlSections]::Access)) {
    throw 'PRIVATE_FILE_COLLISION_ACL_CHANGED'
  }
  Write-Host 'WINDOWS_PRIVATE_FILE_CREATE_NEW_PROTECTED_ACL_PASSED'
} finally {
  Remove-Item -LiteralPath $root -Recurse -Force
}
