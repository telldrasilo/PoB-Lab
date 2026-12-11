# SPDX-License-Identifier: GPL-3.0-only
# Local-only VM identity and start-on-demand. NoStart performs one read-only lookup.
# Never stop, resume or reconfigure a VM.
[CmdletBinding()]
param([Parameter(Mandatory)][guid]$VmId,[Parameter(Mandatory)][ValidatePattern('^[0-9A-F]{12}$')][string]$Mac,[switch]$NoStart)
$ErrorActionPreference='Stop'
if($VmId -eq [guid]::Empty){throw 'VM_ID_REQUIRED'}
function Read-VM {
    $vm=Get-VM -Id $VmId -ErrorAction Stop
    if($vm.Name -cne 'PoB-CI'){throw 'VM_IDENTITY_CHANGED'}
    $nics=@(Get-VMNetworkAdapter -VMName $vm.Name)
    if($nics.Count -ne 1 -or ($nics[0].MacAddress -replace '[:-]','') -cne $Mac -or $nics[0].SwitchName -ne 'Default Switch'){throw 'VM_IDENTITY_CHANGED'}
    return $vm
}
function Test-PrivateIPv4([string]$Address) {
    $parsed=$null
    return [Net.IPAddress]::TryParse($Address,[ref]$parsed) -and $parsed.AddressFamily -eq [Net.Sockets.AddressFamily]::InterNetwork -and $Address -match '^172\.(1[6-9]|2[0-9]|3[01])\.\d{1,3}\.\d{1,3}$'
}
function Read-PrivateAddress($TargetVm) {
    $nics=@(Get-VMNetworkAdapter -VMName $TargetVm.Name)
    if($nics.Count -ne 1 -or ($nics[0].MacAddress -replace '[:-]','') -cne $Mac -or $nics[0].SwitchName -ne 'Default Switch'){throw 'VM_IDENTITY_CHANGED'}
    $ips=@($nics[0].IPAddresses | Where-Object {Test-PrivateIPv4 $_} | Sort-Object -Unique)
    if($ips.Count -eq 0){
        $ips=@(Get-NetNeighbor -AddressFamily IPv4 -InterfaceAlias 'vEthernet (Default Switch)' -ErrorAction SilentlyContinue | Where-Object {($_.LinkLayerAddress -replace '[:-]','') -eq $Mac -and [string]$_.State -in @('Permanent','Reachable','Stale','Delay','Probe') -and (Test-PrivateIPv4 $_.IPAddress)} | Select-Object -ExpandProperty IPAddress | Sort-Object -Unique)
    }
    if($ips.Count -gt 1){throw 'VM_ADDRESS_AMBIGUOUS'}
    return $ips
}
$vm=Read-VM
if($NoStart){
    if([string]$vm.State -ne 'Running'){throw 'VM_NOT_RUNNING'}
    $ips=@(Read-PrivateAddress $vm)
    if($ips.Count -ne 1){throw 'VM_ADDRESS_UNAVAILABLE'}
    Write-Output ([string]$ips[0]);return
}
if([string]$vm.State -eq 'Off'){
    $free=[uint64](Get-CimInstance -ClassName Win32_OperatingSystem).FreePhysicalMemory * 1KB
    if($free -lt ([uint64]$vm.MemoryStartup + 2GB)){throw 'HOST_MEMORY_RESERVE'}
    $vm=Read-VM
    if([string]$vm.State -eq 'Off'){
        try{$vm | Start-VM -ErrorAction Stop | Out-Null}
        catch{if([string](Read-VM).State -notin @('Running','Starting')){throw}}
    }
}
$clock=[Diagnostics.Stopwatch]::StartNew()
while($clock.Elapsed.TotalSeconds -lt 90){
    $vm=Read-VM
    if([string]$vm.State -notin @('Running','Starting')){throw 'VM_STATE_REVIEW'}
    if([string]$vm.State -eq 'Running'){
        $ips=@(Read-PrivateAddress $vm)
        if($ips.Count -eq 1){Write-Output ([string]$ips[0]);return}
    }
    Start-Sleep -Seconds 3
}
throw 'VM_ADDRESS_UNAVAILABLE'
