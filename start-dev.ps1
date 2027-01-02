# Fast single-terminal launcher for CampusDesk in VS Code (no external windows).
param(
  [switch]$Migrate,
  [switch]$SkipMigrate,
  [switch]$NoWait,
  [switch]$NoWatch
)
$ErrorActionPreference = "Continue"
& (Join-Path $PSScriptRoot "scripts\start-dev.ps1") -Migrate:$Migrate -SkipMigrate:$SkipMigrate -NoWait:$NoWait -NoWatch:$NoWatch
