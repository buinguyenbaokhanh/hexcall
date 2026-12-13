#!/usr/bin/env bash
# Usage: ./run-crawl.sh [platform] [set]. Omit set for automatic selection.
set -euo pipefail
cd "$(dirname "$0")"
if [[ -z "${RIOT_API_KEY:-}" && -f .env ]]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi
if [[ -z "${RIOT_API_KEY:-}" ]]; then
  echo "Set RIOT_API_KEY in your environment or in a local copy of .env.example named .env." >&2
  exit 1
fi

args=(--once --platforms "${1:-na1}" --tiers challenger grandmaster
      --players-per-tier 60 --matches-per-player 20 --lookback-days 3)
if [[ -n "${2:-}" ]]; then args+=(--set "$2"); fi

cd pipeline
before=$(readlink public/current || true)
../.venv/bin/python scheduler.py "${args[@]}"
if [[ ! -f public/current/manifest.json || "$(readlink public/current || true)" == "$before" ]]; then
  echo "No new build. Check the sample size and patch calendar in the log above." >&2
  exit 1
fi

../.venv/bin/python - <<'PY'
import json
from pathlib import Path

manifest = json.loads(Path("public/current/manifest.json").read_text())
print(f"Published Set {manifest['tft_set']} · Patch {manifest['patch_label']}")
for row in manifest["slices"]:
    print(f"  {row['id']:16s} {row['sample_size']:>7,} boards  {row['comps']} comps")
PY
