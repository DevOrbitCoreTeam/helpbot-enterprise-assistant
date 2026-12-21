#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PID_DIR="$ROOT_DIR/.dev-pids"
mkdir -p "$PID_DIR"

echo "[CampusDesk] Starting Node GraphQL API (:4000)..."
(cd "$ROOT_DIR/campusdesk-api" && npm run dev > "$PID_DIR/api.log" 2>&1 & echo $! > "$PID_DIR/api.pid")

echo "[CampusDesk] Starting React Frontend (:5173)..."
(cd "$ROOT_DIR/campusdesk-demo" && npm run dev > "$PID_DIR/frontend.log" 2>&1 & echo $! > "$PID_DIR/frontend.pid")

if command -v python3 >/dev/null 2>&1 && [ -f "$ROOT_DIR/helpbot-service/backend/app/main.py" ]; then
  echo "[CampusDesk] Starting HelpBot service privately on 127.0.0.1:8200..."
  (cd "$ROOT_DIR/helpbot-service/backend" && python3 -m uvicorn app.main:app --host 127.0.0.1 --port 8200 > "$PID_DIR/helpbot.log" 2>&1 & echo $! > "$PID_DIR/helpbot.pid")
fi

echo "[CampusDesk] Services started. Logs in $PID_DIR"
echo "  Frontend: http://127.0.0.1:5173"
echo "  GraphQL:  http://127.0.0.1:4000/graphql"
echo "  HelpBot Bridge: http://127.0.0.1:4000/helpbot"
