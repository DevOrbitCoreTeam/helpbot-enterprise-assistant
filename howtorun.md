# CampusDesk Local Run Guide (`release-candidate` — Windows PowerShell)

## Prerequisites

* **Node.js 20+**
* **Git**
* **Docker Desktop** (open and running)
* **VS Code** integrated **PowerShell** terminal

---

## First-Time Setup (One-Time Only)

1. **Clone and switch to `release-candidate`** *(skip `git clone` if you already have the repository)*:

   ```powershell
   git clone -b release-candidate https://github.com/DevOrbitCoreTeam/helpbot-enterprise-assistant.git
   cd helpbot-enterprise-assistant
   ```

2. **Allow the PowerShell scripts to run** *(only needed once if Windows blocks unsigned scripts)*:

   ```powershell
   Unblock-File .\start-dev.ps1, .\scripts\*.ps1
   ```

3. **Start local MySQL in Docker** *(wait \~20 seconds for first-time MySQL initialization)*:

   ```powershell
   docker compose -f infrastructure\docker-compose.local.yml up -d mysql
   Start-Sleep -Seconds 20
   ```

4. **Install dependencies, create `.env` files, migrate, and seed demo data:**

   ```powershell
   .\scripts\setup-dev.ps1
   ```

5. **Start Backend & Frontend in the same VS Code terminal:**

   ```powershell
   .\start-dev.ps1
   ```

---

## Every Time After That (Daily Run)

1. Make sure **Docker Desktop** is open, then run from the repository root in VS Code PowerShell:

   ```powershell
   docker compose -f infrastructure\docker-compose.local.yml up -d mysql
   .\start-dev.ps1
   ```

2. Keep that VS Code terminal open while using the app.

3. To stop all services cleanly, press **`Ctrl+C`** in the terminal or run:

   ```powershell
   .\scripts\stop-dev.ps1
   ```

### Optional Utility Commands

* **Apply new migrations & re-seed after pulling updates:**

  ```powershell
  .\start-dev.ps1 -Migrate
  ```
* **Check API, Frontend, and HelpBot Bridge health:**

  ```powershell
  .\scripts\health-check.ps1
  ```

---

## Local URLs & Demo Accounts

| Service | Default URL |
| --- | --- |
| Frontend (React) | `http://127.0.0.1:5173` *(or the fallback port printed in the terminal banner)* |
| Backend (GraphQL) | `http://127.0.0.1:4000/graphql` *(or the fallback port printed in the terminal banner)* |
| Backend Health | `http://127.0.0.1:4000/api/health` |
| HelpBot Bridge | `http://127.0.0.1:4000/helpbot` |

### Seeded Demo Credentials

* **HOD:** `hod.admin` / `HodPass@2026`
* **Professor:** `prof.navarro` / `ProfPass@2026`
* **Student:** `stu.mayachen` / `StudentPass@2026`
