param(
  [switch]$Migrate,
  [switch]$SkipMigrate,
  [switch]$NoWait,
  [switch]$NoWatch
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
  param(
    [string]$Name,
    [string]$Directory,
    [string]$FilePath,
    [string]$Arguments,
    [int]$Port = 0
  )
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
    $entry = [pscustomobject]@{
      Name = $Name
      Directory = $Directory
      FilePath = $FilePath
      Arguments = $Arguments
      Port = $Port
      PidFile = $pidFile
      Process = $proc
      Out = $stdout
      Err = $stderr
      NotifiedExit = $false
    }
    $script:Processes = @($script:Processes | Where-Object { $_.Name -ne $Name }) + $entry
    $script:Readers[$stdout] = 0L
    $script:Readers[$stderr] = 0L
    return $true
  } catch {
    Write-Warning "[$Name] Launch failed: $($_.Exception.Message)"
    return $false
  }
}

function Stop-ServiceProcess {
  param([pscustomobject]$Entry)
  if (-not $Entry) { return }
  try {
    $Entry.Process.Refresh()
    if (-not $Entry.Process.HasExited) {
      & taskkill.exe /PID $Entry.Process.Id /T /F 2>$null | Out-Null
    }
  } catch {}
  if ($Entry.PidFile -and (Test-Path $Entry.PidFile)) {
    Remove-Item $Entry.PidFile -Force -ErrorAction SilentlyContinue
  }
  if ($Entry.Port -gt 0) {
    for ($i = 0; $i -lt 20; $i++) {
      if (Test-CanBindPort -Port $Entry.Port) { break }
      Start-Sleep -Milliseconds 150
    }
  }
}

function Restart-LoggedService {
  param([string]$Name)
  $existing = $script:Processes | Where-Object { $_.Name -eq $Name } | Select-Object -First 1
  if (-not $existing) {
    Write-Host "[GitWatch] $Name is not managed in this session -> skipping restart." -ForegroundColor DarkGray
    return $false
  }
  Write-Host "[GitWatch] Restarting $Name on port $($existing.Port)..." -ForegroundColor Yellow
  Stop-ServiceProcess -Entry $existing
  $ok = Start-LoggedProcess -Name $existing.Name -Directory $existing.Directory `
    -FilePath $existing.FilePath -Arguments $existing.Arguments -Port $existing.Port
  if ($ok) {
    Write-Host "[GitWatch] $Name restarted successfully on port $($existing.Port)." -ForegroundColor Green
  } else {
    Write-Host "[GitWatch] Failed to restart $Name. Unaffected services remain running." -ForegroundColor Red
  }
  return $ok
}

function Get-GitState {
  param([string]$GitExe, [string]$RepoDir)
  if (-not $GitExe -or -not (Test-Path (Join-Path $RepoDir ".git"))) { return $null }
  if (Test-Path (Join-Path $RepoDir ".git\index.lock")) { return $null }
  $branch = (& $GitExe -C $RepoDir rev-parse --abbrev-ref HEAD 2>$null | Select-Object -First 1)
  if ($LASTEXITCODE -ne 0 -or -not $branch) { return $null }
  $commit = (& $GitExe -C $RepoDir rev-parse HEAD 2>$null | Select-Object -First 1)
  if ($LASTEXITCODE -ne 0 -or -not $commit) { return $null }
  return [pscustomobject]@{
    Branch = $branch.Trim()
    Commit = $commit.Trim()
  }
}

function Get-GitChangedFiles {
  param([string]$GitExe, [string]$RepoDir, [string]$OldCommit, [string]$NewCommit)
  if ($OldCommit -eq $NewCommit) {
    return [pscustomobject]@{ Ok = $true; Files = @() }
  }
  $out = & $GitExe -C $RepoDir diff --name-only $OldCommit $NewCommit 2>$null
  if ($LASTEXITCODE -ne 0) {
    return [pscustomobject]@{ Ok = $false; Files = @() }
  }
  $files = @()
  foreach ($line in $out) {
    $trimmed = $line.Trim()
    if ($trimmed.Length -gt 0) {
      $files += ($trimmed -replace '\\', '/')
    }
  }
  return [pscustomobject]@{ Ok = $true; Files = $files }
}

function Get-AffectedServicePlan {
  param([string[]]$ChangedFiles)
  $plan = [pscustomobject]@{
    BackendNeedsInstall = $false
    BackendNeedsPrismaGenerate = $false
    BackendNeedsPrismaMigrate = $false
    BackendSchemaOnlyChange = $false
    BackendNeedsRestart = $false
    FrontendNeedsInstall = $false
    FrontendNeedsRestart = $false
    FrontendHasHotReload = $false
    HelpBotNeedsInstall = $false
    HelpBotNeedsRestart = $false
    InfraOrScriptChanged = $false
  }

  $schemaChanged = $false
  foreach ($file in $ChangedFiles) {
    if ($file -like "campusdesk-api/*") {
      if ($file -eq "campusdesk-api/package.json" -or $file -eq "campusdesk-api/package-lock.json") {
        $plan.BackendNeedsInstall = $true
        $plan.BackendNeedsRestart = $true
      } elseif ($file -eq "campusdesk-api/prisma/schema.prisma") {
        $schemaChanged = $true
        $plan.BackendNeedsPrismaGenerate = $true
        $plan.BackendNeedsRestart = $true
      } elseif ($file -like "campusdesk-api/prisma/migrations/*") {
        $plan.BackendNeedsPrismaGenerate = $true
        $plan.BackendNeedsPrismaMigrate = $true
        $plan.BackendNeedsRestart = $true
      } elseif ($file -like "campusdesk-api/src/*" -or $file -like "campusdesk-api/prisma/*" -or $file -like "campusdesk-api/tsconfig*" -or $file -like "campusdesk-api/.env*") {
        $plan.BackendNeedsRestart = $true
      }
    } elseif ($file -like "campusdesk-demo/*") {
      if ($file -eq "campusdesk-demo/package.json" -or $file -eq "campusdesk-demo/package-lock.json") {
        $plan.FrontendNeedsInstall = $true
        $plan.FrontendNeedsRestart = $true
      } elseif ($file -like "campusdesk-demo/vite.config*" -or $file -like "campusdesk-demo/tsconfig*" -or $file -eq "campusdesk-demo/index.html" -or $file -like "campusdesk-demo/.env*") {
        $plan.FrontendNeedsRestart = $true
      } elseif ($file -like "campusdesk-demo/src/*" -or $file -like "campusdesk-demo/public/*") {
        $plan.FrontendHasHotReload = $true
      }
    } elseif ($file -like "helpbot-service/*") {
      if ($file -eq "helpbot-service/requirements.txt") {
        $plan.HelpBotNeedsInstall = $true
        $plan.HelpBotNeedsRestart = $true
      } elseif ($file -like "helpbot-service/backend/*" -or $file -like "helpbot-service/.env*") {
        $plan.HelpBotNeedsRestart = $true
      }
    } elseif ($file -eq "scripts/start-dev.ps1" -or $file -eq "start-dev.ps1" -or $file -like "infrastructure/docker-compose*") {
      $plan.InfraOrScriptChanged = $true
    }
  }

  if ($schemaChanged -and (-not $plan.BackendNeedsPrismaMigrate)) {
    $plan.BackendSchemaOnlyChange = $true
  }
  return $plan
}

function Invoke-SelectiveServiceUpdate {
  param(
    [string]$GitExe,
    [pscustomobject]$PreviousGit,
    [pscustomobject]$CurrentGit,
    [string]$NpmExe,
    [string]$HelpBotVenvPy,
    [string]$HelpBotReq,
    [bool]$MySqlConnected,
    [bool]$SkipDbMigrate
  )

  $oldShort = $PreviousGit.Commit.Substring(0, [Math]::Min(7, $PreviousGit.Commit.Length))
  $newShort = $CurrentGit.Commit.Substring(0, [Math]::Min(7, $CurrentGit.Commit.Length))
  $ts = (Get-Date).ToString("HH:mm:ss")

  Write-Host ""
  Write-Host "============================================================" -ForegroundColor Cyan
  Write-Host "[$ts] [GitWatch] Git change detected: $($PreviousGit.Branch) ($oldShort) -> $($CurrentGit.Branch) ($newShort)" -ForegroundColor Cyan
  Write-Host "============================================================" -ForegroundColor Cyan

  # Brief pause so Git finishes flushing working-tree files before diff/build
  Start-Sleep -Milliseconds 300

  $diffResult = Get-GitChangedFiles -GitExe $GitExe -RepoDir $RootDir -OldCommit $PreviousGit.Commit -NewCommit $CurrentGit.Commit
  if (-not $diffResult.Ok) {
    Write-Host "[GitWatch] Could not compute git diff -> restarting all running services safely." -ForegroundColor Yellow
    [void](Restart-LoggedService -Name "Backend")
    [void](Restart-LoggedService -Name "Frontend")
    [void](Restart-LoggedService -Name "HelpBot")
    return
  }

  if ($diffResult.Files.Count -eq 0) {
    Write-Host "[GitWatch] No file changes between commits -> all services remain running." -ForegroundColor DarkGray
    return
  }

  $plan = Get-AffectedServicePlan -ChangedFiles $diffResult.Files

  # 1. Backend selective rebuild & restart
  if ($plan.BackendNeedsRestart) {
    $backendReady = $true
    if ($plan.BackendNeedsInstall) {
      Write-Host "[GitWatch] Backend: package changes detected -> running npm install..." -ForegroundColor Yellow
      Push-Location $ApiDir
      & $NpmExe install
      $installCode = $LASTEXITCODE
      Pop-Location
      if ($installCode -ne 0) {
        Write-Host "[GitWatch] Backend: npm install failed (exit $installCode). Skipping Backend restart; other services remain running." -ForegroundColor Red
        $backendReady = $false
      }
    }

    if ($backendReady -and $plan.BackendNeedsPrismaGenerate) {
      Write-Host "[GitWatch] Backend: Prisma schema/migration changes detected -> generating Prisma Client..." -ForegroundColor Yellow
      Push-Location $ApiDir
      & $NpmExe exec -- prisma generate
      $genCode = $LASTEXITCODE
      Pop-Location
      if ($genCode -ne 0) {
        Write-Host "[GitWatch] Backend: prisma generate failed (exit $genCode). Skipping Backend restart; other services remain running." -ForegroundColor Red
        $backendReady = $false
      }
    }

    if ($backendReady -and $plan.BackendNeedsPrismaMigrate -and (-not $SkipDbMigrate)) {
      if ($MySqlConnected) {
        Write-Host "[GitWatch] Backend: applying Prisma migrations..." -ForegroundColor Yellow
        Push-Location $ApiDir
        & $NpmExe exec -- prisma migrate deploy
        $migCode = $LASTEXITCODE
        Pop-Location
        if ($migCode -ne 0) {
          Write-Host "[GitWatch] Backend: prisma migrate deploy failed (exit $migCode). Continuing with restart; verify DB state." -ForegroundColor Red
        }
      } else {
        Write-Host "[GitWatch] Backend: MySQL was not connected at startup -> skipping prisma migrate deploy." -ForegroundColor Yellow
      }
    } elseif ($backendReady -and $plan.BackendSchemaOnlyChange) {
      Write-Host "[GitWatch] Backend: schema.prisma changed without a new migration file -> run 'npx prisma migrate dev' if new tables/columns are needed." -ForegroundColor Yellow
    }

    if ($backendReady) {
      [void](Restart-LoggedService -Name "Backend")
    }
  } else {
    Write-Host "[GitWatch] Backend: no changes -> keeping running." -ForegroundColor DarkGray
  }

  # 2. Frontend selective rebuild / HMR
  if ($plan.FrontendNeedsRestart) {
    $frontendReady = $true
    if ($plan.FrontendNeedsInstall) {
      Write-Host "[GitWatch] Frontend: package changes detected -> running npm install..." -ForegroundColor Yellow
      Push-Location $FrontendDir
      & $NpmExe install
      $feInstallCode = $LASTEXITCODE
      Pop-Location
      if ($feInstallCode -ne 0) {
        Write-Host "[GitWatch] Frontend: npm install failed (exit $feInstallCode). Skipping Frontend restart; other services remain running." -ForegroundColor Red
        $frontendReady = $false
      }
    }
    if ($frontendReady) {
      [void](Restart-LoggedService -Name "Frontend")
    }
  } elseif ($plan.FrontendHasHotReload) {
    Write-Host "[GitWatch] Frontend: UI changes detected -> Vite HMR will hot-reload automatically (no restart needed)." -ForegroundColor Green
  } else {
    Write-Host "[GitWatch] Frontend: no changes -> keeping running." -ForegroundColor DarkGray
  }

  # 3. HelpBot selective rebuild & restart
  if ($plan.HelpBotNeedsRestart) {
    $helpbotReady = $true
    if ($plan.HelpBotNeedsInstall -and (Test-Path $HelpBotVenvPy) -and (Test-Path $HelpBotReq)) {
      Write-Host "[GitWatch] HelpBot: requirements.txt changed -> installing Python dependencies..." -ForegroundColor Yellow
      & $HelpBotVenvPy -m pip install --disable-pip-version-check -r $HelpBotReq
      if ($LASTEXITCODE -ne 0) {
        Write-Host "[GitWatch] HelpBot: pip install failed (exit $LASTEXITCODE). Skipping HelpBot restart; other services remain running." -ForegroundColor Red
        $helpbotReady = $false
      }
    }
    if ($helpbotReady) {
      [void](Restart-LoggedService -Name "HelpBot")
    }
  } else {
    Write-Host "[GitWatch] HelpBot: no changes -> keeping running." -ForegroundColor DarkGray
  }

  if ($plan.InfraOrScriptChanged) {
    Write-Host "[GitWatch] Note: start-dev.ps1 or docker-compose changed; restart this launcher if you want those script/container changes applied." -ForegroundColor Yellow
  }
  Write-Host ""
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
  $srcSchemaPath = Join-Path $ApiDir "prisma\schema.prisma"
  $genSchemaPath = Join-Path $ApiDir "node_modules\.prisma\client\schema.prisma"
  $prismaNeedsGenerate = -not (Test-Path $genSchemaPath)
  if (-not $prismaNeedsGenerate -and (Test-Path $srcSchemaPath)) {
    $srcHash = (Get-FileHash -Path $srcSchemaPath -Algorithm SHA256).Hash
    $genHash = (Get-FileHash -Path $genSchemaPath -Algorithm SHA256).Hash
    if ($srcHash -ne $genHash) {
      Write-Host "[CampusDesk] Prisma schema changed since last generate -> regenerating Prisma Client..." -ForegroundColor Yellow
      $prismaNeedsGenerate = $true
    }
  }
  if (-not $prismaNeedsGenerate) {
    $nodeCmdCheck = Get-Command node -ErrorAction SilentlyContinue
    if ($nodeCmdCheck) {
      Push-Location $ApiDir
      & $nodeCmdCheck.Source -e "const { PrismaClient } = require('@prisma/client'); const p = new PrismaClient(); if (!p.attachment || !p.uploadLimitSetting) process.exit(1);" *> $null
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
    [void](Start-LoggedProcess -Name "Backend" -Directory $ApiDir -FilePath $npmCmd.Source -Arguments "run dev" -Port $ApiPort)
  }
  if (Test-Path $FrontendDir) {
    [void](Start-LoggedProcess -Name "Frontend" -Directory $FrontendDir -FilePath $npmCmd.Source -Arguments "exec -- vite --host 127.0.0.1 --port $FrontendPort --strictPort" -Port $FrontendPort)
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
        if (Start-LoggedProcess -Name "HelpBot" -Directory $HelpBotBackendDir -FilePath $helpbotVenvPy -Arguments "-m uvicorn app.main:app --host 127.0.0.1 --port $HelpBotPort" -Port $HelpBotPort) {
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

  # Initialize Git branch watcher state
  $gitCmd = Get-Command git -ErrorAction SilentlyContinue
  $gitExe = if ($gitCmd) { $gitCmd.Source } else { $null }
  $lastGitState = $null
  $gitWatchStatus = "DISABLED (-NoWatch)"
  if (-not $NoWatch) {
    $lastGitState = Get-GitState -GitExe $gitExe -RepoDir $RootDir
    if ($lastGitState) {
      $shortCommit = $lastGitState.Commit.Substring(0, [Math]::Min(7, $lastGitState.Commit.Length))
      $gitWatchStatus = "ACTIVE ($($lastGitState.Branch) @ $shortCommit)"
    } else {
      $gitWatchStatus = "DISABLED (git repo not detected)"
    }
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
  $gitWatchColor = if ($lastGitState) { "Cyan" } else { "DarkGray" }
  Write-Host "  Git Auto-Reload:    $gitWatchStatus" -ForegroundColor $gitWatchColor
  Write-Host "------------------------------------------------------------" -ForegroundColor DarkGray
  Write-Host "  Demo Login:         hod.admin / HodPass@2026" -ForegroundColor Cyan
  Write-Host "  Keep this terminal OPEN while using the app (Ctrl+C to stop)." -ForegroundColor Yellow
  Write-Host "============================================================" -ForegroundColor $bannerColor
  Write-Host ""

  if ($NoWait -or $Processes.Count -eq 0) { exit 0 }

  # Stream live logs and watch for Git branch/commit changes until Ctrl+C
  $lastGitCheck = [DateTime]::UtcNow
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

    if ($lastGitState -and (([DateTime]::UtcNow - $lastGitCheck).TotalMilliseconds -ge 1500)) {
      $lastGitCheck = [DateTime]::UtcNow
      $currentGit = Get-GitState -GitExe $gitExe -RepoDir $RootDir
      if ($currentGit -and (($currentGit.Branch -ne $lastGitState.Branch) -or ($currentGit.Commit -ne $lastGitState.Commit))) {
        $prevGit = $lastGitState
        $lastGitState = $currentGit
        Invoke-SelectiveServiceUpdate `
          -GitExe $gitExe `
          -PreviousGit $prevGit `
          -CurrentGit $currentGit `
          -NpmExe $npmCmd.Source `
          -HelpBotVenvPy $helpbotVenvPy `
          -HelpBotReq $helpbotReq `
          -MySqlConnected ([bool]$mysqlState.Connected) `
          -SkipDbMigrate ([bool]$SkipMigrate.IsPresent)
        continue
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
