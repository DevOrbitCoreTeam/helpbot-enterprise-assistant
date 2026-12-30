param(
  [switch]$Migrate,
  [switch]$SkipMigrate,
  [switch]$NoWait
)

$ErrorActionPreference = "Continue"
$RootDir = Split-Path -Parent $PSScriptRoot
$ApiDir = Join-Path $RootDir "campusdesk-api"
$FrontendDir = Join-Path $RootDir "campusdesk-demo"
$HelpBotDir = Join-Path $RootDir "helpbot-service"
$HelpBotBackendDir = Join-Path $HelpBotDir "backend"
$ComposeLocalFile = Join-Path $RootDir "infrastructure\docker-compose.local.yml"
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

# Pure .NET TCP connectivity check (used for MySQL readiness without extra tools)
function Test-TcpPortOpen {
  param(
    [string]$TargetHost = "127.0.0.1",
    [int]$Port = 3306,
    [int]$TimeoutMs = 500
  )
  $client = $null
  try {
    $client = [System.Net.Sockets.TcpClient]::new()
    $iar = $client.BeginConnect($TargetHost, $Port, $null, $null)
    if ($iar.AsyncWaitHandle.WaitOne($TimeoutMs, $false)) {
      $client.EndConnect($iar)
      return $true
    }
    return $false
  } catch {
    return $false
  } finally {
    if ($client) { try { $client.Close() } catch {} }
  }
}

function Get-DatabaseTargetFromEnv {
  param([string]$EnvPath)
  $result = [pscustomobject]@{
    Host = "127.0.0.1"
    Port = 3306
    Database = "campusdesk_dev"
    RawUrl = ""
  }
  if (-not (Test-Path $EnvPath)) { return $result }
  $lines = Get-Content $EnvPath -ErrorAction SilentlyContinue
  foreach ($line in $lines) {
    if ($line -match '^\s*DATABASE_URL\s*=\s*(.+)$') {
      $val = $Matches[1].Trim().Trim('"').Trim("'")
      $result.RawUrl = $val
      try {
        $uri = [System.Uri]$val
        if ($uri.Host) { $result.Host = $uri.Host }
        if ($uri.Port -gt 0) { $result.Port = $uri.Port }
        $db = $uri.AbsolutePath.TrimStart('/')
        if ($db) { $result.Database = $db }
      } catch {}
      break
    }
  }
  return $result
}

function Ensure-LocalMySqlReady {
  param([pscustomobject]$DbTarget)

  $targetLabel = "$($DbTarget.Host):$($DbTarget.Port)/$($DbTarget.Database)"
  if (Test-TcpPortOpen -TargetHost $DbTarget.Host -Port $DbTarget.Port -TimeoutMs 600) {
    Write-Host "[MySQL] Connected -> $targetLabel" -ForegroundColor Green
    return [pscustomobject]@{ Connected = $true; StatusText = "CONNECTED ($targetLabel)" }
  }

  Write-Host "[MySQL] Not listening on $targetLabel." -ForegroundColor Yellow

  $isLocalHost = ($DbTarget.Host -eq "127.0.0.1" -or $DbTarget.Host -eq "localhost")
  if ($isLocalHost -and (Test-Path $ComposeLocalFile)) {
    $dockerCmd = Get-Command docker -ErrorAction SilentlyContinue
    if ($dockerCmd) {
      & $dockerCmd.Source info *> $null
      if ($LASTEXITCODE -eq 0) {
        Write-Host "[MySQL] Starting local MySQL container via Docker Compose..." -ForegroundColor Yellow
        & $dockerCmd.Source compose -f $ComposeLocalFile up -d mysql
        if ($LASTEXITCODE -eq 0) {
          $maxWaitSeconds = 60
          $elapsed = 0
          while ($elapsed -lt $maxWaitSeconds) {
            if (Test-TcpPortOpen -TargetHost $DbTarget.Host -Port $DbTarget.Port -TimeoutMs 600) {
              Start-Sleep -Seconds 2
              Write-Host "[MySQL] Ready -> $targetLabel (started in ${elapsed}s)" -ForegroundColor Green
              return [pscustomobject]@{ Connected = $true; StatusText = "CONNECTED via Docker ($targetLabel)" }
            }
            if (($elapsed % 5) -eq 0) {
              Write-Host "[MySQL] Waiting for MySQL to accept connections... (${elapsed}s/${maxWaitSeconds}s)" -ForegroundColor DarkGray
            }
            Start-Sleep -Seconds 1
            $elapsed++
          }
          Write-Host "[MySQL] Timed out waiting for Docker MySQL on $targetLabel after ${maxWaitSeconds}s." -ForegroundColor Red
        } else {
          Write-Host "[MySQL] Failed to start Docker Compose MySQL service." -ForegroundColor Red
        }
      } else {
        Write-Host "[MySQL] Docker daemon is not running (cannot auto-start MySQL container)." -ForegroundColor Red
      }
    } else {
      Write-Host "[MySQL] Docker CLI not found in PATH (cannot auto-start MySQL container)." -ForegroundColor Yellow
    }
  }

  Write-Host "------------------------------------------------------------" -ForegroundColor Red
  Write-Host "[MySQL] CONNECTION FAILED -> $targetLabel" -ForegroundColor Red
  Write-Host "[MySQL] Fix: Start Docker Desktop and re-run .\start-dev.ps1," -ForegroundColor Yellow
  Write-Host "             OR start your local MySQL 8 service on $($DbTarget.Host):$($DbTarget.Port)," -ForegroundColor Yellow
  Write-Host "             OR update DATABASE_URL in campusdesk-api\.env." -ForegroundColor Yellow
  Write-Host "------------------------------------------------------------" -ForegroundColor Red
  return [pscustomobject]@{ Connected = $false; StatusText = "DISCONNECTED ($targetLabel)" }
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
foreach ($dir in @($ApiDir, $FrontendDir, $HelpBotDir)) {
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
$apiModulesMissing = (-not (Test-Path (Join-Path $ApiDir "node_modules"))) -or
  (-not (Test-Path (Join-Path $ApiDir "node_modules\prisma\build\index.js"))) -or
  (-not (Test-Path (Join-Path $ApiDir "node_modules\tsx\dist\cli.mjs")))
if ((Test-Path $ApiDir) -and $apiModulesMissing) {
  Write-Host "[CampusDesk] Installing/repairing campusdesk-api packages..." -ForegroundColor Yellow
  Push-Location $ApiDir; & $npmCmd.Source install; Pop-Location
}
if (Test-Path $ApiDir) {
  $prismaNeedsGenerate = -not (Test-Path (Join-Path $ApiDir "node_modules\.prisma\client\schema.prisma"))
  if (-not $prismaNeedsGenerate) {
    $nodeCmdCheck = Get-Command node -ErrorAction SilentlyContinue
    if ($nodeCmdCheck) {
      Push-Location $ApiDir
      & $nodeCmdCheck.Source -e "const { PrismaClient } = require('@prisma/client'); new PrismaClient();" *> $null
      if ($LASTEXITCODE -ne 0) { $prismaNeedsGenerate = $true }
      Pop-Location
    }
  }
  if ($prismaNeedsGenerate) {
    Write-Host "[CampusDesk] Generating Prisma Client..." -ForegroundColor Yellow
    Push-Location $ApiDir; & $npmCmd.Source exec -- prisma generate; Pop-Location
  }
}
if ((Test-Path $FrontendDir) -and -not (Test-Path (Join-Path $FrontendDir "node_modules"))) {
  Write-Host "[CampusDesk] Installing campusdesk-demo packages..." -ForegroundColor Yellow
  Push-Location $FrontendDir; & $npmCmd.Source install; Pop-Location
}

# 5. Verify MySQL is reachable (auto-starts Docker Compose MySQL if available)
$dbTarget = Get-DatabaseTargetFromEnv -EnvPath $apiEnvPath
$mysqlState = Ensure-LocalMySqlReady -DbTarget $dbTarget

# 6. Auto-apply pending Prisma migrations and seed empty dev DB when MySQL is connected
if ($mysqlState.Connected -and (Test-Path $ApiDir) -and (-not $SkipMigrate)) {
  Write-Host "[Database] Checking Prisma migrations..." -ForegroundColor Yellow
  Push-Location $ApiDir
  & $npmCmd.Source exec -- prisma migrate deploy
  if ($LASTEXITCODE -eq 0) {
    $shouldSeed = $Migrate.IsPresent
    if (-not $shouldSeed) {
      $nodeCmd = Get-Command node -ErrorAction SilentlyContinue
      if ($nodeCmd) {
        $userCountOut = & $nodeCmd.Source -e "const { PrismaClient } = require('@prisma/client'); const p = new PrismaClient(); p.user.count().then((c) => { console.log(c); return p.`$disconnect(); }).catch(() => { console.log(-1); process.exit(0); });" 2>$null
        $parsedCount = ($userCountOut | Select-Object -Last 1)
        if ($parsedCount -match '^0$') {
          Write-Host "[Database] Users table is empty -> running idempotent dev seed..." -ForegroundColor Yellow
          $shouldSeed = $true
        }
      }
    }
    if ($shouldSeed) {
      & $npmCmd.Source run seed
    }
  } else {
    Write-Host "[Database] Prisma migrate deploy failed (exit $LASTEXITCODE). Check MySQL credentials/permissions in campusdesk-api\.env." -ForegroundColor Red
  }
  Pop-Location
}

# 7. Instant port resolution (<10ms total): uses 4000/5173/8200 if free, else auto-picks free port
$ApiPort = Resolve-PortInstant -Name "Backend" -PreferredPort 4000
$FrontendPort = Resolve-PortInstant -Name "Frontend" -PreferredPort 5173 -Reserved @($ApiPort)
$HelpBotPort = Resolve-PortInstant -Name "HelpBot" -PreferredPort 8200 -Reserved @($ApiPort, $FrontendPort)

# 8. Export matched ports to child processes so Frontend/Backend/CORS always align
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

  # Required HelpBot service: auto-create .venv and install requirements if missing
  $helpbotVenvPy = Join-Path $HelpBotDir ".venv\Scripts\python.exe"
  $helpbotMain = Join-Path $HelpBotBackendDir "app\main.py"
  $helpbotReq = Join-Path $HelpBotDir "requirements.txt"
  $helpbotState = "FAILED (see errors above)"
  $helpbotOk = $false

  if (Test-Path $helpbotMain) {
    if (-not (Test-Path $helpbotVenvPy)) {
      $sysPy = Get-Command python -ErrorAction SilentlyContinue
      $sysPyArgs = @()
      if (-not $sysPy) {
        $sysPy = Get-Command py -ErrorAction SilentlyContinue
        if ($sysPy) { $sysPyArgs = @("-3") }
      }
      if (-not $sysPy) {
        $sysPy = Get-Command python3 -ErrorAction SilentlyContinue
      }
      if ($sysPy) {
        Write-Host "[HelpBot] Creating Python virtual environment (.venv)..." -ForegroundColor Yellow
        & $sysPy.Source @sysPyArgs -m venv (Join-Path $HelpBotDir ".venv")
      } else {
        Write-Host "[HelpBot] ERROR: Python 3 not found in PATH. Install Python 3.10+ to run the HelpBot widget." -ForegroundColor Red
        $helpbotState = "FAILED (Python 3 missing)"
      }
    }

    if (Test-Path $helpbotVenvPy) {
      & $helpbotVenvPy -c "import fastapi, uvicorn" *> $null
      if ($LASTEXITCODE -ne 0) {
        if (Test-Path $helpbotReq) {
          Write-Host "[HelpBot] Installing HelpBot Python dependencies..." -ForegroundColor Yellow
          & $helpbotVenvPy -m pip install --disable-pip-version-check -r $helpbotReq
        }
      }
      & $helpbotVenvPy -c "import fastapi, uvicorn" *> $null
      if ($LASTEXITCODE -eq 0) {
        if (Start-LoggedProcess -Name "HelpBot" -Directory $HelpBotBackendDir -FilePath $helpbotVenvPy -Arguments "-m uvicorn app.main:app --host 127.0.0.1 --port $HelpBotPort") {
          $helpbotState = "STARTING on :$HelpBotPort"
          $helpbotOk = $true
        }
      } else {
        Write-Host "[HelpBot] ERROR: HelpBot dependencies (fastapi/uvicorn) failed to install." -ForegroundColor Red
        $helpbotState = "FAILED (pip install error)"
      }
    }
  } else {
    Write-Host "[HelpBot] ERROR: Missing helpbot-service\backend\app\main.py." -ForegroundColor Red
    $helpbotState = "FAILED (missing main.py)"
  }

  # Print URLs and MySQL status immediately
  $bannerColor = if ($mysqlState.Connected) { "Green" } else { "Yellow" }
  $mysqlColor = if ($mysqlState.Connected) { "Green" } else { "Red" }
  Write-Host ""
  Write-Host "============================================================" -ForegroundColor $bannerColor
  Write-Host "  CampusDesk Local URLs (Single VS Code Terminal)" -ForegroundColor $bannerColor
  Write-Host "============================================================" -ForegroundColor $bannerColor
  Write-Host "  MySQL Database:     $($mysqlState.StatusText)" -ForegroundColor $mysqlColor
  Write-Host "  Frontend (React):   http://127.0.0.1:$FrontendPort" -ForegroundColor White
  Write-Host "  Backend (GraphQL):  http://127.0.0.1:$ApiPort/graphql" -ForegroundColor White
  Write-Host "  Backend Ready:      http://127.0.0.1:$ApiPort/api/ready" -ForegroundColor Gray
  $helpbotColor = if ($helpbotOk) { "Green" } else { "Red" }
  Write-Host "  HelpBot Bridge:     http://127.0.0.1:$ApiPort/helpbot  [$helpbotState]" -ForegroundColor $helpbotColor
  Write-Host "------------------------------------------------------------" -ForegroundColor DarkGray
  Write-Host "  Demo Login:         hod.admin / HodPass@2026" -ForegroundColor Cyan
  Write-Host "  Keep this terminal OPEN while using the app (Ctrl+C to stop)." -ForegroundColor Yellow
  Write-Host "============================================================" -ForegroundColor $bannerColor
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
