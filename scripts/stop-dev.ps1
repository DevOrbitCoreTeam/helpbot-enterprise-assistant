$ErrorActionPreference = "Continue"
$RootDir = Split-Path -Parent $PSScriptRoot
$PidDir = Join-Path $RootDir ".dev-pids"

if (Test-Path $PidDir) {
  Get-ChildItem -Path $PidDir -Filter "*.pid" | ForEach-Object {
    $pidVal = (Get-Content $_.FullName -ErrorAction SilentlyContinue | Select-Object -First 1)
    if ($pidVal -match '^\d+$') {
      & taskkill.exe /PID $pidVal /T /F 2>$null | Out-Null
      Write-Host "[CampusDesk] Stopped $($_.BaseName) (PID $pidVal)" -ForegroundColor Yellow
    }
    Remove-Item $_.FullName -Force -ErrorAction SilentlyContinue
  }
}

foreach ($port in @(4000, 5173, 8200)) {
  try {
    $conns = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
    foreach ($c in $conns) {
      if ($c.OwningProcess -and $c.OwningProcess -gt 4) {
        & taskkill.exe /PID $c.OwningProcess /T /F 2>$null | Out-Null
        Write-Host "[CampusDesk] Freed port $port (PID $($c.OwningProcess))" -ForegroundColor Yellow
      }
    }
  } catch {}
}

Write-Host "[CampusDesk] Local development services stopped." -ForegroundColor Green
