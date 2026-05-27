#!/usr/bin/env bash
# Remote smoke tests against deployed API.
# Usage:
#   export API_BASE_URL="https://xxxx.execute-api.us-east-1.amazonaws.com/dev"
#   ./infrastructure/scripts/smoke-remote.sh
# Optional: export ID_TOKEN="<idToken from login>"

set -euo pipefail
BASE="${API_BASE_URL:?Set API_BASE_URL to ApiEndpoint including stage}"
BASE="${BASE%/}"

code=$(curl -s -o /tmp/router-smoke-health.json -w "%{http_code}" "$BASE/health")
if [[ "$code" != "200" ]]; then
  echo "FAIL GET /health -> $code"
  exit 1
fi
echo "OK GET /health -> $code"
grep -q healthy /tmp/router-smoke-health.json || { echo "FAIL body missing healthy"; exit 1; }

if [[ -n "${ID_TOKEN:-}" ]]; then
  code=$(curl -s -o /dev/null -w "%{http_code}" -H "Authorization: $ID_TOKEN" "$BASE/hospitals")
  [[ "$code" == "200" ]] || { echo "FAIL GET /hospitals -> $code"; exit 1; }
  echo "OK GET /hospitals -> $code"
else
  echo "Skip authenticated checks (set ID_TOKEN to test /hospitals)"
fi

echo "Remote smoke tests passed."
