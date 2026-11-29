# Windows PowerShell 5.1 / .NET Framework. No post-create ACL window.
# CreateNew must not truncate, replace or remove a file made by another writer.
function New-PobPrivateFile {
  param(
    [Parameter(Mandatory=$true)][string]$Path,
    [Parameter(Mandatory=$true)][byte[]]$Bytes
  )
  $stream=$null
  try {
    $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User
    $security=[Security.AccessControl.FileSecurity]::new()
    $security.SetAccessRuleProtection($true,$false)
    $rule=[Security.AccessControl.FileSystemAccessRule]::new(
      $sid,[Security.AccessControl.FileSystemRights]::FullControl,
      [Security.AccessControl.AccessControlType]::Allow)
    $security.AddAccessRule($rule)
    # This .NET Framework constructor applies the DACL at file creation,
    # rather than creating with inherited permissions and tightening later.
    $stream=[IO.FileStream]::new($Path,[IO.FileMode]::CreateNew,
      [Security.AccessControl.FileSystemRights]::Modify,[IO.FileShare]::None,
      4096,[IO.FileOptions]::None,$security)
    try {
      $stream.Write($Bytes,0,$Bytes.Length)
      $stream.Flush($true)
    } finally {
      $stream.Dispose()
    }
  } catch {
    # Never print the bytes/path, delete a competing file, or relax permissions.
    # A partial newly created file stays restricted; startup must stop.
    throw 'PRIVATE_FILE_CREATE_FAILED'
  }
}
