#!/usr/bin/env python3
"""Print dataset counts, split sizes, sizes on disk and noise statistics."""

from __future__ import annotations

import json
from collections import Counter
from pathlib import Path

DATA = Path("train/data")
FILES = ("patterns.jsonl", "edit_pairs.jsonl", "grid_pairs.jsonl", "grid_pairs_noisy.jsonl")


def rows(name: str):
    path = DATA / name
    if not path.exists():
        return
    with path.open(encoding="utf-8") as handle:
        for line in handle:
            if line.strip():
                yield json.loads(line)


def main() -> None:
    total_bytes = 0
    for name in FILES:
        path = DATA / name
        if not path.exists():
            print(f"{name}: MISSING")
            continue
        data = list(rows(name))
        size = path.stat().st_size
        total_bytes += size
        splits = Counter(row.get("split") for row in data)
        groups = Counter(row.get("group") for row in data)
        print(f"{name}: rows={len(data)} bytes={size} splits={dict(splits)} groups={dict(groups)}")
        if name == "edit_pairs.jsonl":
            print("  transforms:", dict(Counter(row.get("transform") for row in data)))
        if name == "grid_pairs_noisy.jsonl":
            noise = [row["noise"] for row in data]
            drop = sum(item["dropped"] for item in noise) / max(1, sum(item["events_before"] for item in noise))
            ghosts = sum(item["ghosts"] for item in noise) / max(1, sum(item["drum_cells"] for item in noise))
            print(f"  aggregate drop={drop:.4f} ghost={ghosts:.4f} "
                  f"shifted={sum(i['shifted'] for i in noise)} octave={sum(i['octave_shifted'] for i in noise)} "
                  f"merged={sum(i['merged'] for i in noise)} split={sum(i['split'] for i in noise)}")
    print(f"total_bytes={total_bytes} ({total_bytes / 1024 / 1024:.2f} MiB)")


if __name__ == "__main__":
    main()
