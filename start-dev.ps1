# Fast single-terminal launcher for CampusDesk in VS Code (no external windows).
param(
  [switch]$Migrate,
  [switch]$NoWait
)
$ErrorActionPreference = "Continue"
& (Join-Path $PSScriptRoot "scripts\start-dev.ps1") -Migrate:$Migrate -NoWait:$NoWait
