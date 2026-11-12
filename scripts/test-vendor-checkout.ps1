# Offline, synthetic regression test for vendor checkout safety.
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'vendor-checkout.ps1')

function Invoke-Git {
  param([string[]]$ArgsList)
  & git @ArgsList | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Git fixture setup failed: $($ArgsList -join ' ')" }
}

$root = Join-Path ([System.IO.Path]::GetTempPath()) ("poblab-checkout-" + [guid]::NewGuid().ToString('N'))
$seed = Join-Path $root 'seed'
$remote = Join-Path $root 'remote.git'
$incomplete = Join-Path $root 'incomplete'
$normal = Join-Path $root 'normal'
New-Item -Path $root -ItemType Directory -Force | Out-Null
try {
  Invoke-Git -ArgsList @('init', '--initial-branch=main', $seed)
  Invoke-Git -ArgsList @('-C', $seed, 'config', 'user.email', 'test@example.invalid')
  Invoke-Git -ArgsList @('-C', $seed, 'config', 'user.name', 'PoB Lab CI')
  Set-Content -LiteralPath (Join-Path $seed 'README.md') -Value 'synthetic pinned checkout' -Encoding ascii
  Invoke-Git -ArgsList @('-C', $seed, 'add', 'README.md')
  Invoke-Git -ArgsList @('-C', $seed, 'commit', '-m', 'fixture')
  $sha = (& git -C $seed rev-parse HEAD).Trim()
  if ($LASTEXITCODE -ne 0) { throw 'Could not resolve fixture SHA' }
  Invoke-Git -ArgsList @('init', '--bare', $remote)
  Invoke-Git -ArgsList @('-C', $seed, 'remote', 'add', 'origin', $remote)
  Invoke-Git -ArgsList @('-C', $seed, 'push', 'origin', 'HEAD:main')
  Invoke-Git -ArgsList @('--git-dir', $remote, 'symbolic-ref', 'HEAD', 'refs/heads/main')

  # Reproduces the user's interrupted --no-checkout clone.
  Invoke-Git -ArgsList @('clone', '--no-checkout', $remote, $incomplete)
  if (Test-Path (Join-Path $incomplete 'README.md')) { throw 'Fixture unexpectedly has checked-out files' }
  $result = Ensure-PinnedCheckout -Directory $incomplete -Remote $remote -Commit $sha
  if ($result -ne $incomplete -or -not (Test-Path (Join-Path $incomplete 'README.md'))) {
    throw 'Incomplete clone was not safely repaired'
  }
  $status = @(& git -C $incomplete status --porcelain)
  if ($status.Count -gt 0) { throw 'Repaired checkout remains dirty' }

  # Idempotent: a complete checkout can be prepared again.
  $repeat = Ensure-PinnedCheckout -Directory $incomplete -Remote $remote -Commit $sha
  if ($repeat -ne $incomplete) { throw 'Idempotent checkout returned unexpected path' }

  # New clone uses normal checkout and matches the pin.
  $fresh = Ensure-PinnedCheckout -Directory $normal -Remote $remote -Commit $sha
  if ($fresh -ne $normal -or -not (Test-Path (Join-Path $normal 'README.md'))) {
    throw 'Normal clone failed'
  }

  # A genuinely modified checkout must never be overwritten.
  Set-Content -LiteralPath (Join-Path $incomplete 'README.md') -Value 'user edit' -Encoding ascii
  $rejected = $false
  try {
    $unused = Ensure-PinnedCheckout -Directory $incomplete -Remote $remote -Commit $sha
  } catch {
    if ($_.Exception.Message -match 'Local upstream changes detected') { $rejected = $true }
    else { throw }
  }
  if (-not $rejected) { throw 'Modified checkout was not rejected' }
  if ((Get-Content -LiteralPath (Join-Path $incomplete 'README.md') -Raw).Trim() -ne 'user edit') {
    throw 'Local modification was overwritten'
  }
  Write-Host 'Vendor checkout regression passed: interrupted clone, fresh clone, idempotence, dirty-file protection.'
} finally {
  Remove-Item -LiteralPath $root -Force -Recurse -ErrorAction SilentlyContinue
}
