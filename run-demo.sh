#!/usr/bin/env bash
# Generate a temporary fixture and launch the local API and client.
set -euo pipefail
cd "$(dirname "$0")"
exec .venv/bin/python pipeline/demo.py
