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
$full=$managed+$poe2+@('pob_experiment_poe2_build')
$actual=Assert-PobTunnelToolCatalog -Names $full -EnableExperiments -EnableImports -EnableLocalCi -EnablePoe2BuildLab -EnablePoe2Experiment
if($actual -cne ($full -join ',')){throw 'PoE2 experiment catalog not accepted'}
foreach($flags in @(@{EnablePoe2BuildLab=$false;EnablePoe2Experiment=$true},@{EnablePoe2BuildLab=$true;EnablePoe2Experiment=$false})){
  $rejected=$false
  try{Assert-PobTunnelToolCatalog -Names $full -EnableExperiments -EnableImports -EnableLocalCi @flags | Out-Null}
  catch{if($_.Exception.Message -ne 'PoB MCP tool allowlist mismatch'){throw};$rejected=$true}
  if(-not $rejected){throw 'Unsafe PoE2 experiment catalog accepted'}
}
Write-Host 'WINDOWS_TUNNEL_EXACT_CATALOG_MATRIX_PASSED'
