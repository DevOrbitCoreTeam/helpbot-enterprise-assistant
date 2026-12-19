# How to Run CampusDesk ERP & HelpBot

A simple guide for developers and testers to set up and run the project locally.

---

## 1. Quick Setup (First-Time Run)

The fastest way to run the entire stack (Frontend, GraphQL API, MySQL 8.0, and HelpBot) is with **Docker Desktop**.

### Step 1: Clone the repository

```bash
git clone https://github.com/DevOrbitCoreTeam/helpbot-enterprise-assistant.git
cd helpbot-enterprise-assistant
```

### Step 2: (Optional) Set HelpBot Gemini API key

If you want to test AI responses in HelpBot, create a `.env` file in the `infrastructure/` folder (or export `GEMINI_API_KEY` in your terminal):

```env
GEMINI_API_KEY=your_gemini_api_key_here
```

*(You can skip this step if you only need to test the CampusDesk ERP.)*

### Step 3: Build and start all services

Make sure **Docker Desktop** is open and running, then execute:

```bash
docker compose -f infrastructure/docker-compose.local.yml up -d --build
```

Wait about **20–30 seconds** on the first run while MySQL initializes, Prisma creates the tables, and the default test accounts are seeded automatically.

### Step 4: Verify everything is running

```bash
docker compose -f infrastructure/docker-compose.local.yml ps
```

All four containers (`mysql`, `helpbot`, `campusdesk-api`, `campusdesk-frontend`) should show **Up** / **Healthy**.

### Step 5: Open the application

Go to **<http://127.0.0.1:8080>** in your browser and sign in with a test account below.

---

## 2. Software & Technologies Required

### Required (Recommended Docker Setup)

| Software | Minimum Version | Purpose |
| --- | --- | --- |
| **Git** | Any recent version | Clone and manage the repository |
| **Docker Desktop** | Latest (includes Docker Compose v2) | Runs MySQL, API, Frontend, and HelpBot in containers |
| **Web Browser** | Chrome / Edge / Firefox | Access the CampusDesk web portal |

> **Windows Note:** If WSL 2 fails on your machine, install Docker Desktop using **All-users installation** with the **Docker VMM** backend.

### Required Only for Manual (Non-Docker) Development

If you prefer running services directly on your machine without Docker, you will need:

* **Node.js** `20.x` (includes `npm`) — for `campusdesk-api` and `campusdesk-demo`
* **Python** `3.11+` — for `helpbot-service`
* **MySQL Server** `8.0` — primary relational database
* **MySQL Workbench** or **DBeaver** *(optional)* — GUI client to inspect MySQL tables

### Project Technology Stack

| Service | Folder | Tech Stack |
| --- | --- | --- |
| **Frontend Portal** | `campusdesk-demo/` | React 18, TypeScript, Vite, Apollo Client |
| **ERP Backend API** | `campusdesk-api/` | Node.js 20, TypeScript, Express, Apollo GraphQL, Prisma ORM |
| **Database** | Docker (`mysql:8.0`) | MySQL 8.0 |
| **HelpBot Assistant** | `helpbot-service/` | Python 3.11, FastAPI, Uvicorn |

---

## 3. Seeded Test Accounts

These accounts are created automatically on first startup in development mode:

| Role | Username | Email | Password |
| --- | --- | --- | --- |
| **HOD (Admin)** | `hod.admin` | `hod@campusdesk.edu` | `HodPass@2026` |
| **Professor** | `prof.navarro` | `elena.navarro@campusdesk.edu` | `ProfPass@2026` |
| **Student** | `stu.mayachen` | `maya.chen@campusdesk.edu` | `StudentPass@2026` |

---

## 4. Local URLs & Ports

| Service | URL / Port | Notes |
| --- | --- | --- |
| **CampusDesk Frontend** | `http://127.0.0.1:8080` | Main ERP web portal |
| **GraphQL API** | `http://127.0.0.1:4000/graphql` | Apollo GraphQL endpoint |
| **API Health Check** | `http://127.0.0.1:4000/api/health` | Returns JSON health status |
| **MySQL Database** | `127.0.0.1:3306` | DB: `campusdesk_dev`, User: `campusdesk`, Pass: `campusdesk_dev_pw` |
| **HelpBot Service** | Internal Docker port `8200` | Proxied through `http://127.0.0.1:4000/helpbot` |

---

## 5. Daily Commands

| Task | Command |
| --- | --- |
| **Start project (after first setup)** | `docker compose -f infrastructure/docker-compose.local.yml up -d` |
| **Stop project (keeps DB data)** | `docker compose -f infrastructure/docker-compose.local.yml down` |
| **Rebuild after code changes** | `docker compose -f infrastructure/docker-compose.local.yml up -d --build` |
| **View live logs (all services)** | `docker compose -f infrastructure/docker-compose.local.yml logs -f` |
| **View API logs only** | `docker compose -f infrastructure/docker-compose.local.yml logs -f campusdesk-api` |
| **Fresh DB reset (wipes data & re-seeds)** | `docker compose -f infrastructure/docker-compose.local.yml down -v && docker compose -f infrastructure/docker-compose.local.yml up -d --build` |

---

## 6. Running Automated Tests (Developers & QA)

### Frontend Tests (`campusdesk-demo`)

```bash
cd campusdesk-demo
npm ci
npm run typecheck
npm test
npm run build
```

### Backend API Tests (`campusdesk-api`)

Requires MySQL 8.0 running (you can start only the MySQL container with `docker compose -f infrastructure/docker-compose.local.yml up -d mysql`):

```bash
cd campusdesk-api
npm ci
npx prisma generate
npx prisma migrate deploy
npm run typecheck
npm test
```

### HelpBot Tests (`helpbot-service`)

```bash
cd helpbot-service
pip install -r requirements.txt pytest
PYTHONPATH=backend:. pytest -q
```

---

## 7. Quick Troubleshooting

* **"Failed to connect to the docker API"**: Open **Docker Desktop** and wait until the bottom-left status indicator turns green.
* **Login fails with a fetch / network error**: Check `docker compose -f infrastructure/docker-compose.local.yml logs campusdesk-api` to make sure the API printed `CampusDesk GraphQL API running at http://0.0.0.0:4000/graphql`.
* **Prisma `Error: P3009` (failed migration in database)**: Reset the local MySQL volume and restart:

  ```bash
  docker compose -f infrastructure/docker-compose.local.yml down -v
  docker compose -f infrastructure/docker-compose.local.yml up -d --build
  ```
* **Port `3306`, `4000`, or `8080` already in use**: Stop any local MySQL or Node process using that port, or change the left-hand host port in `infrastructure/docker-compose.local.yml`.