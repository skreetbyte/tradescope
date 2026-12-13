#!/usr/bin/env bash
set -u
set -o pipefail

cd /home/syahrain/Downloads/opencode_project || exit 1
mkdir -p artifacts/uat

NODE_BIN="/home/syahrain/.nvm/versions/node/v24.22.3/bin/node"
if [ ! -x "$NODE_BIN" ]; then
  NODE_BIN="$(command -v node || true)"
fi
if [ -z "$NODE_BIN" ] || [ ! -x "$NODE_BIN" ]; then
  echo "node not found" >&2
  exit 127
fi

EXPECT="${TRADESCOPE_UAT_EXPECT:-live}"
DURATION_MIN="${TRADESCOPE_UAT_MINUTES:-30}"
STAMP=$(date +%Y%m%d-%H%M%S)
JSON="$PWD/artifacts/uat/$EXPECT-$STAMP.json"
LOG="$PWD/artifacts/uat/$EXPECT-$STAMP.log"

if ! curl -fsS -m 3 http://127.0.0.1:8080/v1/health >/dev/null 2>&1; then
  echo "API not reachable; starting it"
  setsid nohup "$NODE_BIN" apps/api/dist/main.js >>"$PWD/artifacts/uat/api-live.log" 2>&1 </dev/null &
  for _ in $(seq 1 30); do
    if curl -fsS -m 2 http://127.0.0.1:8080/v1/health >/dev/null 2>&1; then
      break
    fi
    sleep 1
  done
fi

"$NODE_BIN" scripts/phase1-uat.mjs \
  --expect "$EXPECT" \
  --duration-min "$DURATION_MIN" \
  --poll-ms 2000 \
  --out "$JSON" 2>&1 | tee "$LOG"
exit "${PIPESTATUS[0]}"
