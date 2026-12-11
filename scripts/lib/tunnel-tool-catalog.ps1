# Exact ordered catalog; the managed PoE2 opt-in comes from the private host binding.
function Test-PobBuildLabCatalogBinding {
  if($env:POBLAB_ENABLE_POE2_BUILD_LAB -ceq 'false' -or -not $env:LOCALAPPDATA){return $false}
  $state=Join-Path $env:LOCALAPPDATA 'PoB-CI-Host'
  $binding=Join-Path $state 'poe2-build-lab.json'
  if(-not (Test-Path -LiteralPath $binding)){return $false}
  $powershell=Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
  $aclScript=Join-Path $PSScriptRoot 'private-directory.ps1'
  $checks=@(@{Mode='CheckDirectory';Path=$state},@{Mode='CheckFile';Path=$binding})
  # Windows PowerShell 5.1 treats the helper's stderr progress as an error
  # under the launcher's Stop preference, even with stderr redirected.
  # Keep this preference local and require both exit 0 and the exact receipt.
  $ErrorActionPreference='Continue'
  foreach($check in $checks){
    $result=& $powershell -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $aclScript -Mode $check.Mode -Path $check.Path 2>$null
    if($LASTEXITCODE -ne 0 -or $result -isnot [string] -or $result -cne 'PRIVATE_ACL_VERIFIED'){return $false}
  }
  return $true
}
function Assert-PobTunnelToolCatalog {
  param([string[]]$Names,[switch]$EnableExperiments,[switch]$EnableImports,[switch]$EnableLocalCi,
    [switch]$EnablePoe2BuildLab)
  $expected=@('pob_status','pob_list_builds','pob_inspect_build')
  if($EnableExperiments){$expected+='pob_simulate'}
  if($EnableImports){$expected+='pob_import_build'}
  if($EnableLocalCi){$expected+=@('get_ci_status','get_ci_result','submit_ci_job')}
  if($EnableExperiments -and $EnableImports -and $EnableLocalCi){
    if(-not $PSBoundParameters.ContainsKey('EnablePoe2BuildLab')){
      # An unavailable optional profile keeps the authenticated base catalog
      # usable. The admission check is required before accepting the pair.
      $EnablePoe2BuildLab=$Names.Count -ne $expected.Count -and (Test-PobBuildLabCatalogBinding)
    }
    if($EnablePoe2BuildLab){$expected+=@('pob_find_mechanics','pob_design_poe2_build')}
  }
  if($Names.Count -ne $expected.Count){throw 'PoB MCP tool allowlist mismatch'}
  for($i=0;$i -lt $expected.Count;$i++){
    if($Names[$i] -cne $expected[$i]){throw 'PoB MCP tool allowlist mismatch'}
  }
  return ($expected -join ',')
}
