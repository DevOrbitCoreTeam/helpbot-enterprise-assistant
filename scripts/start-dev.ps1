$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $PSScriptRoot

Write-Host "[CampusDesk] Starting Node GraphQL API (:4000)..."
Start-Process -WorkingDirectory (Join-Path $RootDir "campusdesk-api") -FilePath "npm" -ArgumentList "run", "dev"

Write-Host "[CampusDesk] Starting React Frontend (:5173)..."
Start-Process -WorkingDirectory (Join-Path $RootDir "campusdesk-demo") -FilePath "npm" -ArgumentList "run", "dev"

$HelpBotDir = Join-Path $RootDir "helpbot-service"
if (Test-Path (Join-Path $HelpBotDir "app\main.py")) {
  Write-Host "[CampusDesk] Starting HelpBot privately on 127.0.0.1:8200..."
  Start-Process -WorkingDirectory $HelpBotDir -FilePath "python" -ArgumentList "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8200"
}

Write-Host "CampusDesk Frontend: http://127.0.0.1:5173"
Write-Host "CampusDesk GraphQL:  http://127.0.0.1:4000/graphql"
Write-Host "HelpBot Bridge:      http://127.0.0.1:4000/helpbot"
