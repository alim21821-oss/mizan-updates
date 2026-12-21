# Runs on the owner's computer every morning (Windows Task Scheduler).
# sjc.iq refuses requests from cloud servers, so the fetch happens here; GitHub only hosts the result
# and opens an issue for the owner (.github/workflows/notify.yml).
# Usage: powershell -File daily.ps1 [pages-per-category]
param([int]$Pages = 2)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
Start-Transcript -Path "$PSScriptRoot\daily.log" -Force | Out-Null
try {
  git pull --ff-only --quiet
  if (-not (Test-Path node_modules)) { npm ci --silent }
  $env:MIZAN_SIGN_KEY = (Get-Content "$env:USERPROFILE\.mizan\update-sign-key.txt")[1].Trim()
  Remove-Item report.md -ErrorAction SilentlyContinue
  node tools/updates/fetch.ts site $Pages
  if ($LASTEXITCODE -ne 0) { throw "fetch failed ($LASTEXITCODE)" }
  if (Test-Path report.md) { Move-Item report.md reports\latest.md -Force }
  # The manifest is re-signed every day, so there is always something to publish.
  git add site reports
  git commit --quiet -m "Rulings $(Get-Date -Format yyyy-MM-dd)"
  git push --quiet
} finally {
  Remove-Item Env:\MIZAN_SIGN_KEY -ErrorAction SilentlyContinue
  Stop-Transcript | Out-Null
}
