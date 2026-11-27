#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export BEAST_DATA_DIR="${BEAST_DATA_DIR:-$(mktemp -d)}"
.venv/bin/pytest -q tests/test_acceptance.py
