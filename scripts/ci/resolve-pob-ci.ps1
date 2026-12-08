# Local-only resolver; no VM lifecycle or network changes.
[CmdletBinding()]
param([Parameter(Mandatory)][guid]$VmId,[Parameter(Mandatory)][ValidatePattern('^[0-9A-F]{12}$')][string]$Mac)
$ErrorActionPreference='Stop'
function Test-PrivateIPv4([string]$Address) {
    $parsed=$null
    return [Net.IPAddress]::TryParse($Address,[ref]$parsed) -and $parsed.AddressFamily -eq [Net.Sockets.AddressFamily]::InterNetwork -and $Address -match '^172\.(1[6-9]|2[0-9]|3[01])\.\d{1,3}\.\d{1,3}$'
}
for($attempt=0;$attempt -lt 6;$attempt++) {
    $vm=$null
    try {$vm=Get-VM -Id $VmId -ErrorAction Stop} catch {}
    $ips=@()
    if($null -ne $vm) {
        if($vm.Name -cne 'PoB-CI' -or [string]$vm.State -ne 'Running'){throw 'VM_NOT_READY'}
        $nics=@(Get-VMNetworkAdapter -VMName 'PoB-CI')
        if($nics.Count -ne 1 -or ($nics[0].MacAddress -replace '[:-]','') -ne $Mac -or $nics[0].SwitchName -ne 'Default Switch'){throw 'VM_IDENTITY_CHANGED'}
        $ips=@($nics[0].IPAddresses | Where-Object {Test-PrivateIPv4 $_} | Sort-Object -Unique)
    }
    if($ips.Count -eq 0) {
        $ips=@(Get-NetNeighbor -AddressFamily IPv4 -InterfaceAlias 'vEthernet (Default Switch)' -ErrorAction SilentlyContinue | Where-Object {($_.LinkLayerAddress -replace '[:-]','') -eq $Mac -and [string]$_.State -in @('Permanent','Reachable','Stale','Delay','Probe') -and (Test-PrivateIPv4 $_.IPAddress)} | Select-Object -ExpandProperty IPAddress | Sort-Object -Unique)
    }
    if($ips.Count -gt 1){throw 'VM_ADDRESS_AMBIGUOUS'}
    if($ips.Count -eq 1){Write-Output ([string]$ips[0]);return}
    if($attempt -lt 5){Start-Sleep -Seconds 2}
}
throw 'VM_ADDRESS_UNAVAILABLE'
