# Shared by prepare-upstream.ps1 and the offline regression test.
# Only repairs an incomplete git clone when it has no checked-out files,
# no staged index entries, and no user files outside .git.
function Ensure-PinnedCheckout {
  param(
    [Parameter(Mandatory=$true)][string]$Directory,
    [Parameter(Mandatory=$true)][string]$Remote,
    [Parameter(Mandatory=$true)][string]$Commit
  )

  if (-not (Test-Path -LiteralPath $Directory)) {
    & git clone $Remote $Directory | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Clone failed: $Directory" }
  }

  $gitDir = Join-Path $Directory '.git'
  if (-not (Test-Path -LiteralPath $gitDir)) {
    throw "Not a Git checkout: $Directory"
  }

  $currentRemote = (& git -C $Directory remote get-url origin)
  if ($LASTEXITCODE -ne 0 -or $currentRemote -ne $Remote) {
    throw "Unexpected Git origin: $Directory; refusing to switch revisions"
  }

  $index = @(& git -C $Directory ls-files --stage)
  if ($LASTEXITCODE -ne 0) { throw "Could not inspect Git index: $Directory" }
  $nonGitFiles = @(Get-ChildItem -LiteralPath $Directory -Force |
    Where-Object { $_.Name -ne '.git' })

  # git clone --no-checkout leaves an empty index and an empty worktree,
  # which Git reports as staged deletions. This is NOT a local modification.
  # Restore only this exact state. Never reset a populated worktree.
  if ($index.Count -eq 0 -and $nonGitFiles.Count -eq 0) {
    & git -C $Directory restore --source=HEAD --staged --worktree -- ':/' | Out-Null
    if ($LASTEXITCODE -ne 0) {
      throw "Cannot restore incomplete clone: $Directory"
    }
  }

  $dirty = @(& git -C $Directory status --porcelain --untracked-files=all)
  if ($LASTEXITCODE -ne 0) { throw "Git status failed: $Directory" }
  if ($dirty.Count -gt 0) {
    throw "Local upstream changes detected: $Directory; refusing checkout"
  }

  & git -C $Directory fetch origin $Commit | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Git fetch failed: $Directory" }
  & git -C $Directory switch --detach $Commit | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Git checkout failed: $Directory" }

  return $Directory
}
