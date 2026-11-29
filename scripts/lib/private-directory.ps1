# Windows PowerShell 5.1 / .NET Framework, trusted local paths only.
# New directories receive their DACL before private data; existing ACLs are never rewritten.
param(
  [Parameter(Mandatory=$true)][ValidateSet('EnsureDirectory','FreshDirectory','CheckDirectory','CheckFile')][string]$Mode,
  [Parameter(Mandatory=$true)][string]$Path
)
$ErrorActionPreference='Stop'
function Write-AclStage([string]$Stage){[Console]::Error.WriteLine('PRIVATE_ACL_STAGE_'+$Stage)}
try {
  Write-AclStage 'START'
  if(-not [IO.Path]::IsPathRooted($Path)){throw 'relative path'}
  Write-AclStage 'IDENTITY'
  $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User
  $full=[Security.AccessControl.FileSystemRights]::FullControl
  $allow=[Security.AccessControl.AccessControlType]::Allow
  $inherit=[Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [Security.AccessControl.InheritanceFlags]::ObjectInherit
  $none=[Security.AccessControl.PropagationFlags]::None
  if($Mode -eq 'FreshDirectory' -and ([IO.Directory]::Exists($Path) -or [IO.File]::Exists($Path))){throw 'collision'}
  if(($Mode -eq 'EnsureDirectory' -or $Mode -eq 'FreshDirectory') -and -not [IO.Directory]::Exists($Path)){
    Write-AclStage 'CREATE'
    $parent=[IO.Path]::GetDirectoryName($Path)
    if(-not [IO.Directory]::Exists($parent)){throw 'missing parent'}
    $security=[Security.AccessControl.DirectorySecurity]::new()
    $security.SetOwner($sid)
    $security.SetAccessRuleProtection($true,$false)
    $security.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($sid,$full,$inherit,$none,$allow))
    [IO.Directory]::CreateDirectory($Path,$security) | Out-Null
  }
  Write-AclStage 'ATTRIBUTES'
  $attrs=[IO.File]::GetAttributes($Path)
  if($attrs -band [IO.FileAttributes]::ReparsePoint){throw 'reparse point'}
  $directory=($Mode -ne 'CheckFile')
  if([bool]($attrs -band [IO.FileAttributes]::Directory) -ne $directory){throw 'wrong type'}
  Write-AclStage 'DACL'
  if($directory){$acl=[IO.Directory]::GetAccessControl($Path)}
  else{$acl=[IO.File]::GetAccessControl($Path)}
  $owner=$acl.GetOwner([Security.Principal.SecurityIdentifier]).Value
  # Privileged SYSTEM and Administrators may be default owners, not additional allowed readers.
  if($owner -notin @($sid.Value,'S-1-5-18','S-1-5-32-544')){throw 'untrusted owner'}
  if($directory -and -not $acl.AreAccessRulesProtected){throw 'inherited directory ACL'}
  Write-AclStage 'RULES'
  $usable=$false
  foreach($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){
    if($rule.AccessControlType -ne $allow){continue}
    if($rule.IdentityReference.Value -ne $sid.Value){throw 'unexpected allow principal'}
    if(($rule.FileSystemRights -band $full) -eq $full -and $rule.PropagationFlags -eq $none -and
       (-not $directory -or ($rule.InheritanceFlags -band $inherit) -eq $inherit)){$usable=$true}
  }
  if(-not $usable){throw 'missing private full-control rule'}
  Write-AclStage 'DONE'
  [Console]::Out.WriteLine('PRIVATE_ACL_VERIFIED')
  exit 0
} catch {
  [Console]::Error.WriteLine('PRIVATE_ACL_UNSAFE')
  exit 1
}
