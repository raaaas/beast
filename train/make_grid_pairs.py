#!/usr/bin/env python3
"""Render valid patterns as BEAST-GRID pairs, plus noisy training variants."""

from __future__ import annotations

import argparse
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from beast_train.common import read_jsonl, write_jsonl
from beast_train.grid import print_grid, render_pattern
from beast_train.noise import corrupt

CLEAN_INSTRUCTIONS = (
    "transcribe this BEAST-GRID into Strudel code",
    "turn this grid into one Strudel pattern",
    "write the Strudel code for this grid",
)
NOISY_INSTRUCTIONS = (
    "repair this noisy transcription and write Strudel code",
    "turn this imperfect grid into Strudel code",
    "transcribe this BEAST-GRID into Strudel code",
)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--in", dest="input", type=Path, default=Path("train/data/patterns.jsonl"))
    parser.add_argument("--out", type=Path, default=Path("train/data/grid_pairs.jsonl"))
    parser.add_argument("--noisy-out", type=Path, default=Path("train/data/grid_pairs_noisy.jsonl"))
    parser.add_argument("--target", type=int, default=4200)
    parser.add_argument("--seed", type=int, default=20261127)
    args = parser.parse_args()

    patterns = list(read_jsonl(args.input))
    if not patterns:
        raise SystemExit(f"no patterns in {args.input}")
    rng = random.Random(args.seed ^ 0x47524944)
    clean_rows: list[dict] = []
    noisy_rows: list[dict] = []
    for index, pattern in enumerate(patterns):
        if len(clean_rows) >= args.target:
            break
        clean_doc = render_pattern(pattern)
        clean_text = print_grid(clean_doc)
        noisy_doc, stats = corrupt(clean_doc, rng)
        noisy_text = print_grid(noisy_doc)
        base = {
            "source_id": pattern["id"],
            "group": pattern["group"],
            "genre": pattern["genre"],
            "bpm": pattern["bpm"],
            "key": pattern["key"],
            "scale": pattern["scale"],
            "split": pattern["split"],
            "code": pattern["code"],
        }
        clean_rows.append({
            **base,
            "id": f"grid-{index:06d}",
            "instruction": CLEAN_INSTRUCTIONS[index % len(CLEAN_INSTRUCTIONS)],
            "grid": clean_text,
        })
        noisy_rows.append({
            **base,
            "id": f"grid-noisy-{index:06d}",
            "instruction": NOISY_INSTRUCTIONS[index % len(NOISY_INSTRUCTIONS)],
            "grid": noisy_text,
            "clean_grid": clean_text,
            "noise": stats,
        })

    clean_count = write_jsonl(args.out, clean_rows)
    noisy_count = write_jsonl(args.noisy_out, noisy_rows)
    print({"clean": clean_count, "noisy": noisy_count, "out": str(args.out), "noisy_out": str(args.noisy_out)})


if __name__ == "__main__":
    main()
