#!/usr/bin/env bash
# Regenerate train/data from scratch. Requires node + the train venv.
set -euo pipefail
cd "$(dirname "$0")/.."
PY="${TRAIN_PYTHON:-train/.venv/bin/python}"
"${TRAIN_NODE:-node}" train/validate.mjs --selftest >/dev/null

$PY train/generate_patterns.py --count "${PATTERN_COUNT:-3800}" --seed "${SEED:-20261127}" \
  --out train/data/patterns.raw.jsonl
node train/validate.mjs --in train/data/patterns.raw.jsonl --out train/data/patterns.jsonl \
  --rejects train/data/patterns.rejected.jsonl --field code

$PY train/make_edit_pairs.py --in train/data/patterns.jsonl \
  --out train/data/edit_pairs.raw.jsonl --target "${EDIT_TARGET:-4200}" --seed "${SEED:-20261127}"
node train/validate.mjs --in train/data/edit_pairs.raw.jsonl --out train/data/edit_pairs.jsonl \
  --rejects train/data/edit_pairs.rejected.jsonl --field code_after

$PY train/make_grid_pairs.py --in train/data/patterns.jsonl \
  --out train/data/grid_pairs.jsonl --noisy-out train/data/grid_pairs_noisy.jsonl \
  --target "${GRID_TARGET:-4200}" --seed "${SEED:-20261127}"

$PY train/dataset_stats.py
