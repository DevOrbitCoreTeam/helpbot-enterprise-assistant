# CampusDesk Local Run Guide (`release-candidate` — Windows PowerShell)

## Prerequisites

* **Node.js 20+**
* **Python 3.10+** *(required for the HelpBot widget service)*
* **Git**
* **Docker Desktop** *(open and running — MySQL starts automatically)*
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

3. **Make sure Docker Desktop is open and running, then start everything in one command:**

   ```powershell
   .\start-dev.ps1
   ```

   `start-dev.ps1` automatically handles:

   * Creating missing `.env` files for `campusdesk-api`, `campusdesk-demo`, and `helpbot-service`
   * Installing/repairing missing `node_modules` (including `prisma` and `tsx`)
   * Verifying and regenerating `@prisma/client` if uninitialized or out of date
   * Starting the local MySQL 8 container via Docker Compose (if not already running on `127.0.0.1:3306`)
   * Running pending Prisma migrations and seeding demo accounts when the database is empty
   * Creating `helpbot-service\.venv`, installing `requirements.txt`, and starting HelpBot on port `8200` (required for the floating widget)

---

## Every Time After That (Daily Run)

1. Make sure **Docker Desktop** is open, then run from the repository root in VS Code PowerShell:

   ```powershell
   .\start-dev.ps1
   ```

2. Keep that VS Code terminal open while using the app.

3. To stop all services cleanly, press **`Ctrl+C`** in the terminal or run:

   ```powershell
   .\scripts\stop-dev.ps1
   ```

### Optional Utility Commands

* **Force re-seed after pulling updates:**

  ```powershell
  .\start-dev.ps1 -Migrate
  ```

* **Skip migration check on startup:**

  ```powershell
  .\start-dev.ps1 -SkipMigrate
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
| Backend Readiness (MySQL check) | `http://127.0.0.1:4000/api/ready` |
| HelpBot Bridge | `http://127.0.0.1:4000/helpbot` |

### Seeded Demo Credentials

* **Super Admin:** `super.admin` / `SuperAdminPass@2026`
* **HOD:** `hod.admin` / `HodPass@2026`
* **Professor:** `prof.navarro` / `ProfPass@2026`
* **Student:** `stu.mayachen` / `StudentPass@2026`

---

## Checking the Local Database (Developers)

> **Note:** CampusDesk ERP uses **MySQL 8.0** (port `3306`), not Microsoft SQL Server. **SSMS (SQL Server Management Studio) cannot connect to MySQL** — use Prisma Studio, a MySQL GUI client, or the Docker MySQL CLI below instead.

### Local Database Credentials

Your active connection string is stored in `campusdesk-api\.env` under `DATABASE_URL`. To print it in PowerShell:

```powershell
Select-String -Path .\campusdesk-api\.env -Pattern '^DATABASE_URL='
```

Default local development values (from `campusdesk-api\.env.example` and `infrastructure\docker-compose.local.yml`):

| Field | Default Local Value |
| --- | --- |
| Engine | MySQL 8.0 |
| Host / Server | `127.0.0.1` *(or `localhost`)* |
| Port | `3306` |
| Database | `campusdesk_dev` |
| Username | `campusdesk` |
| Password | `campusdesk_dev_pw` |
| Docker Root User *(optional)* | `root` / `root_dev_pw` |

### Option 1: Prisma Studio *(Fastest — Already Installed, No Credentials Needed)*

```powershell
cd campusdesk-api
npx prisma studio
```

Opens a visual browser UI at `http://localhost:5555` using `campusdesk-api\.env` automatically so you can browse and edit tables (`users`, `notices`, `attachments`, `library_books`, `course_materials`, etc.).

### Option 2: Desktop GUI Client *(SSMS Equivalent for MySQL)*

Use **DBeaver Community** (supports both MySQL and SQL Server), **MySQL Workbench**, or **HeidiSQL**:

1. Create a new **MySQL** connection.
2. Enter Host `127.0.0.1`, Port `3306`, Database `campusdesk_dev`, Username `campusdesk`, and Password `campusdesk_dev_pw` *(or your customized values from `campusdesk-api\.env`)*.

### Option 3: Docker MySQL CLI Quick Check

List all tables:

```powershell
docker compose -f infrastructure/docker-compose.local.yml exec mysql mysql -u campusdesk -pcampusdesk_dev_pw campusdesk_dev -e "SHOW TABLES;"
```

Check stored attachments metadata:

```powershell
docker compose -f infrastructure/docker-compose.local.yml exec mysql mysql -u campusdesk -pcampusdesk_dev_pw campusdesk_dev -e "SELECT id, module, record_id, file_name, file_size_bytes, created_at FROM attachments ORDER BY id DESC LIMIT 20;"
```

---

## macOS / Linux Quick Run

```bash
chmod +x ./scripts/*.sh
./scripts/start-dev.sh
```

---

## Production & Release-Candidate Deployment (GCP + HelpBot Widget)

### Required Environment Variables (`campusdesk-api` via `infrastructure/docker-compose.gcp.yml`)

| Variable | Example (`release-candidate`) | Purpose |
| --- | --- | --- |
| `HOST` | `0.0.0.0` | Required so Docker/Nginx can reach `campusdesk-api` on port `4000` |
| `ERP_SECRET_KEY` | *(32+ char secret)* | Signs session cookies & JWTs (required when `NODE_ENV=production`) |
| `CORS_ORIGINS` | `https://rc.<YOUR_DOMAIN>` | Allowed frontend origins for GraphQL, REST, and HelpBot bridge CORS |
| `COOKIE_SECURE` | `true` | Marks `campusdesk_session` cookie `Secure` over HTTPS |
| `COOKIE_SAME_SITE` | `lax` | Enables same-site subdomain cookie sharing |
| `COOKIE_DOMAIN` | `.<YOUR_DOMAIN>` | Shares session cookie across `rc.`, `rc-api.`, and `rc-helpbot.` subdomains |
| `HELPBOT_INTERNAL_URL` | `http://helpbot:8200` | Internal Docker network URL for the FastAPI HelpBot container |
| `HELPBOT_PUBLIC_BRIDGE_URL` | `https://rc-helpbot.<YOUR_DOMAIN>` | Public HTTPS bridge URL advertised in `/api/widget-config` |

### Required Frontend Build Args (`infrastructure/Dockerfile.frontend`)

* `VITE_GRAPHQL_URL=https://<API_HOST>/graphql`
* `VITE_API_BASE_URL=https://<API_HOST>/api`
* `VITE_HELPBOT_BRIDGE_URL=https://<HELPBOT_HOST>`

### Post-Deployment HelpBot Verification

1. **Verify HelpBot health and widget module endpoint:**

   ```bash
   curl -fsS https://<HELPBOT_HOST>/api/health
   curl -fsS https://<HELPBOT_HOST>/widget/src/helpbot-widget.js | grep -q "helpbot-assistant"
   ```

2. **Verify CORS preflight allows HelpBot headers:**

   ```bash
   curl -i -X OPTIONS https://<HELPBOT_HOST>/api/chat \
     -H "Origin: https://<FRONTEND_HOST>" \
     -H "Access-Control-Request-Method: POST" \
     -H "Access-Control-Request-Headers: content-type,x-helpbot-tenant-id,x-helpbot-user-id,x-helpbot-user-role"
   ```

   Confirm `Access-Control-Allow-Origin: https://<FRONTEND_HOST>`, `Access-Control-Allow-Credentials: true`, and `X-HelpBot-Tenant-Id, X-HelpBot-User-Id, X-HelpBot-User-Role` in `Access-Control-Allow-Headers`.

3. **Verify in Browser:** Sign in at `https://<FRONTEND_HOST>`, confirm the floating HelpBot launcher button appears in the bottom-right corner (`<helpbot-assistant>` in DOM), persists across page refreshes and navigation, and responds to chat messages without 401 or CORS errors in DevTools Console.