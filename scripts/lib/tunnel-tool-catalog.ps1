# Exact ordered catalog, opt-in flags only; no remote discovery of permissions.
function Assert-PobTunnelToolCatalog {
  param([string[]]$Names,[switch]$EnableExperiments,[switch]$EnableImports,[switch]$EnableLocalCi)
  $expected=@('pob_status','pob_list_builds','pob_inspect_build')
  if($EnableExperiments){$expected+='pob_simulate'}
  if($EnableImports){$expected+='pob_import_build'}
  if($EnableLocalCi){$expected+=@('pob_ci_submit','pob_ci_status','pob_ci_result')}
  if($Names.Count -ne $expected.Count){throw 'PoB MCP tool allowlist mismatch'}
  for($i=0;$i -lt $expected.Count;$i++){
    if($Names[$i] -cne $expected[$i]){throw 'PoB MCP tool allowlist mismatch'}
  }
  return ($expected -join ',')
}
