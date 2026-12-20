param(
  [switch]$Migrate,
  [switch]$NoWait
)

$ErrorActionPreference = "Continue"
$RootDir = Split-Path -Parent $PSScriptRoot
$ApiDir = Join-Path $RootDir "campusdesk-api"
$FrontendDir = Join-Path $RootDir "campusdesk-demo"
$HelpBotDir = Join-Path $RootDir "helpbot-service"
$HelpBotBackendDir = Join-Path $HelpBotDir "backend"
$LogDir = Join-Path $RootDir ".dev-logs"
$PidDir = Join-Path $RootDir ".dev-pids"

$Processes = @()
$Readers = @{}

# Pure .NET port bind check (<2ms, zero WMI/CIM/netstat/WinHTTP overhead)
function Test-CanBindPort {
  param([int]$Port)
  $listener = $null
  try {
    $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $Port)
    $listener.Start()
    return $true
  } catch {
    return $false
  } finally {
    if ($listener) { try { $listener.Stop() } catch {} }
  }
}

function Get-FreePortInstant {
  param([int]$StartPort, [int[]]$Reserved = @())
  for ($p = $StartPort + 1; $p -le ($StartPort + 50); $p++) {
    if ($Reserved -contains $p) { continue }
    if (Test-CanBindPort -Port $p) { return $p }
  }
  $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 0)
  $listener.Start()
  $assigned = $listener.LocalEndpoint.Port
  $listener.Stop()
  return $assigned
}

function Stop-SavedDevProcesses {
  if (-not (Test-Path $PidDir)) { return }
  Get-ChildItem -Path $PidDir -Filter "*.pid" -ErrorAction SilentlyContinue | ForEach-Object {
    $pidVal = (Get-Content $_.FullName -ErrorAction SilentlyContinue | Select-Object -First 1)
    if ($pidVal -match '^\d+$') {
      try { Stop-Process -Id ([int]$pidVal) -Force -ErrorAction SilentlyContinue } catch {}
    }
    Remove-Item $_.FullName -Force -ErrorAction SilentlyContinue
  }
}

function Resolve-PortInstant {
  param([string]$Name, [int]$PreferredPort, [int[]]$Reserved = @())
  if (Test-CanBindPort -Port $PreferredPort) {
    return $PreferredPort
  }
  # Fallback immediately (<5ms) if preferred port is still locked by another app/Docker
  $freePort = Get-FreePortInstant -StartPort $PreferredPort -Reserved $Reserved
  Write-Host "[$Name] Port $PreferredPort busy -> switched to free port $freePort" -ForegroundColor Yellow
  return $freePort
}

function Start-LoggedProcess {
  param([string]$Name, [string]$Directory, [string]$FilePath, [string]$Arguments)
  $safeName = $Name -replace '[^a-zA-Z0-9_-]', '-'
  $stdout = Join-Path $LogDir "$safeName.out.log"
  $stderr = Join-Path $LogDir "$safeName.err.log"
  $pidFile = Join-Path $PidDir "$safeName.pid"
  Remove-Item $stdout, $stderr -Force -ErrorAction SilentlyContinue

  try {
    $proc = Start-Process -FilePath $FilePath -ArgumentList $Arguments `
      -WorkingDirectory $Directory -NoNewWindow -PassThru `
      -RedirectStandardOutput $stdout -RedirectStandardError $stderr

    Set-Content -Path $pidFile -Value $proc.Id -Encoding ASCII
    $script:Processes += [pscustomobject]@{
      Name = $Name; Process = $proc; Out = $stdout; Err = $stderr; NotifiedExit = $false
    }
    $script:Readers[$stdout] = 0L
    $script:Readers[$stderr] = 0L
    return $true
  } catch {
    Write-Warning "[$Name] Launch failed: $($_.Exception.Message)"
    return $false
  }
}

function Show-NewLogLines {
  param([string]$Path, [string]$Service)
  if (-not (Test-Path $Path)) { return }
  $stream = $null
  try {
    $stream = [System.IO.File]::Open($Path, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite)
    $offset = [long]$script:Readers[$Path]
    if ($stream.Length -lt $offset) { $offset = 0 }
    [void]$stream.Seek($offset, [System.IO.SeekOrigin]::Begin)
    $reader = [System.IO.StreamReader]::new($stream)
    while (($line = $reader.ReadLine()) -ne $null) {
      if ($line.Trim().Length -gt 0) {
        Write-Host "[$Service] $line"
      }
    }
    $script:Readers[$Path] = $stream.Position
    $reader.Dispose()
    $stream = $null
  } catch {} finally {
    if ($stream) { $stream.Dispose() }
  }
}

New-Item -ItemType Directory -Path $LogDir -Force | Out-Null
New-Item -ItemType Directory -Path $PidDir -Force | Out-Null

# 1. Stop any previous dev processes we started (instant, no WMI/netstat)
Stop-SavedDevProcesses

# 2. Resolve npm.cmd
$npmCmd = Get-Command npm.cmd -ErrorAction SilentlyContinue
if (-not $npmCmd) { $npmCmd = Get-Command npm -ErrorAction SilentlyContinue }
if (-not $npmCmd) {
  Write-Host "[ERROR] Node.js / npm not found in PATH." -ForegroundColor Red
  exit 1
}

# 3. Ensure .env files exist and fix stale PORT=8100 -> 4000
foreach ($dir in @($ApiDir, $FrontendDir)) {
  $envFile = Join-Path $dir ".env"
  $example = Join-Path $dir ".env.example"
  if (-not (Test-Path $envFile) -and (Test-Path $example)) {
    Copy-Item $example $envFile
  }
}
$apiEnvPath = Join-Path $ApiDir ".env"
if (Test-Path $apiEnvPath) {
  $raw = Get-Content $apiEnvPath -Raw
  if ($raw -match '(?m)^PORT=8100\s*$') {
    Set-Content -Path $apiEnvPath -Value (($raw -replace '(?m)^PORT=8100\s*$', 'PORT=4000') -replace '127\.0\.0\.1:8100', '127.0.0.1:4000') -NoNewline
  }
}

# 4. Install dependencies only if node_modules missing
if ((Test-Path $ApiDir) -and -not (Test-Path (Join-Path $ApiDir "node_modules"))) {
  Write-Host "[CampusDesk] Installing campusdesk-api packages..." -ForegroundColor Yellow
  Push-Location $ApiDir; & $npmCmd.Source install; Pop-Location
}
if ((Test-Path $ApiDir) -and -not (Test-Path (Join-Path $ApiDir "node_modules\.prisma\client"))) {
  Write-Host "[CampusDesk] Generating Prisma Client..." -ForegroundColor Yellow
  Push-Location $ApiDir; & $npmCmd.Source exec -- prisma generate; Pop-Location
}
if ((Test-Path $FrontendDir) -and -not (Test-Path (Join-Path $FrontendDir "node_modules"))) {
  Write-Host "[CampusDesk] Installing campusdesk-demo packages..." -ForegroundColor Yellow
  Push-Location $FrontendDir; & $npmCmd.Source install; Pop-Location
}

# 5. Optional migrate/seed only when -Migrate is passed
if ($Migrate -and (Test-Path $ApiDir)) {
  Write-Host "[Database] Running Prisma migrate deploy and seed..." -ForegroundColor Yellow
  Push-Location $ApiDir
  & $npmCmd.Source exec -- prisma migrate deploy
  if ($LASTEXITCODE -eq 0) { & $npmCmd.Source run seed }
  Pop-Location
}

# 6. Instant port resolution (<10ms total): uses 4000/5173/8200 if free, else auto-picks free port
$ApiPort = Resolve-PortInstant -Name "Backend" -PreferredPort 4000
$FrontendPort = Resolve-PortInstant -Name "Frontend" -PreferredPort 5173 -Reserved @($ApiPort)
$HelpBotPort = Resolve-PortInstant -Name "HelpBot" -PreferredPort 8200 -Reserved @($ApiPort, $FrontendPort)

# 7. Export matched ports to child processes so Frontend/Backend/CORS always align
$env:HOST = "127.0.0.1"
$env:PORT = "$ApiPort"
$env:CORS_ORIGINS = "http://127.0.0.1:$FrontendPort,http://localhost:$FrontendPort"
$env:HELPBOT_INTERNAL_URL = "http://127.0.0.1:$HelpBotPort"
$env:HELPBOT_PUBLIC_BRIDGE_URL = "http://127.0.0.1:$ApiPort/helpbot"
$env:VITE_GRAPHQL_URL = "http://127.0.0.1:$ApiPort/graphql"
$env:VITE_API_BASE_URL = "http://127.0.0.1:$ApiPort/api"
$env:VITE_HELPBOT_BRIDGE_URL = "http://127.0.0.1:$ApiPort/helpbot"
$env:VITE_DEV_API_PROXY = "http://127.0.0.1:$ApiPort"

try {
  # Start Backend & Frontend directly inside this VS Code terminal (no new windows)
  if (Test-Path $ApiDir) {
    [void](Start-LoggedProcess -Name "Backend" -Directory $ApiDir -FilePath $npmCmd.Source -Arguments "run dev")
  }
  if (Test-Path $FrontendDir) {
    [void](Start-LoggedProcess -Name "Frontend" -Directory $FrontendDir -FilePath $npmCmd.Source -Arguments "exec -- vite --host 127.0.0.1 --port $FrontendPort --strictPort")
  }

  # Optional HelpBot (only if local venv exists, zero startup delay)
  $helpbotVenvPy = Join-Path $HelpBotDir ".venv\Scripts\python.exe"
  $helpbotState = "SKIPPED (optional)"
  if ((Test-Path (Join-Path $HelpBotBackendDir "app\main.py")) -and (Test-Path $helpbotVenvPy)) {
    if (Start-LoggedProcess -Name "HelpBot" -Directory $HelpBotBackendDir -FilePath $helpbotVenvPy -Arguments "-m uvicorn app.main:app --host 127.0.0.1 --port $HelpBotPort") {
      $helpbotState = "STARTING on :$HelpBotPort"
    }
  }

  # Print URLs immediately (<1 second)
  Write-Host ""
  Write-Host "============================================================" -ForegroundColor Green
  Write-Host "  CampusDesk Local URLs (Single VS Code Terminal)" -ForegroundColor Green
  Write-Host "============================================================" -ForegroundColor Green
  Write-Host "  Frontend (React):   http://127.0.0.1:$FrontendPort" -ForegroundColor White
  Write-Host "  Backend (GraphQL):  http://127.0.0.1:$ApiPort/graphql" -ForegroundColor White
  Write-Host "  Backend Health:     http://127.0.0.1:$ApiPort/api/health" -ForegroundColor Gray
  Write-Host "  HelpBot Bridge:     http://127.0.0.1:$ApiPort/helpbot  [$helpbotState]" -ForegroundColor Gray
  Write-Host "------------------------------------------------------------" -ForegroundColor DarkGray
  Write-Host "  Demo Login:         hod.admin / HodPass@2026" -ForegroundColor Cyan
  Write-Host "  Keep this terminal OPEN while using the app (Ctrl+C to stop)." -ForegroundColor Yellow
  Write-Host "============================================================" -ForegroundColor Green
  Write-Host ""

  if ($NoWait -or $Processes.Count -eq 0) { exit 0 }

  # Stream live logs in this single VS Code terminal until Ctrl+C
  while ($true) {
    $alive = 0
    foreach ($entry in @($Processes)) {
      Show-NewLogLines -Path $entry.Out -Service $entry.Name
      Show-NewLogLines -Path $entry.Err -Service $entry.Name
      $entry.Process.Refresh()
      if (-not $entry.Process.HasExited) {
        $alive++
      } elseif (-not $entry.NotifiedExit) {
        $entry.NotifiedExit = $true
        Write-Warning "[$($entry.Name)] Exited (code $($entry.Process.ExitCode)). Other services remain running."
      }
    }
    if ($alive -eq 0) { break }
    Start-Sleep -Milliseconds 300
  }
} finally {
  if (-not $NoWait -and $Processes.Count -gt 0) {
    Write-Host "`n[CampusDesk] Stopping services..." -ForegroundColor Yellow
    foreach ($entry in $Processes) {
      try {
        $entry.Process.Refresh()
        if (-not $entry.Process.HasExited) {
          & taskkill.exe /PID $entry.Process.Id /T /F 2>$null | Out-Null
        }
      } catch {}
    }
    Write-Host "[CampusDesk] Stopped." -ForegroundColor Green
  }
}
