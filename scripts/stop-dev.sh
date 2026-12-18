#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PID_DIR="$ROOT_DIR/.dev-pids"

for svc in api frontend helpbot; do
  if [ -f "$PID_DIR/$svc.pid" ]; then
    PID="$(cat "$PID_DIR/$svc.pid")"
    if kill -0 "$PID" 2>/dev/null; then
      kill "$PID" || true
      echo "[CampusDesk] Stopped $svc (PID $PID)"
    fi
    rm -f "$PID_DIR/$svc.pid"
  fi
done
