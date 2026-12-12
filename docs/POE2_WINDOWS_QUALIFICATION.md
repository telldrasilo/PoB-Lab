# Windows fixed read-only qualification (#44)

Research candidate, not a production import tool or installation. Existing pins, fixed public files and existing native projection/verification are reused. The Linux adapter retains its actual namespace checks; the Windows candidate does not pretend Windows has POSIX namespaces or O_NOFOLLOW.

## Evidence and scope

- Use a separately approved disposable Windows x64 environment with no owner mounts, owner credentials, Builds, tunnel or production service. The standalone commands describe qualification and source preparation. For routine runs on the owner's installed CI, use the managed workflow below. No guest networking, shared owner files or active-desktop execution is required.
- Node 22.13+, Git for Windows, tar.exe and an existing MSVC x64 Developer PowerShell. Use a clean checkout at the exact approved revision. Prepare fetches the same three accepted research pins only. Before Qualify, externally disconnect the isolated environment; the script refuses observed active non-loopback adapters, rechecks source and pins, and uses existing WorkerJob process lifetime containment. These checks are not standalone proof of OS containment. No new service, key, plugin or global PATH change. Run each phase as a dedicated PowerShell process, not dot-sourced. The isolated environment's provisioning/activation requires separate approval.
- Fixed local operator command contract (examples, NOT executed):
  `powershell.exe -NoProfile -File research/poe2/run-public-windows.ps1 -Phase Prepare -ExpectedRevision <approved-sha> -IsolatedEnvironmentConfirmed`
  After external isolation, in existing x64 MSVC Developer environment:
  `powershell.exe -NoProfile -File research/poe2/run-public-windows.ps1 -Phase Qualify -ExpectedRevision <approved-sha> -IsolatedEnvironmentConfirmed`
- Prepare does not run PoB. Qualify uses Git archives of verified pins, builds matching LuaJIT CLI/DLL/import library via pinned msvcbuild.bat, builds pinned luautf8 with explicit luaopen_utf8 export linked to that import library, never loads unqualified bundled GUI binaries as fallback. Native ABI probe requires Windows/x64 and actual UTF8 module behavior. Source review of pinned LuaJIT and luautf8 is not a Windows compilation result. Native process stdout/deadline/exit and fixed input/source/runtime invariance checked; fresh private scratch per trial. Failed roots retained in the disposable environment, no owner files or persistent build output.
- Run existing initial synthetic native trials and compare original Linux synthetic baseline; then two independent inspections for each fixed Oracle25, Mercenary41, Gemling100, using existing original preflight, complete native readback and exact accepted projected receipt equality. A platform numerical difference is a failed comparison requiring investigation, not justification for an unexplained tolerance. Original public receipts are retained at full precision. Windows output is a separate local typed record, never the enrolled Linux receipt or a new production MCP schema. Full Windows engine regression, matching GUI, actual 1.0 data, arbitrary imports/mutations, general REIMPORT and LIVE remain separately gated.

## Offline transfer to an existing isolated Windows environment

Keep an already disconnected VM disconnected. A new VM, hosted workflow, persistent CI service, or network reconfiguration is not a prerequisite. One-time use of the environment requires owner approval and confirmation of prerequisites. Do not borrow another project's CI identity or secrets. The original preparation was source-only; actual one-time qualification evidence is linked below. This procedure does not authorize new provisioning.

For an offline target, source preparation and execution are distinct: use an approved separate source-only staging checkout on a connected machine to fetch the exact tested project revision and the three fixed public upstream revisions listed in run-public-windows.ps1. Do not run fetched native code or falsely attest an isolated runtime there. Use the existing operator offline-transfer procedure to copy the clean project and the three clean Git source directories (including .git metadata and exact bytes) into a new, short, writable guest checkout and workspace/poe2-win-qualification/<exact-tested-sha>/sources/{pob,jit,utf}. No owner files or credentials included. Existing Qualify does not require that its Prepare phase ran inside that guest; it verifies the staged HEADs and worktrees. Do not reconnect the guest for Prepare. Use the actual approved revision, not a later documentation-only successor.

Static path inventory at ae89891f432a48390bf790669214f71ddae11d0d and the existing three pins found no case-fold collisions, reserved Windows names, symlinks or gitlinks in the complete trees. Longest PoB2 relative path 108 characters; an example short C:\PoB2Q checkout produces a 237-character deepest tracked fresh-case path in the current layout. Choose a short writable root; no global long-path configuration change required by this observation.

Read-only prerequisite observation in the selected guest (PowerShell 5.1, not an installation):

```powershell
$vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
$installs = @(if (Test-Path -LiteralPath $vswhere) {
    & $vswhere -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
})
"MSVC_X64_CANDIDATE=$($installs.Count -gt 0)"
"ACTIVE_NON_LOOPBACK=$(@([Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() | Where-Object { $_.OperationalStatus -eq 'Up' -and $_.NetworkInterfaceType -ne 'Loopback' }).Count)"
foreach ($name in @('node.exe','git.exe','tar.exe')) {
    "$name=$([bool](Get-Command $name -ErrorAction SilentlyContinue))"
}
```

The compiler discovery marker is not proof of successful x64 compilation; existing Developer environment and actual ABI/native tests remain required. If no compiler is found, evaluate a reviewed offline build/staging alternative before installing anything.

## Managed workflow

The `windows-poe2-fixed` job uses this exact qualification in the shared VM CI. It needs an enrolled PoB standard account in the disconnected Windows VM, protected transfer of the same fixed Git pins and an existing MSVC toolchain. The host independently compares the complete public cases with the accepted baselines. The Windows job can run during the Linux jobs. No new MCP methods are involved. The installed controller ran this route automatically for `d0ec10d6f7e687fd30a382e21c1382f73097db46`. The native Windows receipt is `fe5b2e06-4062-44ce-acb2-d98e6ad1fc9b` in attempt `ee15a866-986a-42fd-87ee-998474879ab8`. All three full baseline comparisons passed. Cancellation after native launch waits for the process outcome.

## Verification status

Exact tested source ae89891f432a48390bf790669214f71ddae11d0d: real Linux synthetic/campaign/endgame and real Windows fixed public read-only acceptance PASS. [Linux evidence](https://github.com/telldrasilo/PoB-Lab/issues/44#issuecomment-7548175238); [actual Windows operator receipt, complete baseline comparison and integration proposal](https://github.com/telldrasilo/PoB-Lab/issues/44#issuecomment-7551611013). Windows prerequisite, MSVC x64, ABI, synthetic and all three public repeats passed with identical Linux projections; no new runtime deployment. No repeat absent relevant change. Full Windows engine regression, arbitrary imports/mutations, general REIMPORT, GUI, LIVE and actual game 1.0 remain unverified. Next: separately approved compatible existing-gateway integration preparation, not new tooling or CI enrollment.
