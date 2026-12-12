$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'lib\tunnel-tool-catalog.ps1')
function Expect-Rejection([string[]]$Names,[bool]$Experiments,[bool]$Imports){
  $rejected=$false
  try{Assert-PobTunnelToolCatalog -Names $Names -EnableExperiments:$Experiments -EnableImports:$Imports | Out-Null}
  catch{if($_.Exception.Message -ne 'PoB MCP tool allowlist mismatch'){throw};$rejected=$true}
  if(-not $rejected){throw 'Unsafe catalog accepted'}
}
$base=@('pob_status','pob_list_builds','pob_inspect_build')
foreach($experiments in @($false,$true)){
  foreach($imports in @($false,$true)){
    $names=@($base)
    if($experiments){$names+='pob_simulate'}
    if($imports){$names+='pob_import_build'}
    $actual=Assert-PobTunnelToolCatalog -Names $names -EnableExperiments:$experiments -EnableImports:$imports
    if($actual -cne ($names -join ',')){throw 'Expected catalog not accepted'}
    Expect-Rejection ($names+@('pob_export')) $experiments $imports
    Expect-Rejection ($names+@($names[-1])) $experiments $imports
    Expect-Rejection ($names[1..($names.Count-1)]) $experiments $imports
    $reordered=@($names);$reordered[0]=$names[1];$reordered[1]=$names[0]
    Expect-Rejection $reordered $experiments $imports
    $case=@($names);$case[0]='POB_STATUS'
    Expect-Rejection $case $experiments $imports
    if(-not $experiments){Expect-Rejection ($names+@('pob_simulate')) $experiments $imports}
    if(-not $imports){Expect-Rejection ($names+@('pob_import_build')) $experiments $imports}
  }
}
Expect-Rejection @('pob_status,pob_list_builds','pob_inspect_build') $false $false
$ci=@('get_ci_status','get_ci_result','submit_ci_job')
foreach($experiments in @($false,$true)){
  foreach($imports in @($false,$true)){
    $names=@($base)
    if($experiments){$names+='pob_simulate'}
    if($imports){$names+='pob_import_build'}
    Expect-Rejection ($names+$ci) $experiments $imports
    $expected=$names+$ci
    $actual=Assert-PobTunnelToolCatalog -Names $expected -EnableExperiments:$experiments -EnableImports:$imports -EnableLocalCi -EnablePoe2BuildLab:$false
    if($actual -cne ($expected -join ',')){throw 'CI catalog not accepted'}
    $rejected=$false
    try{Assert-PobTunnelToolCatalog -Names $names -EnableExperiments:$experiments -EnableImports:$imports -EnableLocalCi -EnablePoe2BuildLab:$false | Out-Null}
    catch{if($_.Exception.Message -ne 'PoB MCP tool allowlist mismatch'){throw};$rejected=$true}
    if(-not $rejected){throw 'Missing CI tools accepted'}
  }
}
$managed=@($base+@('pob_simulate','pob_import_build')+$ci)
$poe2=@('pob_find_mechanics','pob_design_poe2_build')
$actual=Assert-PobTunnelToolCatalog -Names ($managed+$poe2) -EnableExperiments -EnableImports -EnableLocalCi -EnablePoe2BuildLab
if($actual -cne (($managed+$poe2) -join ',')){throw 'Build Lab catalog not accepted'}
foreach($names in @($managed,($managed+$poe2[0]),($managed+@($poe2[1],$poe2[0])))){
  $rejected=$false
  try{Assert-PobTunnelToolCatalog -Names $names -EnableExperiments -EnableImports -EnableLocalCi -EnablePoe2BuildLab | Out-Null}
  catch{if($_.Exception.Message -ne 'PoB MCP tool allowlist mismatch'){throw};$rejected=$true}
  if(-not $rejected){throw 'Unsafe Build Lab catalog accepted'}
}
$savedLocalAppData=$env:LOCALAPPDATA
$savedOptIn=$env:POBLAB_ENABLE_POE2_BUILD_LAB
$fixture=Join-Path ([IO.Path]::GetTempPath()) ('pob-catalog-'+[guid]::NewGuid().ToString('N'))
$state=Join-Path $fixture 'PoB-CI-Host'
$binding=Join-Path $state 'poe2-build-lab.json'
$null=[IO.Directory]::CreateDirectory($fixture)
try{
  $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User
  $security=[Security.AccessControl.DirectorySecurity]::new()
  $security.SetOwner($sid)
  $security.SetAccessRuleProtection($true,$false)
  $inherit=[Security.AccessControl.InheritanceFlags]'ContainerInherit,ObjectInherit'
  $rule=[Security.AccessControl.FileSystemAccessRule]::new($sid,'FullControl',$inherit,'None','Allow')
  $security.AddAccessRule($rule)
  $null=[IO.Directory]::CreateDirectory($state,$security)
  $env:LOCALAPPDATA=$fixture
  $env:POBLAB_ENABLE_POE2_BUILD_LAB=$null
  [IO.File]::WriteAllText($binding,'{}')
  $actual=Assert-PobTunnelToolCatalog -Names ($managed+$poe2) -EnableExperiments -EnableImports -EnableLocalCi
  if($actual -cne (($managed+$poe2) -join ',')){throw 'Verified Build Lab binding rejected'}
  if($ErrorActionPreference -cne 'Stop'){throw 'ACL check changed caller error handling'}
  $acl=[IO.File]::GetAccessControl($binding)
  $everyone=[Security.Principal.SecurityIdentifier]::new('S-1-1-0')
  $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($everyone,'Read','Allow'))
  [IO.File]::SetAccessControl($binding,$acl)
  if(Test-PobBuildLabCatalogBinding){throw 'Untrusted ACL accepted'}
  [IO.File]::Delete($binding)
  $actual=Assert-PobTunnelToolCatalog -Names $managed -EnableExperiments -EnableImports -EnableLocalCi
  if($actual -cne ($managed -join ',')){throw 'Base catalog rejected without Build Lab'}
  $rejected=$false
  try{Assert-PobTunnelToolCatalog -Names ($managed+$poe2) -EnableExperiments -EnableImports -EnableLocalCi | Out-Null}
  catch{if($_.Exception.Message -ne 'PoB MCP tool allowlist mismatch'){throw};$rejected=$true}
  if(-not $rejected){throw 'Unadmitted Build Lab catalog accepted'}
}finally{
  $env:LOCALAPPDATA=$savedLocalAppData
  $env:POBLAB_ENABLE_POE2_BUILD_LAB=$savedOptIn
  if([IO.File]::Exists($binding)){[IO.File]::Delete($binding)}
  if([IO.Directory]::Exists($state)){[IO.Directory]::Delete($state)}
  [IO.Directory]::Delete($fixture)
}
$full=$managed+$poe2+@('pob_experiment_poe2_build')
$actual=Assert-PobTunnelToolCatalog -Names $full -EnableExperiments -EnableImports -EnableLocalCi -EnablePoe2BuildLab -EnablePoe2Experiment
if($actual -cne ($full -join ',')){throw 'PoE2 experiment catalog not accepted'}
foreach($flags in @(@{EnablePoe2BuildLab=$false;EnablePoe2Experiment=$true},@{EnablePoe2BuildLab=$true;EnablePoe2Experiment=$false})){
  $rejected=$false
  try{Assert-PobTunnelToolCatalog -Names $full -EnableExperiments -EnableImports -EnableLocalCi @flags | Out-Null}
  catch{if($_.Exception.Message -ne 'PoB MCP tool allowlist mismatch'){throw};$rejected=$true}
  if(-not $rejected){throw 'Unsafe PoE2 experiment catalog accepted'}
}
$product=@($base+@('pob_simulate','pob_import_build')+$poe2+@('pob_experiment_poe2_build'))
$actual=Assert-PobTunnelToolCatalog -Names $product -EnableExperiments -EnableImports -EnablePoe2BuildLab -EnablePoe2Experiment
if($actual -cne ($product -join ',')){throw 'Product catalog without CI rejected'}
Expect-Rejection ($product+$ci) $true $true
# Draft tool is append-only and separately admitted, never inferred from count alone.
$withDraft=$product+@('pob_publish_draft')
$actual=Assert-PobTunnelToolCatalog -Names $withDraft -EnableExperiments -EnableImports -EnablePoe2BuildLab -EnablePoe2Experiment -EnableDraftPublish
if($actual -cne ($withDraft -join ',')){throw 'Draft catalog not accepted'}
$rejected=$false
try{Assert-PobTunnelToolCatalog -Names $withDraft -EnableExperiments -EnableImports -EnablePoe2BuildLab -EnablePoe2Experiment -EnableDraftPublish:$false | Out-Null}
catch{if($_.Exception.Message -ne 'PoB MCP tool allowlist mismatch'){throw};$rejected=$true}
if(-not $rejected){throw 'Unadmitted draft catalog accepted'}
Expect-Rejection ($base+@('pob_publish_draft')) $false $false
Write-Host 'WINDOWS_TUNNEL_EXACT_CATALOG_MATRIX_PASSED'
