#!/usr/bin/env bash
# Render free web service entrypoint: runs the verifier and the Next.js blog in
# one service so the 750-hour free allowance covers the whole PayPerPage demo.
# The verifier listens on loopback only; Next.js listens on Render's $PORT.
set -euo pipefail
cd "$(dirname "$0")/.."

PUBLIC_PORT="${PORT:-10000}"
INTERNAL_VERIFIER_PORT="${INTERNAL_VERIFIER_PORT:-4000}"

export VERIFIER_HOST="127.0.0.1"
export VERIFIER_PORT="$INTERNAL_VERIFIER_PORT"
export VERIFIER_URL="http://127.0.0.1:${INTERNAL_VERIFIER_PORT}"
export WEB_PORT="$PUBLIC_PORT"
export WEB_URL="${WEB_URL:-http://127.0.0.1:${PUBLIC_PORT}}"
export STORE_FILE="${STORE_FILE:-$(pwd)/data/store.json}"

# Seed the article catalog into the store on every cold start. This preserves
# existing receipts/views when the file survives and recreates the articles when
# Render wipes the ephemeral disk.
echo "[render-start] seeding article catalog into $STORE_FILE"
pnpm run seed

echo "[render-start] starting verifier on 127.0.0.1:$INTERNAL_VERIFIER_PORT"
pnpm --filter @payperpage/verifier start &
VERIFIER_PID=$!

cleanup() {
  kill "$VERIFIER_PID" "${WEB_PID:-}" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

for _ in $(seq 1 60); do
  if curl -fsS "http://127.0.0.1:${INTERNAL_VERIFIER_PORT}/health" >/dev/null 2>&1; then
    break
  fi
  if ! kill -0 "$VERIFIER_PID" 2>/dev/null; then
    echo "[render-start] verifier exited before becoming healthy" >&2
    exit 1
  fi
  sleep 1
done

if ! curl -fsS "http://127.0.0.1:${INTERNAL_VERIFIER_PORT}/health" >/dev/null 2>&1; then
  echo "[render-start] verifier did not become healthy in time" >&2
  exit 1
fi

echo "[render-start] starting Next.js on 0.0.0.0:$PUBLIC_PORT"
pnpm --filter @payperpage/web exec next start -p "$PUBLIC_PORT" -H 0.0.0.0 &
WEB_PID=$!

wait -n "$VERIFIER_PID" "$WEB_PID"
