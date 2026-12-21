# HelpBot Local Developer Console (`PBI1014` / Issue #85)

A browser-based, localhost-only Local Developer Console for **HelpBot Enterprise Assistant (CampusDesk ERP)** built on branch `Hotfix/Redact-Myprofile`.

It eliminates manual multi-terminal PowerShell/CMD setup by providing environment validation, read-only Docker & WSL 2 diagnostics, process orchestration reusing the repository's authoritative `start-dev.ps1` / `scripts/stop-dev.ps1` scripts, real-time service health checks, secret-masked live logs, and deterministic error diagnostics.

---

## 1. Architecture

```text
Start-Developer-Console.bat          <-- Single Windows launcher (repo root)
developer-console/
├── config/services.json             <-- Repository-grounded service registry
├── backend/
│   ├── run_console.py               <-- Single-instance localhost launcher + browser auto-open
│   ├── requirements.txt             <-- Minimal Python deps (FastAPI, Uvicorn, Pydantic, httpx)
│   ├── app/
│   │   ├── main.py                  <-- FastAPI app factory (127.0.0.1 only)
│   │   ├── core/                    <-- Config, Pydantic models, allowlisted subprocess runner
│   │   ├── security/                <-- Session token auth, command/path allowlists, secret masking
│   │   ├── diagnostics/             <-- Requirements checker, Docker/WSL diagnostics, error engine
│   │   ├── services/                <-- ProcessManager wrapping start-dev.ps1 / stop-dev.ps1 / docker compose
│   │   ├── monitoring/              <-- Live HTTP/readiness/TCP/Docker health monitor
│   │   ├── logging/                 <-- Masked ring-buffer LogManager + WebSocket pub/sub
│   │   └── api/                     <-- Protected REST endpoints + authenticated /ws stream
│   └── tests/                       <-- Pytest automated test suite
├── frontend/                        <-- Vanilla HTML/CSS/JS dashboard (8 sections)
└── logs/                            <-- Runtime masked logs (excluded from Git/ZIP)
```

### Authoritative Startup Integration
- **Run Project (Local)** invokes the repository's existing `start-dev.ps1` (which delegates to `scripts/start-dev.ps1`) via `powershell -NoProfile -ExecutionPolicy Bypass -File start-dev.ps1`.
- **Stop All Services** terminates console-tracked child processes and invokes `scripts/stop-dev.ps1`.
- **Docker Stack / MySQL** invokes `docker compose -f infrastructure/docker-compose.local.yml up -d mysql` (or full stack) and `docker compose stop` (never destructive `down -v`).

---

## 2. Installation Requirements & First-Time Setup

### Mandatory Prerequisites
- **Windows 10/11** (or Linux/macOS for backend testing)
- **Python 3.10+** (3.11+ recommended) in `PATH` (`python --version`)
- **Node.js 18+** (20 LTS recommended) & **npm** (`node -v`, `npm -v`)
- **Git** (`git --version`)

### Optional / Recommended
- **Docker Desktop** (includes Docker Compose v2) for running the MySQL 8.0 container (`127.0.0.1:3306`) or full containerized stack.
- **Local MySQL 8.0** if running without Docker.
- **`helpbot-service/.venv`** if running the optional HelpBot AI Python service locally on port `8200`.

### First-Time Setup on Windows
1. Extract `helpbot-enterprise-assistant-developer-console.zip` to a local folder (e.g., `D:\Projects\helpbot-enterprise-assistant`).
2. If Windows marks downloaded PowerShell scripts as blocked, unblock them once in PowerShell:
   ```powershell
   Unblock-File .\start-dev.ps1, .\scripts\*.ps1
   ```
3. Double-click **`Start-Developer-Console.bat`** (or run `.\Start-Developer-Console.bat` from Command Prompt / PowerShell).

On first launch, `Start-Developer-Console.bat` automatically:
1. Creates an isolated virtual environment at `developer-console\.venv`.
2. Installs the minimal backend dependencies from `developer-console\backend\requirements.txt`.
3. Starts the local controller bound strictly to `http://127.0.0.1:9100` with a fresh cryptographic session token.
4. Opens your default browser automatically to the authenticated dashboard.

---

## 3. Daily Usage Guide

### Requirements Check
1. Open the **Requirements Check** section.
2. Inspect Git, Node.js, npm, Python, pip, dependencies, Docker CLI/Engine/Compose, WSL 2, `.env` files, ports, and MySQL connectivity.
3. Click **Retry Requirements Check** after installing missing tools or starting Docker Desktop.
4. The **Run Project (Local)** button stays disabled until all **Mandatory** requirements pass. Optional items (such as HelpBot `.venv`) never block startup.

### Starting, Stopping & Restarting Services
- **Start MySQL (Docker):** Click **Start MySQL (Docker)** in the top bar (or **Start** on `MySQL 8.0 Database` in **Application Services**).
- **Run All Services (Local):** Click **Run Project (Local)** to launch `start-dev.ps1` (starts `campusdesk-api` on `:4000`, `campusdesk-demo` on `:5173`, and optional `helpbot-service` on `:8200`).
- **Run Full Docker Stack:** In **Overview**, click **Run Full Docker Stack** and confirm to run `docker compose -f infrastructure/docker-compose.local.yml up -d --build`.
- **Individual Services:** Open **Application Services** to **Start**, **Stop**, or **Restart** `mysql`, `campusdesk-api`, `campusdesk-demo`, or `helpbot-service` independently.
- **Stop All / Restart All:** Click **Stop All** or **Restart All** in the top bar and confirm in the modal dialog.

### Understanding Service Statuses
- **Healthy:** Process/container is running AND its actual health/readiness check succeeded (e.g., `campusdesk-api` passes both `/api/health` and `/api/ready` with MySQL connected).
- **Running:** Container/process is active without a dedicated readiness failure.
- **Starting:** Process was recently launched and is initializing.
- **Waiting for Dependency:** Upstream dependency (e.g., `mysql` for `campusdesk-api`) is not healthy yet.
- **Unhealthy:** Process/port is alive, but its HTTP health or `/api/ready` database check failed.
- **Failed:** Process or container exited with a non-zero exit code (check **Error Diagnostics**).
- **Stopped / Not Started:** Cleanly stopped or not yet started in this session.

### Live Log Viewer
- Open **Live Logs** to watch real-time WebSocket output from all services.
- Filter by level (`ALL`, `INFO`, `WARNING`, `ERROR`, `DEBUG`), by service, or by search text.
- Click **Latest Failure** to jump directly to the most recent `ERROR` line.
- Use **Copy** or **Download** to export secret-masked logs.
- Logs remain buffered when switching between dashboard sections.

---

## 4. Troubleshooting Examples (Project-Specific)

### Docker Engine Unavailable
- **Symptom:** Docker Diagnostics shows `error during connect: open //./pipe/dockerDesktopLinuxEngine: The system cannot find the file specified`.
- **Fix:** Launch **Docker Desktop** and wait until the engine indicator turns green, then click **Recheck Docker**.

### WSL 2 Failure on Windows (`REGDB_E_CLASSNOTREG`)
- **Symptom:** WSL Diagnostics displays `Wsl/CallMsi/Install/REGDB_E_CLASSNOTREG` or `WSL 2 installation is incomplete`.
- **Fix:** Run in an elevated PowerShell window:
  ```powershell
  wsl --status
  wsl --update
  ```
  If WSL 2 remains blocked on your machine, install Docker Desktop using the **All-users installation** with the **Docker VMM** backend (as documented in `howtorun.md`).

### Prisma `P1001` Database Unreachable
- **Symptom:** `campusdesk-api` shows **Unhealthy** (`/api/ready` returns HTTP `503`) or logs `P1001: Can't reach database server at 127.0.0.1:3306`.
- **Fix:** Click **Start MySQL (Docker)** in the console, wait for `mysql` to show **Healthy**, then click **Recheck DB** and restart `campusdesk-api`.

### Port Conflict (`3306`, `4000`, `5173`, `8200`)
- **Symptom:** Requirements Check or Docker Diagnostics reports an occupied port with PID and process name.
- **Fix:** Click **Stop All** to clear previous CampusDesk processes, or inspect the occupying process on Windows:
  ```bat
  netstat -ano | findstr :4000
  taskkill /PID <PID> /F
  ```

---

## 5. Closing the Console Safely
Press **`Ctrl + C`** in the `Start-Developer-Console.bat` terminal window. The FastAPI lifespan handler will cleanly stop console-managed child processes and release port `9100`.

---

## 6. Running Automated Tests

### Windows (CMD / PowerShell)
```bat
cd developer-console\backend
..\.venv\Scripts\python.exe -m pytest -v
```

### Linux / macOS
```bash
cd developer-console/backend
PYTHONPATH=. pytest -v
```

---

## 7. Security Model & Known Limitations
- **Localhost Only:** Hard-coded to bind exclusively to `127.0.0.1`. Non-loopback clients are rejected with HTTP `403`.
- **Session Token:** Every REST call (`Authorization: Bearer` or `X-Console-Token`) and WebSocket (`/ws?token=...`) requires the per-session cryptographic token.
- **Allowlisted Commands:** Uses `subprocess` with `shell=False` and a strict executable allowlist; no unrestricted shell or terminal is exposed.
- **Secret Masking:** Passwords, API keys, JWTs, `DATABASE_URL` credentials, and Authorization headers are masked before buffering, saving, or streaming.
- **Known Limitations:**
  - The console does not execute destructive Docker cleanup (`docker compose down -v` or `docker system prune`) automatically; developers run those explicitly if a full database reset is desired.
  - Because `start-dev.ps1` spawns child Node/Vite processes inside its own PowerShell host, stopping individual child services launched by `start-dev.ps1` is best done via **Stop All** or by starting services individually from the **Application Services** panel.
