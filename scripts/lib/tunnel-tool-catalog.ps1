# Exact ordered catalog; managed PoE2 opt-ins come from private host bindings.
function Test-PobPoE2CatalogBinding {
  param([ValidateSet('poe2-build-lab.json','poe2-experiment.json','draft-publish.json')][string]$Name)
  if(-not $env:LOCALAPPDATA){return $false}
  $state=Join-Path $env:LOCALAPPDATA 'PoB-CI-Host'
  $binding=Join-Path $state $Name
  if(-not (Test-Path -LiteralPath $binding)){return $false}
  $powershell=Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
  $aclScript=Join-Path $PSScriptRoot 'private-directory.ps1'
  $checks=@(@{Mode='CheckDirectory';Path=$state},@{Mode='CheckFile';Path=$binding})
  # Handle native stderr correctly under the installed PS 5.1 caller.
  # Authorization still requires the exact success receipt and exit code.
  $ErrorActionPreference='Continue'
  foreach($check in $checks){
    $result=& $powershell -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $aclScript -Mode $check.Mode -Path $check.Path 2>$null
    if($LASTEXITCODE -ne 0 -or $result -isnot [string] -or $result -cne 'PRIVATE_ACL_VERIFIED'){return $false}
  }
  return $true
}
function Test-PobBuildLabCatalogBinding {
  if($env:POBLAB_ENABLE_POE2_BUILD_LAB -ceq 'false'){return $false}
  return (Test-PobPoE2CatalogBinding -Name 'poe2-build-lab.json')
}
function Test-PobExperimentCatalogBinding {
  if($env:POBLAB_ENABLE_POE2_EXPERIMENT -ceq 'false'){return $false}
  return (Test-PobPoE2CatalogBinding -Name 'poe2-experiment.json')
}
function Assert-PobTunnelToolCatalog {
  param([string[]]$Names,[switch]$EnableExperiments,[switch]$EnableImports,[switch]$EnableLocalCi,
    [switch]$EnablePoe2BuildLab,[switch]$EnablePoe2Experiment,[switch]$EnableDraftPublish)
  $expected=@('pob_status','pob_list_builds','pob_inspect_build')
  if($EnableExperiments){$expected+='pob_simulate'}
  if($EnableImports){$expected+='pob_import_build'}
  if($EnableLocalCi){$expected+=@('get_ci_status','get_ci_result','submit_ci_job')}
  if(-not $PSBoundParameters.ContainsKey('EnableDraftPublish')){
    $EnableDraftPublish=$EnableImports -and ($Names -ccontains 'pob_publish_draft') -and (Test-PobPoE2CatalogBinding -Name 'draft-publish.json')
  }
  $comparisonCount=$Names.Count
  if($EnableDraftPublish){$comparisonCount--}
  if($EnableExperiments -and $EnableImports){
    if(-not $PSBoundParameters.ContainsKey('EnablePoe2BuildLab')){
      $EnablePoe2BuildLab=$comparisonCount -ne $expected.Count -and (Test-PobBuildLabCatalogBinding)
    }
    if($EnablePoe2BuildLab){
      $expected+=@('pob_find_mechanics','pob_design_poe2_build')
      if(-not $PSBoundParameters.ContainsKey('EnablePoe2Experiment')){
        $EnablePoe2Experiment=$comparisonCount -ne $expected.Count -and (Test-PobExperimentCatalogBinding)
      }
      if($EnablePoe2Experiment){$expected+='pob_experiment_poe2_build'}
    }
  }
  if($EnableImports -and $EnableDraftPublish){$expected+='pob_publish_draft'}
  if($Names.Count -ne $expected.Count){throw 'PoB MCP tool allowlist mismatch'}
  for($i=0;$i -lt $expected.Count;$i++){
    if($Names[$i] -cne $expected[$i]){throw 'PoB MCP tool allowlist mismatch'}
  }
  return ($expected -join ',')
}
