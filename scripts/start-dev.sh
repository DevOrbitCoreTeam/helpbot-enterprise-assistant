#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
API_DIR="$ROOT_DIR/campusdesk-api"
FRONTEND_DIR="$ROOT_DIR/campusdesk-demo"
COMPOSE_LOCAL="$ROOT_DIR/infrastructure/docker-compose.local.yml"
PID_DIR="$ROOT_DIR/.dev-pids"
mkdir -p "$PID_DIR"

# Ensure local .env files exist
for dir in "$API_DIR" "$FRONTEND_DIR"; do
  if [ ! -f "$dir/.env" ] && [ -f "$dir/.env.example" ]; then
    cp "$dir/.env.example" "$dir/.env"
  fi
done

# Extract host/port/db from campusdesk-api/.env (defaults: 127.0.0.1:3306/campusdesk_dev)
DB_HOST="127.0.0.1"
DB_PORT="3306"
DB_NAME="campusdesk_dev"
if [ -f "$API_DIR/.env" ]; then
  RAW_DB_URL="$(grep -E '^[[:space:]]*DATABASE_URL=' "$API_DIR/.env" | head -n 1 | cut -d= -f2- | tr -d '"' | tr -d "'" || true)"
  if [ -n "$RAW_DB_URL" ] && command -v node >/dev/null 2>&1; then
    PARSED="$(node -e "try{const u=new URL(process.argv[1]);console.log((u.hostname||'127.0.0.1')+'|'+(u.port||'3306')+'|'+(u.pathname.replace(/^\/+/,'')||'campusdesk_dev'))}catch{}" "$RAW_DB_URL" 2>/dev/null || true)"
    if [ -n "$PARSED" ]; then
      IFS='|' read -r DB_HOST DB_PORT DB_NAME <<< "$PARSED"
    fi
  fi
fi

check_tcp() {
  if command -v node >/dev/null 2>&1; then
    node -e "const net=require('net');const s=net.connect({host:process.argv[1],port:Number(process.argv[2]),timeout:600},()=>{s.destroy();process.exit(0)});s.on('error',()=>process.exit(1));s.on('timeout',()=>{s.destroy();process.exit(1)});" "$DB_HOST" "$DB_PORT" >/dev/null 2>&1
    return $?
  fi
  (echo >/dev/tcp/"$DB_HOST"/"$DB_PORT") >/dev/null 2>&1
}

MYSQL_CONNECTED=0
if check_tcp; then
  echo "[MySQL] Connected -> $DB_HOST:$DB_PORT/$DB_NAME"
  MYSQL_CONNECTED=1
else
  echo "[MySQL] Not listening on $DB_HOST:$DB_PORT/$DB_NAME."
  if { [ "$DB_HOST" = "127.0.0.1" ] || [ "$DB_HOST" = "localhost" ]; } && [ -f "$COMPOSE_LOCAL" ] && command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
    echo "[MySQL] Starting local MySQL container via Docker Compose..."
    docker compose -f "$COMPOSE_LOCAL" up -d mysql
    for i in $(seq 1 60); do
      if check_tcp; then
        sleep 2
        echo "[MySQL] Ready -> $DB_HOST:$DB_PORT/$DB_NAME (started in ${i}s)"
        MYSQL_CONNECTED=1
        break
      fi
      if [ $((i % 5)) -eq 0 ]; then
        echo "[MySQL] Waiting for MySQL to accept connections... (${i}s/60s)"
      fi
      sleep 1
    done
  fi
fi

if [ "$MYSQL_CONNECTED" -eq 1 ]; then
  echo "[Database] Checking Prisma migrations..."
  (
    cd "$API_DIR"
    if [ ! -f "node_modules/prisma/build/index.js" ] || [ ! -f "node_modules/tsx/dist/cli.mjs" ]; then
      echo "[CampusDesk] Installing/repairing campusdesk-api packages..."
      npm install
    fi
    if [ ! -f "node_modules/.prisma/client/schema.prisma" ] || ! cmp -s "prisma/schema.prisma" "node_modules/.prisma/client/schema.prisma" || ! node -e "const { PrismaClient } = require('@prisma/client'); const p = new PrismaClient(); if (!p.attachment || !p.uploadLimitSetting) process.exit(1);" >/dev/null 2>&1; then
      echo "[CampusDesk] Generating Prisma Client..."
      npx prisma generate
    fi
    if npx prisma migrate deploy; then
      USER_COUNT="$(node -e "const { PrismaClient } = require('@prisma/client'); const p = new PrismaClient(); p.user.count().then((c)=>{console.log(c);return p.\$disconnect();}).catch(()=>{console.log(-1);process.exit(0);});" 2>/dev/null | tail -n 1 || echo "-1")"
      if [ "$USER_COUNT" = "0" ]; then
        echo "[Database] Users table is empty -> running idempotent dev seed..."
        npm run seed
      fi
    else
      echo "[Database] Prisma migrate deploy failed. Check DATABASE_URL in campusdesk-api/.env."
    fi
  )
else
  echo "------------------------------------------------------------"
  echo "[MySQL] CONNECTION FAILED -> $DB_HOST:$DB_PORT/$DB_NAME"
  echo "[MySQL] Start Docker and re-run ./scripts/start-dev.sh, or start local MySQL on $DB_HOST:$DB_PORT."
  echo "------------------------------------------------------------"
fi

echo "[CampusDesk] Starting Node GraphQL API (:4000)..."
(cd "$API_DIR" && npm run dev > "$PID_DIR/api.log" 2>&1 & echo $! > "$PID_DIR/api.pid")

echo "[CampusDesk] Starting React Frontend (:5173)..."
(cd "$FRONTEND_DIR" && npm run dev > "$PID_DIR/frontend.log" 2>&1 & echo $! > "$PID_DIR/frontend.pid")

HELPBOT_DIR="$ROOT_DIR/helpbot-service"
HELPBOT_VENV_PY="$HELPBOT_DIR/.venv/bin/python"
HELPBOT_STATE="FAILED"
if [ ! -f "$HELPBOT_DIR/.env" ] && [ -f "$HELPBOT_DIR/.env.example" ]; then
  cp "$HELPBOT_DIR/.env.example" "$HELPBOT_DIR/.env"
fi
if [ -f "$HELPBOT_DIR/backend/app/main.py" ]; then
  if [ ! -x "$HELPBOT_VENV_PY" ] && command -v python3 >/dev/null 2>&1; then
    echo "[HelpBot] Creating Python virtual environment (.venv)..."
    python3 -m venv "$HELPBOT_DIR/.venv"
  fi
  if [ -x "$HELPBOT_VENV_PY" ]; then
    if ! "$HELPBOT_VENV_PY" -c "import fastapi, uvicorn" >/dev/null 2>&1; then
      echo "[HelpBot] Installing HelpBot Python dependencies..."
      "$HELPBOT_VENV_PY" -m pip install --disable-pip-version-check -r "$HELPBOT_DIR/requirements.txt"
    fi
    if "$HELPBOT_VENV_PY" -c "import fastapi, uvicorn" >/dev/null 2>&1; then
      echo "[HelpBot] Starting HelpBot service privately on 127.0.0.1:8200..."
      (cd "$HELPBOT_DIR/backend" && "$HELPBOT_VENV_PY" -m uvicorn app.main:app --host 127.0.0.1 --port 8200 > "$PID_DIR/helpbot.log" 2>&1 & echo $! > "$PID_DIR/helpbot.pid")
      HELPBOT_STATE="STARTING on :8200"
    else
      echo "[HelpBot] ERROR: Failed to install fastapi/uvicorn."
      HELPBOT_STATE="FAILED (pip install error)"
    fi
  else
    echo "[HelpBot] ERROR: python3 not found. Install Python 3.10+ to run the HelpBot widget."
    HELPBOT_STATE="FAILED (python3 missing)"
  fi
fi

echo "[CampusDesk] Services started. Logs in $PID_DIR"
echo "  MySQL:          $([ "$MYSQL_CONNECTED" -eq 1 ] && echo "CONNECTED ($DB_HOST:$DB_PORT/$DB_NAME)" || echo "DISCONNECTED ($DB_HOST:$DB_PORT/$DB_NAME)")"
echo "  Frontend:       http://127.0.0.1:5173"
echo "  GraphQL:        http://127.0.0.1:4000/graphql"
echo "  Backend Ready:  http://127.0.0.1:4000/api/ready"
echo "  HelpBot Bridge: http://127.0.0.1:4000/helpbot [$HELPBOT_STATE]"
