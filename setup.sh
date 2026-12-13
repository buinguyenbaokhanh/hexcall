#!/usr/bin/env bash
# Install the full local pipeline and web app.
set -euo pipefail
cd "$(dirname "$0")"
python3 -m venv .venv
.venv/bin/python -m pip install -q -r pipeline/requirements.txt
(cd app && npm ci)
echo "Open the checked-in snapshot with npm --prefix app run dev."
echo "Run ./run-demo.sh for synthetic matches, or configure RIOT_API_KEY and run ./run-crawl.sh then ./run-dev.sh."
