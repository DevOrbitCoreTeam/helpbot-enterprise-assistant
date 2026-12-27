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

3. **Start local MySQL in Docker** *(wait ~20 seconds for first-time MySQL initialization)*:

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
   Confirm `Access-Control-Allow-Origin: https://<FRONTEND_HOST>`, `Access-Control-Allow-Credentials: true`, and `X-HelpBot-Tenant-Id,X-HelpBot-User-Id,X-HelpBot-User-Role` in `Access-Control-Allow-Headers`.

3. **Verify in Browser:**
   Sign in at `https://<FRONTEND_HOST>`, confirm the floating HelpBot launcher button appears in the bottom-right corner (`<helpbot-assistant>` in DOM), persists across page refreshes and navigation, and responds to chat messages without 401 or CORS errors in DevTools Console.
