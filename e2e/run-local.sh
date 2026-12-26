#!/usr/bin/env bash
# Browser end-to-end suite for the Smart Gurukul app, against a throwaway LOCAL backend.
#
#   BACKEND_DIR=../Gurukul_bk e2e/run-local.sh       # builds the backend jar if needed
#   BACKEND_JAR=/path/to/gurukul-backend.jar e2e/run-local.sh
#
# Starts the backend (local profile, in-memory H2, OTP test bypass for the fictional 99999000xx
# phones), seeds the fictional "Sunrise Public School", exports the web app pointed at it, serves it
# on :8081 and runs every test in e2e/ui/tests. Never points at a real server.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT=$PWD
WORK=$(mktemp -d)
LOG=$WORK/backend.log
API=http://localhost:8080
PIDS=()
cleanup() { for p in "${PIDS[@]:-}"; do kill "$p" 2>/dev/null || true; done; }
trap cleanup EXIT

if [ -z "${BACKEND_JAR:-}" ]; then
  : "${BACKEND_DIR:?set BACKEND_JAR or BACKEND_DIR (a Gurukul_bk checkout)}"
  (cd "$BACKEND_DIR" && ls target/gurukul-backend-*.jar >/dev/null 2>&1 || ./mvnw -q -DskipTests package)
  BACKEND_JAR=$(ls "$BACKEND_DIR"/target/gurukul-backend-*.jar | head -1)
fi

PHONES=$(seq -f '99999000%02g' 1 9 | paste -sd, -)
SPRING_PROFILES_ACTIVE=local \
APP_OTP_TEST_BYPASS_ENABLED=true APP_OTP_TEST_BYPASS_CODE=123456 APP_OTP_TEST_BYPASS_PHONES=$PHONES \
APP_OTP_MAX_REQUESTS_PER_HOUR=1000 \
APP_SCHOOLS_MAX_REGISTRATIONS_PER_IP_PER_HOUR=100 APP_SCHOOLS_MAX_SIGNUP_OTP_PER_IP_PER_HOUR=200 \
APP_WEB_ALLOWED_ORIGINS=http://localhost:8081 \
  java -jar "$BACKEND_JAR" >"$LOG" 2>&1 &
PIDS+=($!)

echo "Exporting the web app..."
EXPO_PUBLIC_API_BASE_URL=$API npx expo export --platform web --output-dir "$WORK/web" >"$WORK/export.log" 2>&1
node e2e/ui/serve.mjs "$WORK/web" 8081 &
PIDS+=($!)

echo "Waiting for the backend..."
for _ in $(seq 1 90); do curl -fs $API/actuator/health | grep -q UP && break; sleep 2; done
curl -fs $API/actuator/health | grep -q UP || { tail -50 "$LOG"; exit 1; }

echo "Seeding the demo school..."
python3 -m pip install -q requests >/dev/null 2>&1 || true
E2E_API_URL=$API E2E_BACKEND_LOG=$LOG python3 e2e/seed/seed.py --fresh
E2E_API_URL=$API E2E_BACKEND_LOG=$LOG python3 e2e/seed/today.py

cd e2e/ui
[ -d node_modules/playwright ] || npm install --no-audit --no-fund
mkdir -p e2e-artifacts
E2E_API_URL=$API E2E_APP_URL=http://localhost:8081/app E2E_BACKEND_LOG=$LOG npm test
