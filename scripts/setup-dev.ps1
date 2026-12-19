$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $PSScriptRoot

Write-Host "[CampusDesk] Installing campusdesk-api dependencies..."
Push-Location (Join-Path $RootDir "campusdesk-api")
npm install
if (-not (Test-Path ".env")) { Copy-Item ".env.example" ".env" }
npx prisma generate
npx prisma migrate deploy
npx tsx prisma/seed.ts
Pop-Location

Write-Host "[CampusDesk] Installing campusdesk-demo React dependencies..."
Push-Location (Join-Path $RootDir "campusdesk-demo")
npm install
if (-not (Test-Path ".env")) { Copy-Item ".env.example" ".env" }
Pop-Location

Write-Host "[CampusDesk] Setup complete. Run .\scripts\start-dev.ps1 or .\start-dev.ps1"
