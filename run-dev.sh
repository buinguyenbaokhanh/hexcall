#!/usr/bin/env bash
# Serve a local publication through Flask and Vite.
set -euo pipefail
cd "$(dirname "$0")"
root="$PWD"
workspace="$root/pipeline"
if [[ "${1:-}" == "--demo" ]]; then
  workspace="${2:?Demo directory is required}"
elif [[ -f .env ]]; then
  previous_key="${RIOT_API_KEY:-}"
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
  if [[ -n "$previous_key" ]]; then export RIOT_API_KEY="$previous_key"; fi
fi

if [[ ! -f "$workspace/public/current/manifest.json" ]]; then
  echo "No local build. Run ./run-crawl.sh first, or use ./run-demo.sh for synthetic matches." >&2
  echo "For the checked-in snapshot, run npm --prefix app run dev." >&2
  exit 1
fi
if [[ -z "${RIOT_API_KEY:-}" ]]; then
  echo "No Riot API key. Personal match lookup is unavailable."
fi

# Stop only the Flask process we started. The caller may share our process group.
(cd "$workspace" && exec "$root/.venv/bin/python" "$root/pipeline/server.py") &
api_pid=$!
cleanup() {
  kill "$api_pid" 2>/dev/null || true
  wait "$api_pid" 2>/dev/null || true
}
trap cleanup EXIT
sleep 1
if ! kill -0 "$api_pid" 2>/dev/null; then
  echo "The stats API did not start. Check port 8787 and the error above." >&2
  exit 1
fi
unset RIOT_API_KEY
cd app
npm run dev:api
