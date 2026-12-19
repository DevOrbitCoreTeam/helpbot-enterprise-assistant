#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
echo "[CampusDesk] Setting up development environment in $ROOT_DIR"

echo "[1/4] Installing campusdesk-api dependencies..."
(cd "$ROOT_DIR/campusdesk-api" && npm install)
if [ ! -f "$ROOT_DIR/campusdesk-api/.env" ]; then
  cp "$ROOT_DIR/campusdesk-api/.env.example" "$ROOT_DIR/campusdesk-api/.env"
  echo "Created campusdesk-api/.env from .env.example — update DATABASE_URL if needed."
fi

echo "[2/4] Generating Prisma Client and applying MySQL migrations..."
(cd "$ROOT_DIR/campusdesk-api" && npx prisma generate && npx prisma migrate deploy && npx tsx prisma/seed.ts)

echo "[3/4] Installing campusdesk-demo React dependencies..."
(cd "$ROOT_DIR/campusdesk-demo" && npm install)
if [ ! -f "$ROOT_DIR/campusdesk-demo/.env" ]; then
  cp "$ROOT_DIR/campusdesk-demo/.env.example" "$ROOT_DIR/campusdesk-demo/.env"
fi

echo "[4/4] Setup complete! Run ./scripts/start-dev.sh to start all services."
