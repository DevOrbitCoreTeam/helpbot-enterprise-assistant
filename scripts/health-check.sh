#!/usr/bin/env bash
set -euo pipefail

API_URL="${1:-http://127.0.0.1:4000}"
FRONTEND_URL="${2:-http://127.0.0.1:5173}"

echo "Checking CampusDesk API health ($API_URL/api/health)..."
curl -fsS "$API_URL/api/health" && echo ""

echo "Checking React Frontend ($FRONTEND_URL)..."
curl -fsS -I "$FRONTEND_URL" | head -n 1

echo "Checking HelpBot Bridge auth enforcement ($API_URL/helpbot/api/chat without session -> expect 401)..."
STATUS=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$API_URL/helpbot/api/chat" -H "Content-Type: application/json" -d '{"message":"ping"}')
if [ "$STATUS" != "401" ]; then
  echo "ERROR: Expected 401 from unauthenticated HelpBot bridge, got $STATUS"
  exit 1
fi
echo "OK: Unauthenticated HelpBot bridge properly rejected with HTTP 401."
