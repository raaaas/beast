#!/usr/bin/env python3
"""Build edit pairs by applying programmatic transforms to valid patterns."""

from __future__ import annotations

import argparse
import random
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from beast_train.codegen import to_code
from beast_train.common import read_jsonl, write_jsonl
from beast_train.transforms import choose_transform, pick_instruction


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--in", dest="input", type=Path, default=Path("train/data/patterns.jsonl"))
    parser.add_argument("--out", type=Path, default=Path("train/data/edit_pairs.raw.jsonl"))
    parser.add_argument("--target", type=int, default=4200)
    parser.add_argument("--seed", type=int, default=20261127)
    args = parser.parse_args()

    patterns = list(read_jsonl(args.input))
    if not patterns:
        raise SystemExit(f"no patterns in {args.input}")
    rng = random.Random(args.seed)
    rows: list[dict] = []
    stats: Counter[str] = Counter()
    attempts = 0
    while len(rows) < args.target and attempts < args.target * 12:
        pattern = patterns[attempts % len(patterns)]
        attempts += 1
        try:
            picked = choose_transform(pattern, rng)
        except IndexError:
            picked = None
        if picked is None:
            continue
        name, changed = picked
        before = pattern["code"]
        after = to_code(changed)
        if before == after:
            continue
        rows.append({
            "id": f"edit-{len(rows):06d}",
            "source_id": pattern["id"],
            "group": pattern["group"],
            "genre": pattern["genre"],
            "bpm": pattern["bpm"],
            "key": pattern["key"],
            "scale": pattern["scale"],
            "split": pattern["split"],
            "transform": name,
            "instruction": pick_instruction(name, rng),
            "code_before": before,
            "code_after": after,
        })
        stats[name] += 1

    count = write_jsonl(args.out, rows)
    print({"out": str(args.out), "count": count, "attempts": attempts, "transforms": stats})


if __name__ == "__main__":
    main()
