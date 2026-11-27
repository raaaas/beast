#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
python3 -m venv .venv
.venv/bin/pip install --upgrade pip
.venv/bin/pip install -r requirements.txt
echo "beast-mcp environment ready: $(pwd)/.venv"
echo "Set BEAST_DATA_DIR (defaults to .data) and BEAST_TOKEN for HTTP."
