param(
  [string]$ApiUrl = "http://127.0.0.1:4000",
  [string]$FrontendUrl = "http://127.0.0.1:5173"
)
$ErrorActionPreference = "Stop"

Write-Host "Checking API health..."
Invoke-RestMethod -Uri "$ApiUrl/api/health" | ConvertTo-Json -Compress

Write-Host "Checking Frontend..."
$fe = Invoke-WebRequest -Uri $FrontendUrl -UseBasicParsing
Write-Host "Frontend HTTP $($fe.StatusCode)"

Write-Host "Checking HelpBot bridge rejects unauthenticated requests..."
try {
  Invoke-WebRequest -Uri "$ApiUrl/helpbot/api/chat" -Method Post -ContentType "application/json" -Body '{"message":"ping"}' -UseBasicParsing | Out-Null
  throw "Expected HTTP 401 from unauthenticated HelpBot bridge"
} catch {
  if ($_.Exception.Response.StatusCode.value__ -ne 401) {
    throw $_
  }
  Write-Host "OK: Unauthenticated HelpBot bridge rejected with HTTP 401."
}
