#!/usr/bin/env python3
"""Generate structured patterns and derive canonical Strudel code."""

from __future__ import annotations

import argparse
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from beast_train.codegen import to_code
from beast_train.common import write_jsonl
from beast_train.patterns import generate


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--count", type=int, default=3800)
    parser.add_argument("--seed", type=int, default=20261127)
    parser.add_argument("--out", type=Path, default=Path("train/data/patterns.raw.jsonl"))
    args = parser.parse_args()

    rows = []
    for index in range(args.count):
        pattern = generate(index, args.seed)
        pattern["code"] = to_code(pattern)
        rows.append(pattern)
    count = write_jsonl(args.out, rows)
    groups = Counter(row["group"] for row in rows)
    genres = Counter(row["genre"] for row in rows)
    splits = Counter(row["split"] for row in rows)
    print({"out": str(args.out), "count": count, "groups": groups, "genres": genres, "splits": splits})


if __name__ == "__main__":
    main()
