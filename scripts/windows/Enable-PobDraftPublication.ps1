# Owner-local enrollment only. Run after separate acceptance of the write capability.
[CmdletBinding()]
param([switch]$PoE1,[switch]$PoE2)
$ErrorActionPreference='Stop'
if(-not $PoE1 -and -not $PoE2){$PoE2=$true}
Add-Type -AssemblyName System.Windows.Forms
function Select-BuildRoot([string]$Game,[string]$Name,[string]$XmlRoot){
  $userPath=Join-Path ([Environment]::GetFolderPath('MyDocuments')) $Name
  $root=Join-Path $userPath 'Builds'
  $settingsPath=Join-Path $userPath 'Settings.xml'
  if(Test-Path -LiteralPath $settingsPath -PathType Leaf){
    try{
      $settings=New-Object System.Xml.XmlReaderSettings
      $settings.DtdProcessing=[System.Xml.DtdProcessing]::Prohibit
      $settings.XmlResolver=$null
      $settings.MaxCharactersInDocument=2097152
      $reader=[Xml.XmlReader]::Create($settingsPath,$settings)
      try{
        $xml=New-Object System.Xml.XmlDocument
        $xml.XmlResolver=$null
        $xml.Load($reader)
        if($xml.DocumentElement.Name -cne $XmlRoot){throw 'Unexpected settings format'}
        $misc=$xml.SelectSingleNode('/'+$XmlRoot+'/Misc')
        if($misc -and $misc.HasAttribute('buildPath')){
          $root=$misc.GetAttribute('buildPath')
          if(-not [IO.Path]::IsPathRooted($root)){$root=''}
        }
      }finally{$reader.Dispose()}
    }catch{$root=''}
  }
  $dialog=New-Object System.Windows.Forms.FolderBrowserDialog
  $dialog.Description="Confirm $Game Build save path in PoB Options. Only its PoB-Lab subfolder will receive new drafts; PoE2 builds there may also be listed and calculated read-only."
  $dialog.ShowNewFolderButton=$false
  if($root -and (Test-Path -LiteralPath $root -PathType Container)){$dialog.SelectedPath=$root}
  try{
    if($dialog.ShowDialog() -ne [System.Windows.Forms.DialogResult]::OK){throw 'CANCELLED'}
    $selected=Get-Item -LiteralPath $dialog.SelectedPath
    if(-not $selected.PSIsContainer -or ($selected.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'UNSUPPORTED_BUILD_ROOT'}
    return $selected.FullName
  }finally{$dialog.Dispose()}
}
$state=Join-Path $env:LOCALAPPDATA 'PoB-CI-Host'
$binding=Join-Path $state 'draft-publish.json'
if(Test-Path -LiteralPath $binding){throw 'Existing publication binding: no overwrite.'}
$aclScript=Join-Path (Split-Path -Parent $PSScriptRoot) 'lib\private-directory.ps1'
$ps=Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$receipt=& $ps -NoLogo -NoProfile -NonInteractive -File $aclScript -Mode CheckDirectory -Path $state 2>$null
if($LASTEXITCODE -ne 0 -or $receipt -cne 'PRIVATE_ACL_VERIFIED'){throw 'PRIVATE_STATE_NOT_VERIFIED'}
$roots=@{}
if($PoE1){$roots.poe1=Select-BuildRoot 'PoE 1' 'Path of Building' 'PathOfBuilding'}
if($PoE2){$roots.poe2=Select-BuildRoot 'PoE 2' 'Path of Building (PoE2)' 'PathOfBuilding2'}
if($PoE1 -and $PoE2 -and $roots.poe1 -ieq $roots.poe2){throw 'Separate game roots required.'}
. (Join-Path (Split-Path -Parent $PSScriptRoot) 'lib\create-private-file.ps1')
New-PobPrivateFile -Path $binding -Bytes ([Text.Encoding]::UTF8.GetBytes(($roots | ConvertTo-Json -Compress)))
Write-Host 'DRAFT_PUBLICATION_CONFIG_CREATED. Restart the approved managed release and refresh the plugin catalog; no existing build was changed.'
